-- Hybrid retrieval: vector similarity + title keyword boost + soft tag boost +
-- "untagged main product" boost + product_type hard filter.
-- Idempotent — safe to re-run to replace the existing function.
--
-- Scoring components:
--   vec_sim       : 0-1 cosine similarity against the query embedding
--   title_boost   : +0.5 if any query token appears (as substring) in the title
--   tag_boost     : +0.3 if the product's tags contain the tag filter jsonb
--   untagged_main : +0.7 if product has empty tags + title matches a query token
--                   AND a tag filter is active
--
-- Hard filters (applied as SQL WHERE):
--   is_active = true
--   product_type_filter — optional: 'main_unit' | 'replacement_part' | 'accessory' | 'service'
--                         When set, returns ONLY products of that type.
--                         When NULL or 'any', no filter applied.
--
-- The product_type_filter is the Phase 6 Tier 1 fix for the recurring
-- "main product vs accessory" bug. The understandQuery() LLM layer emits the
-- intended product_type and this function applies it as a hard filter.

DROP FUNCTION IF EXISTS merital_search_products(float8[], jsonb, int);
DROP FUNCTION IF EXISTS merital_search_products(float8[], text[], jsonb, int);
DROP FUNCTION IF EXISTS merital_search_products(float8[], text[], jsonb, int, text);

CREATE OR REPLACE FUNCTION merital_search_products(
  query_embedding float8[],
  query_tokens text[] DEFAULT '{}',
  tag_filter jsonb DEFAULT '{}'::jsonb,
  top_k int DEFAULT 5,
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
  similarity float
)
LANGUAGE sql STABLE
AS $$
  WITH q AS (
    SELECT query_embedding::vector(1536) AS embedding
  ),
  scored AS (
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
      (1 - (e.embedding <=> q.embedding)) AS vec_sim,
      CASE
        WHEN COALESCE(array_length(query_tokens, 1), 0) > 0 AND EXISTS (
          SELECT 1 FROM unnest(query_tokens) AS t
          WHERE lower(p.title) LIKE '%' || lower(t) || '%'
        )
        THEN 0.5
        ELSE 0.0
      END AS title_boost,
      CASE
        WHEN tag_filter = '{}'::jsonb THEN 0.0
        WHEN p.tags @> tag_filter THEN 0.3
        ELSE 0.0
      END AS tag_boost,
      CASE
        WHEN tag_filter <> '{}'::jsonb
             AND (p.tags IS NULL OR p.tags = '{}'::jsonb)
             AND COALESCE(array_length(query_tokens, 1), 0) > 0
             AND EXISTS (
               SELECT 1 FROM unnest(query_tokens) AS t
               WHERE lower(p.title) LIKE '%' || lower(t) || '%'
             )
        THEN 0.7
        ELSE 0.0
      END AS untagged_main
    FROM merital_products p
    JOIN merital_product_embeddings e ON e.product_sku = p.sku
    CROSS JOIN q
    WHERE p.is_active = true
      AND (
        product_type_filter IS NULL
        OR product_type_filter = 'any'
        OR p.product_type = product_type_filter
        OR (product_type_filter = 'main_unit' AND p.product_type IS NULL)  -- pre-classification fallback
      )
  )
  SELECT
    sku,
    title,
    short_description,
    description_plain,
    category,
    more_categories,
    tags,
    retail_price,
    sell_price,
    stock,
    permalink_url,
    image_urls,
    product_type,
    (vec_sim + title_boost + tag_boost + untagged_main)::float AS similarity
  FROM scored
  ORDER BY (vec_sim + title_boost + tag_boost + untagged_main) DESC
  LIMIT top_k;
$$;
