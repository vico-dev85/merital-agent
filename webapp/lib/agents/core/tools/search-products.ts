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
  water_bar: 'main_unit',         // vocab uses this
  water_bar_floor: 'main_unit',   // vocab uses this
  scale: 'main_unit',
  pitcher: 'accessory',           // filter pitchers like Aquaphor Provence / Brita
  main_unit: 'main_unit',
  replacement_part: 'replacement_part',
  accessory: 'accessory',
  filter: 'replacement_part',
  install_note: null,
  softener_ion_exchange: 'main_unit',
  ro_part: 'replacement_part',
  sediment_filter: 'replacement_part',
  uv_lamp: 'replacement_part',
  water_bar_shabbat: 'main_unit',
  inline_filter: 'replacement_part',
  troubleshooting: null,
  troubleshooting_tami4: null,
  any: null,
};

function rewriteQueryWithVocabulary(
  query: string,
  vocabAliases: Record<string, VocabularyAlias>
): { rewritten: string; category?: string; matched?: string } {
  const normalized = normalizeHebrew(query);

  // Pass A.2 Fix 1: sort aliases by specificity (token count) DESCENDING before
  // matching. Prevents the bug where a short generic alias (e.g., "דירה שכורה")
  
  // Fix A.2.1: Sort aliases by token count descending so "no-drill RO" (3 tokens) 
  // beats "renter" (2 tokens) if both are present.
  const sortedAliases = Object.entries(vocabAliases).sort((a, b) => {
    const aTokens = normalizeHebrew(a[0]).split(/\s+/).filter(Boolean).length;
    const bTokens = normalizeHebrew(b[0]).split(/\s+/).filter(Boolean).length;
    return bTokens - aTokens;
  });

  for (const [phrase, alias] of sortedAliases) {
    const normPhrase = normalizeHebrew(phrase);
    const phraseTokens = normPhrase.split(/\s+/).filter(Boolean);
    
    // Fix 1: All-tokens-present matching instead of exact substring.
    const allTokensPresent = phraseTokens.every(pt => normalized.includes(pt));
    
    if (allTokensPresent) {
      return {
        rewritten: alias.canonical,
        category: alias.category,
        matched: phrase,
      };
    }
  }
  return { rewritten: query };
}

// Hard-coded category signals: when the query contains any of these phrases,
// force the corresponding category filter. Runs as a safety net AFTER vocabulary
// rewrite — catches queries that don't match an alias but clearly indicate a
// category (e.g., "מיניбар" without space, English "mini bar", etc.).
// This is critical because Cohere Rerank has a bias toward AQUAPHOR Provence
// (a portable pitcher) on generic queries, which gave wrong products repeatedly
// until we force category filters.
const CATEGORY_SIGNALS: Array<{ patterns: RegExp[]; category: string }> = [
  {
    patterns: [/מיני\s*בר/, /מיניבר/, /miniбar/i, /\bmini\s*bar\b/i, /בר\s*מים/, /מכשיר\s*מים\s*חמים/],
    category: 'water_bar',
  },
  {
    // Fix 2: Add no-drill / renter regexes to RO category (Combined Faucet)
    patterns: [/אוסמוזה/, /osmoz/i, /\bro\b/i, /ממברנ/, /reverse\s*osmosis/i, /לקדוח.*שיש/, /שיש.*לקדוח/, /בלי.*קידוח/, /ללא.*קידוח/, /לא.*(?:לקדוח|קידוח)/, /דירה.*שכורה/],
    category: 'ro',
  },
  {
    patterns: [/קנקן/, /בריטה/, /\bbrita\b/i, /provence/i, /pitcher/i],
    category: 'pitcher',
  },
  {
    // Fix 2: Expand scale regex to catch ANY order of "scale" and "home/plumbing/shower"
    patterns: [/נגד\s*אבנית/, /מניעת\s*אבנית/, /ריכוך\s*מים/, /מרכך\s*מים/, /מים\s*קשים/, /אבנית.*(?:בית|מקלחת|צנרת|קומקום|דוד|בוילר)/, /(?:בית|מקלחת|צנרת|קומקום|דוד|בוילר).*אבנית/],
    category: 'scale',
  },
  {
    patterns: [/סט\s*שנתי/, /פילטר\s*להחלפה/, /מסנן\s*להחלפה/, /סט\s*פילטרים/, /החלפת\s*פילטרים/],
    category: 'replacement_part',
  },
];

// Additional override: when the customer explicitly asks for "systems" (מערכות),
// force the search to return only main_unit products regardless of vocabulary mapping.
// This fixes the bug where "איזה מערכות פילטר פחם יש לכם?" returned replacement filters.
const SYSTEMS_KEYWORDS = /\b(מערכות|מערכת|מכשיר|systems?|סט\s*שלם)\b/;

function isSystemsQuery(query: string): boolean {
  return SYSTEMS_KEYWORDS.test(normalizeHebrew(query)) || SYSTEMS_KEYWORDS.test(query);
}

function inferCategoryFromSignals(query: string): string | null {
  const normalized = normalizeHebrew(query);
  for (const { patterns, category } of CATEGORY_SIGNALS) {
    if (patterns.some((p) => p.test(normalized) || p.test(query))) {
      return category;
    }
  }
  return null;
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

      const { rewritten, category: vocabCategory } = rewriteQueryWithVocabulary(
        query,
        config.knowledgeBase.vocabulary.aliases
      );

      // Layer 1: agent's explicit category wins (if not 'any')
      // Layer 2: vocabulary alias category (from rewriteQueryWithVocabulary)
      // Layer 3: hard-coded signal patterns (safety net for missing aliases)
      const signalCategory = inferCategoryFromSignals(query);
      const effectiveCategory =
        category !== 'any'
          ? category
          : (vocabCategory ?? signalCategory ?? 'any');
      let productType = CATEGORY_TO_PRODUCT_TYPE[effectiveCategory] ?? null;

      // Layer 4: "systems" override — when customer explicitly says מערכות,
      // force main_unit regardless of other signals. This fixes the case where
      // "איזה מערכות פילטר פחם יש לכם?" returned replacement filters instead
      // of actual carbon filter systems.
      if (isSystemsQuery(query)) {
        productType = 'main_unit';
        console.log(`[search_products] systems-query override → force main_unit`);
      }

      if (effectiveCategory !== category && effectiveCategory !== 'any') {
        console.log(
          `[search_products] auto-category: "${query}" → ${effectiveCategory} (${
            vocabCategory ? 'vocab' : 'signal'
          })`
        );
      }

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
          const price = c.sell_price || c.retail_price;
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
