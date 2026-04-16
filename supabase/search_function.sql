-- Simple pgvector similarity search — returns top-K candidates for Cohere Rerank.
--
-- The old hand-tuned hybrid (title LIKE boost + tag boost + untagged_main boost + RRF)
-- is DROPPED because:
--   1. Cohere Rerank 3.5 handles semantic + keyword matching natively for Hebrew
--   2. pg_hspell is unavailable on Supabase, and BM25 on 'simple' dictionary actively
--      hurts Hebrew recall by splitting morphological variants (מים vs המים vs במים)
--   3. The old LIKE '%' || t || '%' logic had an unescaped wildcard injection issue
--
-- New retrieval path:
--   1. Ingest side: embed (title + short_description + tags) with Cohere embed-v4 (1536 dim)
--   2. Query side:
--      a. Normalize query (niqqud, bidi) in TypeScript
--      b. Embed with Cohere embed-v4 inputType=search_query
--      c. Call this function to get top-25 by cosine similarity
--      d. Feed top-25 to Cohere Rerank 3.5 → top-N final
--
-- Hard filters (applied as SQL WHERE):
--   is_active = true
--   product_type_filter — optional: 'main_unit' | 'replacement_part' | 'accessory' | 'service'
--                         When NULL or 'any', no filter applied.

DROP FUNCTION IF EXISTS merital_search_products(float8[], jsonb, int);
DROP FUNCTION IF EXISTS merital_search_products(float8[], text[], jsonb, int);
DROP FUNCTION IF EXISTS merital_search_products(float8[], text[], jsonb, int, text);

CREATE OR REPLACE FUNCTION merital_search_products(
  query_embedding float8[],
  top_k int DEFAULT 25,
  product_type_filter text DEFAULT NULL
)
RETURNS TABLE (
  sku text,
  title text,
  short_description text,
  description_plain text,
  category text,
  more_categories text[],
  tags jsonb,
  retail_price numeric,
  sell_price numeric,
  stock integer,
  permalink_url text,
  image_urls text[],
  product_type text,
  one_line_he text,
  similarity float
)
LANGUAGE sql STABLE
AS $$
  WITH q AS (
    SELECT query_embedding::vector(1536) AS embedding
  )
  SELECT
    p.sku,
    p.title,
    p.short_description,
    p.description_plain,
    p.category,
    p.more_categories,
    p.tags,
    p.retail_price,
    p.sell_price,
    p.stock,
    p.permalink_url,
    p.image_urls,
    p.product_type,
    p.one_line_he,
    (1 - (e.embedding <=> q.embedding))::float AS similarity
  FROM merital_products p
  JOIN merital_product_embeddings e ON e.product_sku = p.sku
  CROSS JOIN q
  WHERE p.is_active = true
    AND (
      product_type_filter IS NULL
      OR product_type_filter = 'any'
      OR p.product_type = product_type_filter
      OR (product_type_filter = 'main_unit' AND p.product_type IS NULL)
    )
  ORDER BY (e.embedding <=> q.embedding) ASC
  LIMIT top_k;
$$;
