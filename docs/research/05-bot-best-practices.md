# Research: Production RAG Best Practices for the Merital Bot

**Context**: We have simple hybrid retrieval (vector + tag filter + keyword boost) working over ~486 Hebrew water-filtration products. It has hit a ceiling. This doc captures patterns from production RAG / e-commerce search systems (2024-2026) that map directly to our stack (Next.js 16, TypeScript, Supabase pgvector, OpenAI gpt-4o-mini + text-embedding-3-small) and, most importantly, our current concrete failure modes.

**Our failure modes (the five things this doc has to address)**:
1. Main product vs accessory ranking — "יש לכם מיני בר?" returns parts/installation services.
2. Vocabulary mismatch — "מיני בר" vs "בר מים", "filter" vs "מסנן".
3. LLM rule compliance — "only mention products you link" gets violated.
4. Broad vs specific query handling — when to clarify, when to answer.
5. Follow-up turns — "tell me more about it" loses the active product.

TL;DR is at the very bottom.

---

## 1. The `understandQuery()` layer: what real systems do

Every production RAG e-commerce system in 2024-2026 has converged on the same pattern: **an LLM call before retrieval** that takes (current turn + short history) and emits structured JSON. This is variously called query understanding, query categorization, query rewriting, query transformation, or the "decide layer". Mercari, Algolia NeuralSearch, Shopify's conversational commerce work, and essentially every LangChain / LlamaIndex advanced retrieval pipeline use it.

**Why it works**: the LLM is very good at the fuzzy part (what does the customer mean?) and lousy at the precise part (what exact products match?). Structured output hands the hard-but-fuzzy work to the LLM, then retrieval (deterministic) does the hard-but-precise work.

### Mercari's pattern (closest precedent to our problem)

Mercari built a query categorizer (DistilBERT, then LLM-based) that maps a free-text query to a leaf-category probability distribution plus metadata. Doubling converted-keyword coverage online was their headline result. Their LLM-era follow-up paper describes the same loop but using an LLM with structured output instead of a fine-tuned classifier — which is exactly what we should do, because we have 486 products, not 400 million.

### Omni-RAG / Deep Query Understanding (2025 paper)

Splits query understanding into three modules: **Deep Query Understanding and Decomposition** (denoise + decompose multi-intent queries into structured sub-queries), **Intent-Aware Knowledge Retrieval**, and **Reranking and Generation**. The key insight: multi-intent queries should be split into sub-queries, each retrieved separately. Applied to our case: "יש לכם מיני בר שמתאים למים קשים?" is actually two intents — "mini bar" (product category) and "hard water compatibility" (feature filter).

### Recommended schema for our `understandQuery()`

Use OpenAI structured outputs with `strict: true` and a Zod schema. Here is a concrete schema tuned to our problems:

```ts
// lib/ai/understandQuery.ts
import { z } from "zod";

export const QueryUnderstanding = z.object({
  // --- What the user wants to do ---
  intent: z.enum([
    "browse",        // "what mini bars do you have"
    "specific_product", // "Tami 4 Family, what's the price"
    "compare",       // "X vs Y"
    "compatibility", // "does filter X fit Tami 4"
    "how_to",        // "how do I replace the filter"
    "support",       // "my filter is leaking"
    "order_status",  // "where is my order" — escalate
    "smalltalk",     // "hi", "thanks"
    "out_of_scope",  // "what's the weather"
  ]),

  // --- How confident/narrow the query is ---
  specificity: z.enum(["broad", "narrow", "exact"]),
  //  broad  = "I want a filter"         -> clarify
  //  narrow = "I want a mini bar"        -> show top candidates in category
  //  exact  = "ROP DOMO 500 price"       -> answer directly

  // --- Conversation continuity ---
  refers_to_previous: z.boolean(),
  // if true, resolver must pin/lookup the "active product" from prior turn

  // --- Normalized search inputs ---
  // A clean, standalone rewrite of the user's intent (pronoun-resolved,
  // typo-corrected, multi-turn context injected). This is what we embed.
  rewritten_query: z.string(),

  // Alternative phrasings for synonym/vocabulary-mismatch coverage.
  // Required: include Hebrew + English brand variants where relevant.
  // e.g. ["מיני בר", "בר מים", "water bar", "mini bar"]
  query_variants: z.array(z.string()).min(1).max(4),

  // --- Structured filters the user implied ---
  category_hints: z.array(z.string()), // e.g. ["mini-bar","water-bar"]
  brand_hints: z.array(z.string()),    // e.g. ["Tami4","Soda Stream"]
  feature_hints: z.array(z.string()),  // e.g. ["hot-water","cold-water","hard-water"]
  price_max_ils: z.number().nullable(),
  price_min_ils: z.number().nullable(),

  // --- THE fix for failure mode #1 ---
  // "What level of the product hierarchy does the user want?"
  product_type: z.enum([
    "main_unit",      // the actual appliance
    "replacement_part", // filter cartridge, O-ring
    "accessory",      // stand, carbon refill
    "service",        // installation, repair
    "any",            // unknown — let retrieval decide
  ]),
  // default to "main_unit" unless the user explicitly asked for a part

  // --- Gate for clarification / answer / escalation ---
  needs_clarification: z.boolean(),
  clarification_question: z.string().nullable(),
  //  if needs_clarification is true, the bot asks this instead of retrieving

  should_escalate: z.boolean(), // order status, angry customer, complex support
});
```

