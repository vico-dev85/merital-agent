import { getOpenAI } from '../openai/client';
import { createServiceClient } from '../supabase/server';
import { getTagDictionary } from './tag-dictionary';
import {
  extractEntities,
  buildTagFilter,
  extractQueryTokens,
} from './extract-entities';
import type { ExtractedEntities, RetrievedProduct } from './types';

const EMBEDDING_MODEL = 'text-embedding-3-small';
// Give the LLM more candidates so it can make informed choices and won't
// miss the right product when scoring is close. ~10 products ≈ 3000 prompt tokens,
// trivial cost on gpt-4o-mini.
const DEFAULT_TOP_K = 10;

export interface RetrievalResult {
  entities: ExtractedEntities;
  tagFilter: Record<string, string[]> | null;
  queryTokens: string[];
  products: RetrievedProduct[];
  pinnedSku: string | null;
}

async function embedQuery(query: string): Promise<number[]> {
  const response = await getOpenAI().embeddings.create({
    model: EMBEDDING_MODEL,
    input: query,
  });
  return response.data[0].embedding;
}

// Fetch a single product by SKU from the products table, shaped like a RetrievedProduct
// (with synthetic similarity = 1.0 since we're pinning it, not ranking it).
async function fetchProductBySku(sku: string): Promise<RetrievedProduct | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('merital_products')
    .select(
      'sku, title, short_description, description_plain, category, more_categories, tags, retail_price, sell_price, stock, permalink_url, image_urls'
    )
    .eq('sku', sku)
    .maybeSingle();

  if (error || !data) return null;

  return {
    ...(data as Omit<RetrievedProduct, 'similarity'>),
    similarity: 1.0,
  };
}

// Hybrid retrieval: entity extraction → optional tag filter → combined vector + title-keyword rank.
// Products whose title contains any significant query token get a +0.5 similarity boost
// in the SQL function, which almost always floats exact-match products to the top.
//
// The `pinnedSku` option is for follow-up turns: if the caller knows there's an active
// product from the conversation context, pass it here and we'll guarantee it's in the
// candidate list (prepended with synthetic similarity 1.0 if the ranked results don't
// already include it). This fixes the "connector attached to mini-bar reply" bug where
// pronoun follow-ups like "tell me more about it" lost the product context.
//
// The `productType` option is the Phase 6 Tier 1 hard filter. When set to a specific
// type (main_unit / replacement_part / accessory / service), the SQL excludes everything
// of other types. The understandQuery LLM emits this; pass null/'any' for no filter.
export async function retrieve(
  query: string,
  options: {
    topK?: number;
    pinnedSku?: string | null;
    productType?: 'main_unit' | 'replacement_part' | 'accessory' | 'service' | 'any' | null;
  } = {}
): Promise<RetrievalResult> {
  const topK = options.topK ?? DEFAULT_TOP_K;
  const pinnedSku = options.pinnedSku ?? null;
  const productType = options.productType ?? null;

  const dict = await getTagDictionary();
  const entities = extractEntities(query, dict);
  const tagFilter = buildTagFilter(entities);
  const baseTokens = extractQueryTokens(query);

  // Extend title-match tokens with the canonical form of any matched tag values.
  // This fixes the "whitespace/prefix mismatch" case: user types "המיניבר" (no space,
  // with definite article), entity extraction matches it to "מיני בר", and we need
  // the canonical "מיני בר" to feed the title boost so it hits product titles.
  const entityTokens: string[] = [];
  for (const values of Object.values(entities.tags)) {
    for (const v of values) {
      if (typeof v === 'string' && v.trim().length >= 3) {
        entityTokens.push(v.toLowerCase());
      }
    }
  }
  const queryTokens = Array.from(new Set([...baseTokens, ...entityTokens]));

  const queryEmbedding = await embedQuery(query);

  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc('merital_search_products', {
    query_embedding: queryEmbedding,
    query_tokens: queryTokens,
    tag_filter: tagFilter ?? {},
    top_k: topK,
    product_type_filter: productType && productType !== 'any' ? productType : null,
  });

  if (error) {
    throw new Error(`Retrieval RPC failed: ${error.message}`);
  }

  let products = (data || []) as RetrievedProduct[];

  // Pin the active product: if caller provided a pinnedSku and it's not already
  // in the ranked results, fetch it and prepend it. Guarantees follow-up turns
  // always have the conversation's active product available as a candidate.
  if (pinnedSku && !products.some((p) => p.sku === pinnedSku)) {
    const pinned = await fetchProductBySku(pinnedSku);
    if (pinned) {
      products = [pinned, ...products].slice(0, topK);
    }
  }

  return {
    entities,
    tagFilter,
    queryTokens,
    products,
    pinnedSku,
  };
}
