import { tool } from 'ai';
import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/server';
import { TABLES } from '@/lib/supabase/schema';
import { embedSingleQuery } from '@/lib/cohere/embed';
import { rerankCohere } from '@/lib/cohere/rerank';
import { normalizeHebrew } from '@/lib/rag/hebrew-normalize';
import type { StoreConfig, SearchProductsToolReturn, VocabularyAlias } from '../types';

const INITIAL_TOP_K = 25;
const DUPLICATE_COSINE_THRESHOLD = 0.9;

const SearchParams = z.object({
  query: z.string().min(1).max(200),
  category: z.enum(['ro', 'filter', 'scale', 'bar', 'main_unit', 'replacement_part', 'accessory', 'any']).default('any'),
  limit: z.number().int().min(1).max(8).default(5),
});

type SearchArgs = z.infer<typeof SearchParams>;

const CATEGORY_TO_PRODUCT_TYPE: Record<string, string | null> = {
  ro: 'main_unit',
  bar: 'main_unit',
  scale: 'main_unit',
  main_unit: 'main_unit',
  replacement_part: 'replacement_part',
  accessory: 'accessory',
  filter: 'replacement_part',
  any: null,
};

function rewriteQueryWithVocabulary(
  query: string,
  vocabAliases: Record<string, VocabularyAlias>
): { rewritten: string; category?: string; matched?: string } {
  const normalized = normalizeHebrew(query);
  for (const [phrase, alias] of Object.entries(vocabAliases)) {
    const normPhrase = normalizeHebrew(phrase);
    if (normalized.includes(normPhrase)) {
      // REPLACE (not append). Adding the original query + English brand names
      // pollutes the embedding and hurts recall. Pure canonical terms give the
      // best vector similarity to the correct product titles.
      return {
        rewritten: alias.canonical,
        category: alias.category,
        matched: phrase,
      };
    }
  }
  return { rewritten: query };
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function buildSearchProductsTool(
  config: StoreConfig,
  state: {
    priorQueryEmbeddings: Map<string, number[]>;
    queriesTriedThisTurn: string[];
  }
) {
  return tool({
    description: [
      `Search the ${config.name} product catalog by Hebrew or English keyword, brand, SKU, or category.`,
      `Use this for questions about a specific product, price, compatibility, stock, or specs.`,
      `The catalog changes weekly — you CANNOT answer from prior knowledge.`,
      `Use BEFORE asking the user to clarify. Do not use for store policies (shipping, returns, warranty) — use get_shop_facts instead.`,
      `IMPORTANT: If the user describes a SYMPTOM (e.g. "limescale", "bad taste", "low pressure", "cloudy water") rather than a product name, call get_shop_facts FIRST to learn the correct product category, THEN call this tool with a category-aware query.`,
    ].join(' '),
    inputSchema: SearchParams,
    execute: async (args: SearchArgs): Promise<SearchProductsToolReturn> => {
      const { query, category, limit } = args;

      const { rewritten, category: inferredCategory } = rewriteQueryWithVocabulary(
        query,
        config.knowledgeBase.vocabulary.aliases
      );

      const effectiveCategory = category !== 'any' ? category : (inferredCategory ?? 'any');
      const productType = CATEGORY_TO_PRODUCT_TYPE[effectiveCategory] ?? null;

      const queryEmbedding = await embedSingleQuery(rewritten);

      for (const [priorQuery, priorEmbed] of state.priorQueryEmbeddings.entries()) {
        if (cosineSimilarity(queryEmbedding, priorEmbed) > DUPLICATE_COSINE_THRESHOLD) {
          return {
            query,
            status: 'near_duplicate_of_prior',
            results: [],
            prior_queries_this_turn: [...state.queriesTriedThisTurn],
          };
        }
      }

      state.priorQueryEmbeddings.set(query, queryEmbedding);
      state.queriesTriedThisTurn.push(query);

      const supabase = createServiceClient();
      const { data, error } = await supabase.rpc('merital_search_products', {
        query_embedding: queryEmbedding,
        top_k: INITIAL_TOP_K,
        product_type_filter: productType,
      });

      if (error) {
        console.error('[search_products] RPC error:', error);
        return {
          query,
          status: 'no_results',
          results: [],
          prior_queries_this_turn: [...state.queriesTriedThisTurn],
        };
      }

      const candidates = (data ?? []) as Array<{
        sku: string;
        title: string;
        one_line_he: string | null;
        short_description: string | null;
        sell_price: number | null;
        retail_price: number | null;
        permalink_url: string | null;
        similarity: number;
      }>;

      if (candidates.length === 0) {
        return {
          query,
          status: 'no_results',
          results: [],
          prior_queries_this_turn: [...state.queriesTriedThisTurn],
        };
      }

      const rerankInputs = candidates.map((c) => ({
        id: c.sku,
        text: `${c.title}. ${c.one_line_he ?? c.short_description ?? ''}`.trim(),
      }));

      let reranked: { id: string; score: number }[] = [];
      try {
        reranked = await rerankCohere(rewritten, rerankInputs, limit);
      } catch (err) {
        console.warn('[search_products] rerank failed, using vector order:', err);
        reranked = candidates.slice(0, limit).map((c) => ({
          id: c.sku,
          score: c.similarity,
        }));
      }

      const bySku = new Map(candidates.map((c) => [c.sku, c]));
      const results = reranked
        .map(({ id, score }) => {
          const c = bySku.get(id);
          if (!c) return null;
          const price = c.sell_price ?? c.retail_price;
          return {
            id: c.sku,
            title_he: c.title,
            price_ils: price ? Number(price) : null,
            url: c.permalink_url ? `https://www.${config.domain}/p/${c.permalink_url}` : '',
            one_line_he: c.one_line_he ?? c.short_description ?? '',
            score: Number(score.toFixed(3)),
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      return {
        query,
        status: 'ok',
        results,
        prior_queries_this_turn: [...state.queriesTriedThisTurn],
      };
    },
  });
}