**Key design choices**:

- `product_type` is the single most important field for our problem #1. Having the LLM commit to "main_unit" vs "accessory" upstream, then applying it as a **hard filter** at the SQL level, is far more reliable than post-hoc re-ranking. If confidence is low, LLM can emit `any`.
- `rewritten_query` is what we embed — never embed the raw user turn. This fixes problem #5 (follow-ups) automatically: the LLM sees the last N turns and produces a standalone query.
- `query_variants` fixes problem #2 (vocabulary mismatch). We embed each variant and union the results (multi-query retrieval, see §4).
- `needs_clarification` + `specificity` together fix problem #4.
- Do NOT let the LLM do the actual retrieval. It names what to retrieve; Postgres retrieves.

**How much can the LLM handle?** gpt-4o-mini is strong enough for this schema. Budget ~400-700 output tokens per call. At merital scale (thin traffic, dozens of queries/day), this is ~$0.001 per call. Don't over-optimize.

**Sources**:
- [Mercari: LM-based query categorization](https://engineering.mercari.com/en/blog/entry/20231222-language-model-based-query-categorization-for-query-understanding/)
- [Mercari: LLM-based category classification](https://engineering.mercari.com/en/blog/entry/20240411-large-scale-item-categoraization-using-llm/)
- [Omni-RAG: LLM-assisted query understanding (arxiv 2506.21384)](https://arxiv.org/abs/2506.21384v1)
- [Algolia NeuralSearch intro](https://www.algolia.com/blog/product/introducing-algolia-neuralsearch)
- [OpenAI structured outputs](https://openai.com/index/introducing-structured-outputs-in-the-api/)

---

## 2. Intent classification taxonomies for product search

The literature converges on three axes, not one:

**Axis A — Transactional intent**: informational / navigational / transactional / commercial-investigation. This is the classic Broder/SEO taxonomy, still used because it's actually useful for ranking downstream (transactional queries should surface buy buttons; informational should surface FAQ answers).

**Axis B — Specificity**: broad / narrow / exact. Grid Dynamics and Amazon's query auto-complete papers both note that 30-40% of sessions start with broad queries ("I want a filter"). Production systems handle this with clarification trees or faceted refinement — not by guessing.

**Axis C — Product hierarchy level**: main product / variant / accessory / part / service. This is the axis most RAG tutorials skip, and it's exactly where we're failing. Amazon's product type taxonomy, Shopify's product-vs-variant model, and Boost Commerce's merchandising rules all treat this as a first-class dimension.

**Practical takeaway**: our schema (§1) combines all three axes into one understandQuery call. Don't over-engineer with separate classifiers — one structured output call is cheaper, more cohesive, and empirically better than a pipeline of small classifiers.

**Sources**:
- [Grid Dynamics: Understanding search query intent with deep learning](https://www.griddynamics.com/blog/understanding-search-query-intent-with-deep-learning)
- [Hierarchical Query Classification in E-commerce Search (arxiv 2403.06021)](https://arxiv.org/pdf/2403.06021)
- [Fully-Automated Broad Intent Categorization (ACL 2025)](https://aclanthology.org/2025.emnlp-industry.29.pdf)
- [Extreme Multi-label Query Classification for E-commerce](https://sigir-ecom.github.io/eCom24Papers/paper_11.pdf)

---

## 3. Main-product-vs-accessory: how production shops fix our problem #1

This is a known, named failure mode. When you search "iPhone", the naive retrieval returns 40 cases and 3 phones because cases mention "iPhone 12, iPhone 13, iPhone 14..." and phones say "iPhone" once. Every serious e-commerce search system fixes it the same way.

**Pattern 1: Product type as a hard filter** (what we recommend)

Tag every product at ingest time with `product_type ∈ {main_unit, replacement_part, accessory, service}`. The LLM's understandQuery emits the same enum. SQL applies it as `WHERE product_type = $1` (or `IN (...)` if the LLM says `any`).

Because we have only ~486 products, we can do this once, manually-assisted, during ingest:
- Heuristic pass: regex on Hebrew words like "מסנן החלפה" (replacement filter), "התקנה" (installation), "אביזר" (accessory), price thresholds (parts <₪300 is a strong signal), category path from Algolia (if available).
- LLM pass: feed each product title + description to gpt-4o-mini with "classify as main_unit / replacement_part / accessory / service / unknown". ~$0.50 one-time.
- Human review: spot-check 50 uncertain ones by hand.

Store in the `products.product_type` column as a plain Postgres enum. Index it.

**Pattern 2: Demote-by-rule at query time** (Boost Commerce, Shopify Search & Discovery)

Shopify's ecosystem uses "merchandising rules" with this priority ladder: Hide > Banner > Pin > Filter > Demote > Boost. For our case: when intent = browse and product_type_hint = main_unit, apply `score = score * 0.3` to everything tagged accessory/part. This is a hack but a known-good hack — it handles the edge case where someone says "I want a filter system" and should get a main unit but the word "filter" matches cartridges too.

**Pattern 3: Learning-to-rank / click-through training**

Amazon, Mercari, Zalando all do this eventually. Not for us at 486 products and zero click data. Skip.

**Recommendation for us**: Pattern 1 as the primary fix, Pattern 2 as a safety net for cases where the LLM says `any`.

```sql
-- Sketch: main product preference in the retrieval SQL
WITH candidates AS (
  SELECT id, title, description, embedding, product_type,
         1 - (embedding <=> $query_vec) AS sim
  FROM products
  WHERE ($product_type_filter = 'any' OR product_type = $product_type_filter)
)
SELECT *,
       sim * CASE
         WHEN $intent = 'browse' AND product_type = 'main_unit'        THEN 1.0
         WHEN $intent = 'browse' AND product_type = 'accessory'        THEN 0.4
         WHEN $intent = 'browse' AND product_type = 'replacement_part' THEN 0.3
         ELSE 1.0
       END AS score
FROM candidates
ORDER BY score DESC
LIMIT 10;
```

**Sources**:
- [Algolia: how ecommerce search handles different query types](https://www.algolia.com/blog/ecommerce/how-ecommerce-search-engines-handle-different-types-of-queries)
- [Go Fish Digital: ranking search results and product queries](https://gofishdigital.com/blog/ranking-search-results-and-product-queries/)
- [Boost Commerce merchandising rules](https://help.boostcommerce.net/article/840-merchandising-rules-for-commerce-search)
- [Rethinking E-Commerce Search (arxiv 2312.03217)](https://arxiv.org/html/2312.03217v1)

---

## 4. Hybrid retrieval beyond what we're doing

We already do vector + tag + keyword boost. Here's the honest upgrade path, ranked by ROI for our 486-product scale.

### 4a. BM25 + dense vector with RRF (highest ROI)

This is the industry-standard fix for vocabulary mismatch (problem #2). Dense embeddings get you semantic coverage ("מיני בר" ≈ "בר מים"); BM25 gets you exact-token wins ("ROP DOMO 500"). RRF combines them without any score-normalization headache.

Reports in 2024-2025 from ParadeDB, Tiger Data, and Supabase: hybrid RRF typically gives +8-15% retrieval precision over pure vector, and one production case went from 62% to 84%.

**We do NOT need ParadeDB / pg_search / VectorChord** — Postgres built-in `tsvector` is plenty for 486 Hebrew products. Supabase has an official hybrid-search tutorial with RRF using only `pgvector` + `tsvector`.

```sql
-- Adapted from Supabase's official hybrid_search pattern.
-- k=50 is their default; k=60 is the more commonly cited RRF constant.
CREATE OR REPLACE FUNCTION hybrid_search(
  query_text text,
  query_embedding vector(1536),
  match_count int,
  full_text_weight float DEFAULT 1.0,
  semantic_weight float DEFAULT 1.0,
  rrf_k int DEFAULT 60
)
RETURNS SETOF products
LANGUAGE sql
AS $$
WITH full_text AS (
  SELECT id,
         row_number() OVER(ORDER BY ts_rank_cd(fts, websearch_to_tsquery(query_text)) DESC) AS rank
  FROM products
  WHERE fts @@ websearch_to_tsquery(query_text)
  LIMIT LEAST(match_count * 2, 30)
),
semantic AS (
  SELECT id,
         row_number() OVER(ORDER BY embedding <=> query_embedding) AS rank
  FROM products
  ORDER BY embedding <=> query_embedding
  LIMIT LEAST(match_count * 2, 30)
)
SELECT products.*
FROM full_text
FULL OUTER JOIN semantic USING (id)
JOIN products ON products.id = COALESCE(full_text.id, semantic.id)
ORDER BY
  COALESCE(1.0 / (rrf_k + full_text.rank), 0.0) * full_text_weight +
  COALESCE(1.0 / (rrf_k + semantic.rank),  0.0) * semantic_weight
  DESC
LIMIT match_count;
$$;
```

**Hebrew gotcha**: Postgres's default `english` tsvector config will not stem Hebrew correctly. Use `'simple'` config or a custom Hebrew dictionary. At our scale, `simple` (no stemming, just lowercasing and tokenization) is good enough and avoids introducing wrong stems. Run this once:

```sql
ALTER TABLE products
  ADD COLUMN fts tsvector
  GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(description,''))
  ) STORED;
CREATE INDEX products_fts_idx ON products USING GIN (fts);
```

### 4b. Multi-query retrieval (second-highest ROI — directly fixes our vocab problem)

LangChain's MultiQueryRetriever pattern. We already have `query_variants` in the understandQuery schema (§1). For each variant:

1. Embed it.
2. Run hybrid_search with that embedding + variant text.
3. Union the top-N of each variant by `id`, keeping the best RRF score per product.

This is cheap (embeddings are $0.02 per million tokens), and it directly solves "מיני בר" not matching "בר מים" because the LLM will emit both as variants.

```ts
// Pseudocode
const variants = understanding.query_variants; // ["מיני בר", "בר מים", "water bar"]
const allResults = new Map<string, {product: Product, bestScore: number}>();
for (const variant of variants) {
  const emb = await embed(variant);
  const hits = await hybridSearch(variant, emb, 10);
  for (const [rank, hit] of hits.entries()) {
    const score = 1 / (60 + rank);
    const existing = allResults.get(hit.id);
    if (!existing || existing.bestScore < score) {
      allResults.set(hit.id, {product: hit, bestScore: (existing?.bestScore ?? 0) + score});
    }
  }
}
const final = [...allResults.values()].sort((a,b) => b.bestScore - a.bestScore).slice(0, 8);
```

### 4c. HyDE (hypothetical document embeddings) — optional

HyDE: ask the LLM to write a fake product description that would answer the query, then embed that instead of the query. Well-documented improvements on zero-shot retrieval, especially for "what's the best X for Y" style questions where the query and the catalog are phrased very differently.

**Our verdict**: **don't implement HyDE yet**. We already have an LLM call generating `rewritten_query` + variants (§1), which is basically HyDE-lite. Pure HyDE adds latency (extra LLM round-trip) and the win over multi-query is marginal in small catalogs. Revisit if retrieval quality is still poor after §4a and §4b are in.

### 4d. Cross-encoder reranking — probably skip for now

Research says cross-encoders give +33-40% NDCG improvement at +120ms latency. Sounds great, but:

- That gain is measured on BEIR/MTEB with tens of thousands of documents.
- With 486 products, after (hybrid + multi-query + product_type filter), you'll have maybe 8-15 candidates. A good LLM `decide` step (§1) + deterministic rerank by `product_type` + `price match` + `category match` does the same job for free.
- Adding Cohere Rerank or BGE means another API key, another vendor, another failure mode, 150-400ms of latency on a WhatsApp bot where round-trip is already 2-5s.

**Rule of thumb from the research**: reranking wins when stage 1 returns 100+ candidates. For 10-15, you don't have enough material for reranking to help.

**Revisit if**: after implementing everything else, eval still shows top-3 miss rate >15%. Then try FlashRank (the lightest reranker, runs locally, no API) before Cohere.

**Sources**:
- [Supabase hybrid search docs](https://supabase.com/docs/guides/ai/hybrid-search)
- [ParadeDB: hybrid search in PostgreSQL missing manual](https://www.paradedb.com/blog/hybrid-search-in-postgresql-the-missing-manual)
- [Jonathan Katz: hybrid search with Postgres and pgvector](https://jkatz05.com/post/postgres/hybrid-search-postgres-pgvector/)
- [Tiger Data: PostgreSQL hybrid search with pgvector and Cohere](https://www.tigerdata.com/blog/postgresql-hybrid-search-using-pgvector-and-cohere)
- [LangChain query transformations blog](https://blog.langchain.com/query-transformations/)
- [HyDE on Haystack docs](https://docs.haystack.deepset.ai/docs/hypothetical-document-embeddings-hyde)
- [ZeroEntropy: reranker guide 2025/2026](https://www.zeroentropy.dev/articles/ultimate-guide-to-choosing-the-best-reranking-model-in-2025)
- [Agentset: best reranker tests](https://agentset.ai/blog/best-reranker)

---

## 5. When to clarify vs answer

Two schools of thought; combine both.

**School A — confidence-threshold** (algorithmic): If top retrieval result similarity is below X, or the gap between top-1 and top-2 is below Y, ask for clarification. Simple, deterministic, doesn't cost an extra LLM call. But threshold tuning is annoying and brittle across languages.

**School B — LLM decides** (agentic): Let the understandQuery LLM emit `needs_clarification: true` + `clarification_question`. This is what we already have in the schema (§1).

**Recommendation**: combine.

1. LLM has first say via `needs_clarification`. It sees the user's words and knows "I want a filter" is broad.
2. Retrieval has second say: if top-1 similarity is high (> 0.8) AND the top result is a `main_unit` AND the gap to top-2 is large, **override** LLM's `needs_clarification=true` and just answer. This handles "I want a filter" when we happen to sell exactly one filter.
3. If both the LLM says broad AND retrieval says "no clear winner", ask the LLM's `clarification_question`.
4. Hard cap: never ask more than 1 clarifying question per "episode" — if still ambiguous after one, show 3-5 candidates and let the user pick.

This matches AWS QnABot's pattern and Microsoft's recommended RAG pattern for ambiguous queries.

**Sources**:
- [AWS QnABot: text generation and query disambiguation](https://docs.aws.amazon.com/solutions/latest/qnabot-on-aws/text-generation-and-query-disambiguation-using-llms.html)
- [Microsoft Q&A: handling ambiguous RAG queries](https://learn.microsoft.com/en-us/answers/questions/1460742/handling-ambiguous-knowledge-base-queries-(rag))
- [AWS: improving LLM responses in RAG with user interaction](https://aws.amazon.com/blogs/machine-learning/improve-llm-responses-in-rag-use-cases-by-interacting-with-the-user/)

---

## 6. Hebrew / multilingual RAG notes

**text-embedding-3-small on Hebrew**: OpenAI claims multilingual improvements over ada-002 but publishes benchmarks only on European languages. Community reports on Hebrew: usable but not great. It understands that "מיני בר" and "water bar" are related-ish, but struggles with morphological inflections ("הפילטר", "פילטרים", "לפילטר" — all forms of "filter").

**Preprocessing wins**:
- **Strip niqqud** (vowel marks `\u0591-\u05C7`) before embedding. Catalog text rarely has niqqud, but user turns sometimes do (especially from assistive keyboards). Keeps embeddings consistent.
- **Lowercase English brand names** and store them alongside Hebrew. Tami4, TAMI4, tami 4 all collapse. Merital's catalog already mixes English brand + Hebrew descriptor; the ingest should normalize this.
- **Tokenize prefixed particles** (ו, ה, ב, ל, מ, ש) into separate tokens for the tsvector. This is where Hebrew morphology bites: `"הפילטר"` and `"פילטר"` look different to tsvector('simple'). The cheap fix is a regex preprocessor in a generated column.
- **Build a synonym table** for the most painful cases (`מיני בר` ↔ `בר מים` ↔ `water bar`, `מסנן` ↔ `filter` ↔ `פילטר`). This is 20-30 rows of hand-curated mappings stored as a Postgres table, applied at ingest (duplicate into tsvector text) AND at query time (add as variants in understandQuery's prompt via few-shot examples).

```sql
-- synonyms table
CREATE TABLE synonyms (
  canonical text PRIMARY KEY,
  variants text[]
);

-- e.g.
INSERT INTO synonyms VALUES
  ('mini_bar', ARRAY['מיני בר', 'בר מים', 'water bar', 'mini bar', 'מיני-בר']),
  ('filter',   ARRAY['פילטר', 'מסנן', 'filter', 'פילטרים']);
```

Inject the relevant synonym row into the understandQuery prompt (via RAG over the synonyms table) or just dump the whole table into the system prompt — it's tiny and fits in a few hundred tokens.

**Do NOT** switch away from text-embedding-3-small unless you're prepared to run a DictaLM / AlephBERT model yourself. For 486 products, the multilingual-3-small embeddings + synonym table + BM25 fallback is well short of a Hebrew-specialized model and well ahead of just hoping embeddings work.

**Sources**:
- [NNLP-IL Hebrew Resources](https://github.com/NNLP-IL/Hebrew-Resources)
- [What's Wrong with Hebrew NLP (ACL)](https://aclanthology.org/D19-3044/)
- [DictaLM 2.0 (arxiv)](https://arxiv.org/html/2407.07080v1)
- [Improving Hebrew Q&A via prompting](https://medium.com/data-science/improving-hebrew-q-a-models-via-prompting-20f5fb5a2f36)

---

## 7. LLM rule compliance — the "only mention products you linked" problem

Our problem #3: telling gpt-4o-mini "only mention products you also link" in the system prompt is unreliable. Post-processing works but feels like a patch.

**The best fix is structural, not prompt-engineered**. Three layers in order of increasing guarantee:

### Layer 1: Structured output where the product list IS the message

Don't ask the LLM to write prose and then link. Ask it to emit a structured response:

```ts
const BotResponse = z.object({
  reply_text: z.string(),         // Hebrew, no product names
  products: z.array(z.object({
    id: z.string(),               // MUST be from the retrieved set
    why: z.string(),              // one-line reason
  })).max(5),
  ask_clarification: z.string().nullable(),
  escalate: z.boolean(),
});
```

Then render in TypeScript: the reply_text is the prose, and products are appended as formatted bullets with links. The LLM **physically cannot** mention a product name in `reply_text` without the renderer also emitting it in `products`, because `reply_text` is just the intro/outro and product names live in the `products` array.

To be even stricter: post-validate that `reply_text` does not contain any product names from the full catalog. If it does, strip them or regenerate.

### Layer 2: Enum-constrained IDs

With `strict: true` structured outputs, you can constrain `products.id` to an enum of the exact IDs you retrieved:

```ts
const ids = retrievedProducts.map(p => p.id) as [string, ...string[]];
const BotResponse = z.object({
  products: z.array(z.object({
    id: z.enum(ids),  // literally cannot return a hallucinated ID
    why: z.string(),
  })).max(5),
  // ...
});
```

This is the single most underused OpenAI feature. It makes "hallucinated product ID" mathematically impossible.

### Layer 3: Deterministic post-validation as a safety net

Keep the post-processor. But now it should almost never trigger. When it does, log it as a bug to investigate.

**Sources**:
- [OpenAI introducing structured outputs in the API](https://openai.com/index/introducing-structured-outputs-in-the-api/)
- [OpenAI API docs: structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [Agenta.ai: guide to structured outputs and function calling](https://agenta.ai/blog/the-guide-to-structured-outputs-and-function-calling-with-llms)

---

## 8. Follow-up turns / pronoun resolution (problem #5)

The industry-standard fix is **query rewriting into a standalone question as step 1 of every turn**. This is what Elastic, LangChain's History-Aware Retriever, LlamaIndex's Contextual Chat Engine, and AWS QnABot all do.

Our understandQuery (§1) already includes `rewritten_query` which takes history into account. The rule is:

1. Keep a rolling window of the last 3-5 turns (user + bot pairs) in the conversation state.
2. Pass that window + the current user turn to understandQuery.
3. The LLM emits `rewritten_query` — a standalone, context-free version. Example: user says "תספר לי יותר" after the bot showed ROP DOMO 500 → rewritten_query = "מידע נוסף על ROP DOMO 500".
4. Embed `rewritten_query`, not the original user message.

Additionally, **track an "active product" pin** explicitly in conversation state:

```ts
type ConversationState = {
  turns: Turn[];                  // last 5 user+bot pairs
  active_product_id: string | null; // last product the user engaged with
  active_category: string | null;
  last_clarification_asked: string | null; // to avoid repeating
};
```

When understandQuery's `refers_to_previous` is true AND `active_product_id` is set, skip retrieval entirely and look up the pinned product directly. When the user says "תספר לי יותר על המחיר", you don't need to re-retrieve — you just need to re-generate with the pinned product as context.

This is cheaper, more reliable, and matches the "dialogue state tracker" pattern from task-oriented dialog systems.

**Sources**:
- [Elastic search labs: chat history and follow-up questions](https://www.elastic.co/search-labs/tutorials/chatbot-tutorial/implementation/history)
- [LangChain query transformations](https://blog.langchain.com/query-transformations/)
- [Learning When to Retrieve, What to Rewrite (arxiv 2409.15515)](https://arxiv.org/html/2409.15515v1)
- [Conversational RAG / context across multi-turn dialogues](https://articles.chatnexus.io/knowledge-base/conversational-rag-maintaining-context-across-mult/)

---

## 9. WhatsApp conversation patterns

GreenAPI (our delivery layer) passes raw text. We don't get Meta Cloud's native interactive buttons / lists. Some WhatsApp Web gateways let you send "list messages" and "reply buttons" but it's flaky. Design for text-first.

**What to lift from conversational-UI best practices, adapted for plain text**:

- **Keep turns short**. 2-3 sentences max. Water-filtration customers on WhatsApp are busy / impatient.
- **Emoji-number menus** instead of buttons for product picks: "1️⃣ ROP DOMO 500 — ₪1,549 2️⃣ ...". Users can reply with "1" or text.
- **"Episode" cap**: 3 turns max on any single customer intent before offering handoff. Matches Infobip's "<3 inputs after greeting" rule.
- **No "I'm an AI" framing** (per your brand rules in CLAUDE.md). Open with a simple "שלום" and dive into helping.
- **Offer product link on every product mention**. Even one product name should come with the URL — customers will tap through, increasing trust.
- **Graceful handoff**: hard-coded phrase triggers ("לדבר עם נציג", "אנושי", "תעביר אותי") jump straight to an escalation state that silences the bot until owner replies manually.
- **Manual-reply cooldown** (already in your hard rules): after the owner types in WhatsApp manually, the bot waits N minutes before it dares respond again.

**Sources**:
- [Infobip: how to design WhatsApp chatbots](https://www.infobip.com/blog/whatsapp-chatbot-quick-guide)
- [Onething Design: conversational UI best practices](https://www.onething.design/post/best-practices-for-conversational-ui-design)
- [Aurora: WhatsApp chatbot best practices](https://www.aurorainbox.com/en/2025/04/10/whatsapp-chatbot-best-practices/)
- [BusinessChat.io: WhatsApp chatbot ultimate guide](https://www.businesschat.io/post/whatsapp-chatbot-ultimate-guide)

---

## 10. The end-to-end pipeline we should build

Putting it all together, one turn goes through this pipeline:

```
user msg
  │
  ▼
┌──────────────────────────────────────────────┐
│ 1. Router (existing, capability-based)       │
│    Fast-path: smalltalk/escalation/outofscope│
│    Else: productQA                           │
└──────────────────────────────────────────────┘
  │
  ▼ (productQA only)
┌──────────────────────────────────────────────┐
│ 2. understandQuery() — one LLM call          │
│    Input: current turn + last 5 turns        │
│           + active_product_id pin            │
│           + synonym table excerpt            │
│    Output: QueryUnderstanding struct (§1)    │
│      - rewritten_query                       │
│      - query_variants[]                      │
│      - product_type                          │
│      - needs_clarification + question        │
│      - refers_to_previous                    │
└──────────────────────────────────────────────┘
  │
  ├── refers_to_previous AND active pinned?
  │     → skip retrieval, use pinned product
  │
  ├── needs_clarification AND no top candidate?
  │     → return clarification_question
  │
  ▼ (normal retrieval path)
┌──────────────────────────────────────────────┐
│ 3. Multi-query hybrid retrieval              │
│    For each variant in query_variants:       │
│      - Embed variant                         │
│      - SQL: hybrid_search(variant, emb, 10)  │
│        WHERE product_type matches (§3 SQL)   │
│    Union by id, sum RRF scores               │
│    Top 10 candidates                         │
└──────────────────────────────────────────────┘
  │
  ▼
┌──────────────────────────────────────────────┐
│ 4. Post-rank (deterministic, no LLM)         │
│    - Boost main_unit when intent=browse      │
│    - Tie-break on title-token match          │
│    - Filter by brand_hints if set            │
│    Top 5                                      │
└──────────────────────────────────────────────┘
  │
  ▼
┌──────────────────────────────────────────────┐
│ 5. Confidence gate                           │
│    if top-1 sim < 0.5 AND no clear winner    │
│      → ask LLM's clarification_question      │
│      (or generic "תוכל לפרט?")               │
└──────────────────────────────────────────────┘
  │
  ▼
┌──────────────────────────────────────────────┐
│ 6. Generate response — one LLM call          │
│    strict structured output (§7 layer 2)     │
│    products.id constrained to top-5 IDs      │
│    reply_text may not contain product names  │
└──────────────────────────────────────────────┘
  │
  ▼
┌──────────────────────────────────────────────┐
│ 7. Render + send                             │
│    reply_text + product links with emoji     │
│    update conversation state                 │
│    (active_product_id = top product.id)     │
└──────────────────────────────────────────────┘
```

Two LLM calls per turn (understand, generate). ~$0.002/turn at current prices. Both calls use structured outputs. Both are individually auditable. This is the pattern.

---

## TL;DR — answers to your specific questions

### What the `understandQuery()` schema should return

See §1 for the full schema. The load-bearing fields:

- `intent` — for routing and for deciding whether to retrieve
- `specificity` — broad/narrow/exact, drives clarify-vs-answer
- `refers_to_previous` + `rewritten_query` — solves follow-up turns
- `query_variants[]` — solves vocabulary mismatch via multi-query retrieval
- `product_type` — main_unit/accessory/part/service, solves the mini-bar vs installation problem as a hard filter
- `category_hints[]`, `brand_hints[]`, `feature_hints[]`, `price_min/max` — feed the SQL WHERE clause
- `needs_clarification` + `clarification_question` — let the LLM ask for more info when it's unsure
- `should_escalate` — hand off to human

Use OpenAI structured outputs with `strict: true` and Zod, gpt-4o-mini. Budget ~500 output tokens.

### Is reranking worth it for 486 products?

**No, not yet**. The research consensus: rerankers shine at 100+ candidates. With hybrid search + product_type filter + multi-query we'll have 10-15 candidates post-retrieval. At that scale, a deterministic post-rank (title match + product_type boost + brand match) plus a structured-output LLM generator does the same work without the extra vendor, API key, latency, and cost. Revisit only if eval shows top-3 miss rate > 15% after everything else is in. If you revisit, start with FlashRank (local, free) before Cohere.

### Top 3 patterns that would directly fix current problems

1. **`product_type` as a hard filter, set at ingest time by LLM-assisted classification.** Directly fixes failure mode #1 (mini bar returning accessories). This is the highest-ROI change in this whole document. ~$0.50 of OpenAI credits + 1 hour of human review to tag all 486 products once.

2. **Multi-query retrieval driven by `query_variants[]` from understandQuery.** Directly fixes failure mode #2 (מיני בר ↔ בר מים). The LLM emits 2-4 variants, we embed all of them, union via RRF. Also pairs naturally with a small hand-curated synonym table injected into the understandQuery prompt.

3. **Structured output with `products.id` constrained to an enum of retrieved IDs.** Directly fixes failure mode #3 (LLM linking rule violations). Makes it mathematically impossible to mention a product that isn't linked, because the product names live in a separate field the LLM has to populate with real IDs.

Bonus fourth: **Query rewriting + active_product_id pin in conversation state**. Fixes failure mode #5 (follow-ups).

### One thing NOT to do

**Do not implement HyDE.** It's shiny, it's well-published, and it's tempting because it promises "better embeddings for free". In our architecture it is strictly dominated by the understandQuery + multi-query pattern we're already building: understandQuery already produces a cleaned-up rewritten query and variants, which is HyDE-lite with better conversational grounding. Pure HyDE adds another LLM round-trip (+latency, +cost) for a diminishing marginal win on a small catalog. Revisit only if, after everything else, retrieval recall is still the bottleneck — which it won't be.

Second-place trap to avoid: **don't reach for a cross-encoder reranker or Cohere Rerank just because every RAG blog post tells you to**. Same reason: it's tuned for 100-1000 candidate stages, not 10-15. Your LLM generate step (§7) already acts as a "mini reranker" with much better language understanding than any dedicated reranker model.

---

## Sources (consolidated)

- [Mercari: LM-based query categorization](https://engineering.mercari.com/en/blog/entry/20231222-language-model-based-query-categorization-for-query-understanding/)
- [Mercari: LLM-based large-scale item categorization](https://engineering.mercari.com/en/blog/entry/20240411-large-scale-item-categoraization-using-llm/)
- [Omni-RAG: LLM-assisted query understanding (arxiv 2506.21384)](https://arxiv.org/abs/2506.21384v1)
- [Hierarchical Query Classification in E-commerce (arxiv 2403.06021)](https://arxiv.org/pdf/2403.06021)
- [Fully-Automated Broad Intent Categorization (ACL 2025)](https://aclanthology.org/2025.emnlp-industry.29.pdf)
- [Extreme Multi-label Query Classification for E-commerce (SIGIR 2024)](https://sigir-ecom.github.io/eCom24Papers/paper_11.pdf)
- [Rethinking E-Commerce Search (arxiv 2312.03217)](https://arxiv.org/html/2312.03217v1)
- [Algolia: introducing NeuralSearch](https://www.algolia.com/blog/product/introducing-algolia-neuralsearch)
- [Algolia: uncover the right LLM for your use case](https://www.algolia.com/blog/ai/uncover-the-right-llm-for-your-use-case)
- [Algolia: how ecommerce search engines handle query types](https://www.algolia.com/blog/ecommerce/how-ecommerce-search-engines-handle-different-types-of-queries)
- [Grid Dynamics: understanding search query intent](https://www.griddynamics.com/blog/understanding-search-query-intent-with-deep-learning)
- [Go Fish Digital: ranking search results and product queries](https://gofishdigital.com/blog/ranking-search-results-and-product-queries/)
- [Shopify: multimodal LLMs for the global catalogue (ICLR 2025)](https://shopify.engineering/leveraging-multimodal-llms)
- [Boost Commerce: merchandising rules](https://help.boostcommerce.net/article/840-merchandising-rules-for-commerce-search)
- [OpenAI: introducing structured outputs in the API](https://openai.com/index/introducing-structured-outputs-in-the-api/)
- [OpenAI API: structured outputs guide](https://developers.openai.com/api/docs/guides/structured-outputs)
- [OpenAI API: function calling guide](https://developers.openai.com/api/docs/guides/function-calling)
- [Agenta.ai: guide to structured outputs and function calling](https://agenta.ai/blog/the-guide-to-structured-outputs-and-function-calling-with-llms)
- [Supabase: hybrid search guide](https://supabase.com/docs/guides/ai/hybrid-search)
- [Supabase: semantic search guide](https://supabase.com/docs/guides/ai/semantic-search)
- [ParadeDB: hybrid search in PostgreSQL missing manual](https://www.paradedb.com/blog/hybrid-search-in-postgresql-the-missing-manual)
- [Tiger Data: PostgreSQL hybrid search with pgvector and Cohere](https://www.tigerdata.com/blog/postgresql-hybrid-search-using-pgvector-and-cohere)
- [Tiger Data: pg_textsearch BM25 in Postgres](https://www.tigerdata.com/blog/introducing-pg_textsearch-true-bm25-ranking-hybrid-retrieval-postgres)
- [Jonathan Katz: hybrid search with Postgres and pgvector](https://jkatz05.com/post/postgres/hybrid-search-postgres-pgvector/)
- [VectorChord: hybrid search docs](https://docs.vectorchord.ai/vectorchord/use-case/hybrid-search.html)
- [DEV: building hybrid search with pgvector and FTS and RRF](https://dev.to/lpossamai/building-hybrid-search-for-rag-combining-pgvector-and-full-text-search-with-reciprocal-rank-fusion-6nk)
- [Rick Hightower: BM25 + pgvector + embedding rerank + HyDE](https://medium.com/@richardhightower/stop-the-hallucinations-hybrid-retrieval-with-bm25-pgvector-embedding-rerank-llm-rubric-rerank-895d8f7c7242)
- [LangChain: query transformations blog](https://blog.langchain.com/query-transformations/)
- [LangChain: multi-query retriever approach](https://medium.com/@kbdhunga/advanced-rag-multi-query-retriever-approach-ad8cd0ea0f5b)
- [Haystack: Hypothetical Document Embeddings](https://docs.haystack.deepset.ai/docs/hypothetical-document-embeddings-hyde)
- [Zilliz: improve RAG with HyDE](https://zilliz.com/learn/improve-rag-and-information-retrieval-with-hyde-hypothetical-document-embeddings)
- [ZeroEntropy: ultimate guide to reranking 2025](https://www.zeroentropy.dev/articles/ultimate-guide-to-choosing-the-best-reranking-model-in-2025)
- [Agentset: best reranker tested](https://agentset.ai/blog/best-reranker)
- [Analytics Vidhya: top 7 rerankers for RAG](https://www.analyticsvidhya.com/blog/2025/06/top-rerankers-for-rag/)
- [Redis: 10 techniques to improve RAG accuracy](https://redis.io/blog/10-techniques-to-improve-rag-accuracy/)
- [AWS: QnABot query disambiguation with LLMs](https://docs.aws.amazon.com/solutions/latest/qnabot-on-aws/text-generation-and-query-disambiguation-using-llms.html)
- [AWS ML blog: improving LLM responses via user interaction](https://aws.amazon.com/blogs/machine-learning/improve-llm-responses-in-rag-use-cases-by-interacting-with-the-user/)
- [Microsoft Learn: handling ambiguous knowledge base queries](https://learn.microsoft.com/en-us/answers/questions/1460742/handling-ambiguous-knowledge-base-queries-(rag))
- [Evidently AI: complete guide to RAG evaluation](https://www.evidentlyai.com/llm-guide/rag-evaluation)
- [Label Studio: seven RAG pitfalls](https://labelstud.io/blog/seven-ways-your-rag-system-could-be-failing-and-how-to-fix-them/)
- [NB Data: 23 RAG pitfalls](https://www.nb-data.com/p/23-rag-pitfalls-and-how-to-fix-them)
- [Elastic: chat history and follow-up questions](https://www.elastic.co/search-labs/tutorials/chatbot-tutorial/implementation/history)
- [Learning When to Retrieve, What to Rewrite (arxiv 2409.15515)](https://arxiv.org/html/2409.15515v1)
- [ChatNexus: conversational RAG across multi-turn dialogues](https://articles.chatnexus.io/knowledge-base/conversational-rag-maintaining-context-across-mult/)
- [NNLP-IL Hebrew Resources](https://github.com/NNLP-IL/Hebrew-Resources)
- [What's Wrong with Hebrew NLP (ACL)](https://aclanthology.org/D19-3044/)
- [DictaLM 2.0 (arxiv)](https://arxiv.org/html/2407.07080v1)
- [Improving Hebrew Q&A via prompting](https://medium.com/data-science/improving-hebrew-q-a-models-via-prompting-20f5fb5a2f36)
- [Infobip: how to design WhatsApp chatbots](https://www.infobip.com/blog/whatsapp-chatbot-quick-guide)
- [Onething Design: conversational UI best practices](https://www.onething.design/post/best-practices-for-conversational-ui-design)
- [BusinessChat.io: WhatsApp chatbot ultimate guide](https://www.businesschat.io/post/whatsapp-chatbot-ultimate-guide)
- [Aurora: WhatsApp chatbot best practices 2025](https://www.aurorainbox.com/en/2025/04/10/whatsapp-chatbot-best-practices/)
- [ConvertWay: WhatsApp product recommendation chatbot for ecommerce](https://www.theconvertway.com/blog/how-to-create-a-whatsapp-product-recommendation-chatbot-for-ecommerce)
