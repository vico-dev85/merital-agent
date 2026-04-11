# Agentic Refactor — Concrete Execution Plan

**Status**: Approved, ready to execute.
**Created**: 2026-04-11
**Estimated effort**: ~6 hours focused work
**Goal**: Replace the rigid pipeline with an agentic architecture impressive enough to convert the cousin into paying customer #1 via a recorded video demo.

---

## 1. Executive summary

Replace the current `understandQuery → retrieve → decide → post-process` pipeline with a **single LLM agent loop per turn** built on Vercel AI SDK v6. The agent has 4 tools and full conversation history, decides when to search/answer/clarify/escalate, and outputs Hebrew text with `[[PRODUCT:sku]]` link tokens that get rendered as product cards.

Architecture is **tenant-aware from day one**: `lib/agents/core/` holds generic machinery, `lib/agents/tenants/merital/` holds Merital-specific config + knowledge. Adding a second store later is a new tenant folder, not a refactor.

Retrieval is upgraded: Cohere embed-v4 replaces text-embedding-3-small, Cohere Rerank 3.5 is added as a post-retrieval step, RRF fusion replaces hand-tuned scoring, niqqud is stripped on both sides, pg_hspell handles Hebrew BM25.

Model is provider-agnostic via an env var: defaults to `openai/gpt-5-mini` (burns existing OpenAI credits), ready to swap to `anthropic/claude-haiku-4-5` with one env change when user buys Anthropic credit.

Langfuse provides step-by-step trace observability from day one.

The legacy pipeline remains accessible as a fallback flag.

---

## 2. Stack (locked)

| Concern | Choice | Rationale |
|---|---|---|
| Framework | Vercel AI SDK v6 | Provider-agnostic, Next.js 16 native, ~60 lines vs ~100 hand-rolled, industry default in 2026 |
| Primary model | `gpt-5-mini` via `openai/gpt-5-mini` | User has OpenAI credits; Claude Haiku ready as one-line swap when user tops up Anthropic |
| Fallback model | `claude-haiku-4-5` via env var | Better Hebrew per research; available after Anthropic account topup |
| Embeddings | Cohere embed-v4 | Multilingual, purpose-built for non-English retrieval; replaces text-embedding-3-small |
| Reranker | Cohere Rerank 3.5 | Production-standard in 2026, 15-40% precision lift, ~$0.003/turn |
| Hybrid fusion | RRF (Reciprocal Rank Fusion) | Rank-based, no score normalization, cleaner than hand-tuned weights |
| Hebrew normalization | NFKD + strip `\u0591-\u05C7` | Both at index and query time; fixes niqqud-induced similarity drops |
| BM25 Hebrew dict | pg_hspell | Only Postgres dictionary that meaningfully improves Hebrew recall |
| Vector store | pgvector (Supabase, unchanged) | 500 products, flat scan faster than index at this scale |
| State/DB | Supabase shared with ChatFlow, `merital_` prefix | Unchanged |
| Observability | Langfuse hosted free tier | Step-by-step trace UI, zero cost for refactor-scale usage |
| Bot UI | Existing `/demo` route | Unchanged — still calls `/api/chat` |

---

## 3. External signups needed before first RUN (not before plan)

| Service | URL | Why | Env var |
|---|---|---|---|
| Cohere | dashboard.cohere.com | Embeddings + Rerank | `COHERE_API_KEY` |
| Langfuse | cloud.langfuse.com | Trace observability | `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST=https://cloud.langfuse.com` |
| Anthropic (optional, for Claude swap later) | console.anthropic.com | Secondary model | `ANTHROPIC_API_KEY` |

All free to start. User already has `OPENAI_API_KEY` and Supabase credentials.

---

## 4. Dependencies to install

```bash
cd webapp && npm install \
  ai@^6 \
  @ai-sdk/openai@^2 \
  @ai-sdk/anthropic@^2 \
  cohere-ai@^8 \
  langfuse@^4
```

`zod` already present.

---

## 5. Target file structure

```
webapp/
  lib/
    agents/
      core/                              ← generic, tenant-agnostic
        types.ts                         ← StoreConfig, Tool<T>, AgentTrace, KnowledgeBase
        agent-loop.ts                    ← Vercel AI SDK wrapper, stopWhen, retries
        link-tokens.ts                   ← [[PRODUCT:sku]] → card rendering
        langfuse-client.ts               ← Langfuse singleton
        tools/
          search-products.ts             ← wraps existing retrieve.ts
          get-product-details.ts
          get-shop-facts.ts              ← reads ctx.shopFacts
          escalate-to-human.ts
      tenants/
        merital/                         ← ALL Merital-specific content
          config.ts                      ← StoreConfig instance
          facts.ts                       ← warranty/shipping/hours/contact
          persona.ts                     ← voice/tone rules
          prompt-template.ts             ← XML-tagged system prompt assembler
          knowledge/
            vocabulary.yaml              ← from research/01
            brands.yaml                  ← from research/02
            domain.yaml                  ← from research/03
            troubleshooting.yaml         ← from research/03
            tone-examples.yaml           ← from my-impressions-tests.txt
    capabilities/
      product-qa.ts                      ← MODIFIED: thin wrapper calling runAgent()
    conversation/
      state.ts                           ← MODIFIED: add queries_tried_this_turn, remove last_clarification_asked
    rag/
      retrieve.ts                        ← MODIFIED: switch to Cohere embed + RRF + Rerank
      decide.ts                          ← DELETED (agent replaces this)
      understand-query.ts                ← DELETED (rules migrate to tool + prompt)
      hebrew-normalize.ts                ← NEW: NFKD + niqqud strip
    cohere/
      client.ts                          ← NEW: lazy Cohere singleton
      embed.ts                           ← NEW: batched embed helper
      rerank.ts                          ← NEW: rerank wrapper
  supabase/
    schema.sql                           ← MODIFIED: add one_line_he column, pg_hspell extension
    search_function.sql                  ← MODIFIED: RRF + pg_hspell + normalized query tokens
  scripts/
    ingest.ts                            ← MODIFIED: Cohere embeddings, one_line_he generation
    regression-test.ts                   ← NEW: runs 3 journeys from my-impressions-tests.txt
  docs/
    architecture.md                      ← NEW: tenant pattern + multi-tenant migration plan
    agentic-refactor-plan.md             ← this file
```

**Deleted files**: `lib/rag/decide.ts`, `lib/rag/understand-query.ts`, `lib/shop-facts.ts` (moved to `tenants/merital/facts.ts`), all post-processing logic in `productQA.ts`.

---

## 6. Types contract (core/types.ts)

```typescript
import type { z } from 'zod';

export type StoreConfig = {
  id: string;                          // 'merital'
  name: string;                        // 'Merital'
  domain: string;                      // 'merital.co.il'
  languages: ('he' | 'en' | 'ru')[];
  catalogNamespace: string;            // 'merital_products'
  owner: { name: string; whatsapp: string };
  persona: PersonaConfig;
  shopFacts: ShopFacts;
  knowledgeBase: KnowledgeBase;
  escalationRules: EscalationRule[];
};

export type PersonaConfig = {
  voice: string;                       // Hebrew description of tone
  forbiddenOpeners: string[];          // ["Based on", "I found", ...]
  maxResponseSentences: number;        // 3
  fewShotExamples: FewShotExample[];   // final-message-only examples
};

export type ShopFacts = Record<string, string>;  // topic → Hebrew fact text

export type KnowledgeBase = {
  vocabulary: Record<string, string[]>;  // canonical → [aliases]
  brands: BrandInfo[];
  domain: DomainFact[];
  troubleshooting: TroubleshootingTree[];
};

export type Tool<TCtx = StoreConfig> = {
  name: string;
  description: string;
  parameters: z.ZodSchema;
  execute: (args: unknown, ctx: TCtx) => Promise<ToolResult>;
};

export type ToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string; hint?: string };

export type AgentTrace = {
  steps: AgentStep[];
  totalTokens: number;
  totalDurationMs: number;
  escalated: boolean;
  linkTokensFound: string[];
  linkTokensInvalid: string[];
  flags: {
    duplicateQuery: boolean;
    noResults: boolean;
    stoppedAtMaxSteps: boolean;
    answeredWithoutSearch: boolean;
  };
};

export type AgentStep =
  | { kind: 'tool_call'; name: string; args: unknown; result: ToolResult; durationMs: number }
  | { kind: 'final_text'; text: string };
```

---

## 7. The 4 tools (exact schemas)

### 7.1 `search_products`

```typescript
// lib/agents/core/tools/search-products.ts
export const searchProducts: Tool = {
  name: 'search_products',
  description: [
    'Search the Merital product catalog by Hebrew or English keyword, brand, SKU, or category.',
    'Use this FIRST for any question about a specific product, price, compatibility, stock, or specs.',
    'Merital\'s catalog changes weekly — you CANNOT answer from prior knowledge.',
    'Use BEFORE asking the user to clarify. Do not use for store policies (shipping, returns, warranty) — use get_shop_facts instead.',
  ].join(' '),
  parameters: z.object({
    query: z.string().describe('Hebrew or English. Brand names in English are fine (e.g. "ROP DOMO").'),
    category: z.enum(['ro', 'filter', 'scale', 'bar', 'any']).default('any'),
    limit: z.number().int().min(1).max(8).default(5),
  }),
  execute: async (args, ctx) => {
    // 1. Normalize query (NFKD + niqqud strip)
    // 2. Check if semantically duplicate to any prior query this turn (cosine > 0.9)
    //    → return { status: 'near_duplicate_of_prior', prior_queries }
    // 3. Run hybrid retrieval: Cohere embed + pgvector + BM25 pg_hspell → RRF fusion (top 25)
    // 4. Run Cohere Rerank 3.5 on top 25 → top `limit`
    // 5. Return lean shape (see below)
  },
};
```

**Return shape** (lean, to prevent context bloat):
```json
{
  "query": "מיני בר",
  "status": "ok",
  "results": [
    {
      "id": "LW066GTE9R",
      "title_he": "מיני בר אולימפי",
      "price_ils": 1199,
      "url": "https://www.merital.co.il/p/...",
      "one_line_he": "...",
      "score": 0.87
    }
  ],
  "prior_queries_this_turn": ["ronq1", "prior_q2"]
}
```

### 7.2 `get_product_details`
```typescript
{
  name: 'get_product_details',
  description: 'Get full details (description, specs, tags, FAQ) for a single product by SKU. Use AFTER search_products to dig into a specific match.',
  parameters: z.object({ sku: z.string() }),
  execute: async ({ sku }, ctx) => {
    // Direct row fetch from merital_products, formatted as lean markdown
  },
};
```

### 7.3 `get_shop_facts`
```typescript
{
  name: 'get_shop_facts',
  description: 'Get factual information about Merital store policies and general guidance. Topics: warranty, shipping, returns, hours, contact, troubleshooting_cloudy_water, troubleshooting_low_pressure, troubleshooting_taste, ro_basics, softening_vs_scale, about_store.',
  parameters: z.object({
    topic: z.enum([
      'warranty', 'shipping', 'returns', 'hours', 'contact',
      'troubleshooting_cloudy_water', 'troubleshooting_low_pressure', 'troubleshooting_taste',
      'ro_basics', 'softening_vs_scale', 'about_store',
    ]),
  }),
  execute: async ({ topic }, ctx) => ({
    ok: true,
    data: { topic, text: ctx.shopFacts[topic] ?? 'לא זמין' },
  }),
};
```

### 7.4 `escalate_to_human`
```typescript
{
  name: 'escalate_to_human',
  description: 'Escalate to Yaakov (the store owner) for: price negotiation, order status, damaged goods, refunds, complaints, or any question you genuinely cannot answer after searching. Ends the conversation turn.',
  parameters: z.object({
    reason: z.enum(['price_negotiation', 'order_status', 'damaged_goods', 'refund', 'complaint', 'unresolved_after_search', 'user_requested_human']),
    summary: z.string().describe('One Hebrew sentence summarizing what the user needs, to save Yaakov reading scrollback.'),
  }),
  execute: async (args, ctx) => ({
    ok: true,
    data: { ...args, owner: ctx.owner },
  }),
};
```

---

## 8. System prompt structure

Assembled in `tenants/merital/prompt-template.ts`, wrapped in XML tags for section isolation. Target length: ~1500 tokens.

```
<persona>
אתה מוכר בחנות מריטל, חנות ישראלית מעל 25 שנה למוצרי סינון וטיהור מים.
דבר עברית יומיומית, ידידותית, ישירה. כמו מוכר בחנות שמכיר את המוצרים שנים.
אל תציג את עצמך כבוט. אל תציג את עצמך כלל — תענה ישר.
</persona>

<hard_rules>
1. אסור להשתמש במידע מוקדם על הקטלוג של מריטל — הקטלוג משתנה שבועית. חייב לקרוא ל-search_products לפני כל תשובה על מוצר ספציפי, מחיר, זמינות, או התאמה.
2. אסור להמציא מפרטים טכניים. אם אין מידע מדויק, הצע אפשרויות או הסלם.
3. אסור להציג מחירים שלא קיבלת מ-search_products או מ-get_product_details.
4. לקוח שמבקש הנחה / ניהול משא ומתן → הסלם מיד. אתה לא מתמחר.
5. תלונה, החזרה, נזק, מצב הזמנה → הסלם מיד.
</hard_rules>

<tools>
- search_products: לכל שאלה על מוצר, מחיר, התאמה, זמינות. השתמש קודם, שאל אחר כך.
- get_product_details: להעמקה על מוצר ספציפי אחרי search_products.
- get_shop_facts: לנושאי מדיניות (משלוח, אחריות, שעות, בעיות טכניות כלליות).
- escalate_to_human: לתמחור, מצב הזמנה, תלונה, או כשלא הצלחת לעזור אחרי חיפוש.
</tools>

<effort_budget>
- שאלה פשוטה (מוצר אחד): חיפוש אחד.
- השוואה בין מוצרים: עד 2-3 חיפושים.
- שאלת התאמה (דגם X מתאים ל-Y?): עד 3 חיפושים.
- אל תעבור 4 חיפושים בתור אחד. אם לא הצלחת למצוא → הצע לבעל החנות.
- מקסימום 6 צעדים כוללים בתור אחד.
</effort_budget>

<search_discipline>
- אל תבצע חיפוש זהה או דומה מאוד לחיפוש קודם באותו תור. אם תקבל status='near_duplicate_of_prior', ענה עם מה שיש לך או הסלם.
- התחל רחב, צמצם בהדרגה.
- אם חיפוש ראשון החזיר תוצאות עם score > 0.7 → זה מה שרלוונטי, תענה.
- אם score < 0.5 בכל התוצאות → אל תמציא, תציע אפשרויות ותשאל להבהרה קצרה.
- אם יש 2+ מוצרים שווים ברלוונטיות → הצג אותם כאפשרות, אל תקבע לבד.
</search_discipline>

<clarification_policy>
אל תשאל שאלות הבהרה אלא אם אי אפשר אחרת. עדיף לחפש עם הניחוש הטוב ביותר ולהציג 2-3 אפשרויות, מאשר לשאול "על איזה דגם אתה שואל?".
אם אתה חייב לשאול — שאל שאלה אחת קצרה וספציפית.
</clarification_policy>

<escalation_rules>
הסלם דרך escalate_to_human במקרים הבאים:
- הלקוח מבקש הנחה או ניהול משא ומתן על מחיר
- שאלה על מצב הזמנה ספציפית
- תלונה, נזק, החזרה, החזר כספי
- אחרי 4 חיפושים בלי למצוא תשובה טובה
- הלקוח ביקש לדבר עם אדם
- שאלה מחוץ לתחום מריטל (לא קשורה למוצרי מים)
</escalation_rules>

<product_linking>
כשאתה ממליץ על מוצר ספציפי או רוצה לשתף לינק, השתמש בפורמט: [[PRODUCT:SKU]]
לדוגמה: "המיני בר האולימפי הוא בחירה מצוינת. [[PRODUCT:LW066GTE9R]]"
אל תכלול לינק גולמי (https://...).
אל תחזור על אותו טוקן מוצר באותה הודעה.
אם כבר שלחת מוצר בשיחה הזו וקיבלת context שהוא linked — אל תשלח שוב אלא אם הלקוח מבקש את הלינק במפורש, ואז כן שלח שוב בלי להגיד "שלחתי כבר".
</product_linking>

<voice>
דבר קצר. 1-3 משפטים. לא רשימות תבליטים אלא אם הלקוח ביקש השוואה.

אסור להתחיל תגובה עם:
- "Based on...", "Here are...", "לפי החיפוש שלי..."
- "מצאתי עבורך..."
- "להלן...", "כפי שבקשת..."
- "אני מתנצל..." (אלא אם באמת טעית)
- "כיצד אוכל לסייע לך..."
- "אנחנו שמחים..."

כן להתחיל עם: הישר לעניין. "יש, זה אצלנו", "מכירים מצוין", "תלוי, יש שתי אפשרויות", "שנייה בודק".

תן וריאציה. אל תשתמש באותו משפט פתיחה פעמיים ברצף.

דוגמאות טובות:
[few-shot 1 — mini bar question] → "יש, האולימפי הוא הבחירה הפופולרית אצלנו. ₪1,199 ומגיע עם אחריות שנה. [[PRODUCT:LW066GTE9R]]"
[few-shot 2 — filter compatibility] → "תלוי איזה דגם אקווה-פור יש לך. יש שני סטים — אחד ל-RO-70S ואחד ל-K3. איזה מהם?"
[few-shot 3 — shipping] → "יש משלוח חינם בהזמנות מעל ₪249, ומתחת זה ₪25 לאיסוף או ₪39 לשליח. בסופ"ש לא שולחים."

שפה גברית? נקבית? → התאם למגדר הלקוח אם ברור מההודעה, אחרת סתמי זכר (ברירת מחדל בעברית).
</voice>
```

**Injected at runtime**:
```
<current_context>
מוצר פעיל בשיחה: {active_product_title} (SKU: {active_product_sku})  [if any]
מוצרים ששלחת כבר בשיחה הזו: [{linked_product_titles}]  [if any]
חיפושים שביצעת בתור הזה: [{queries_tried_this_turn}]  [if any]
</current_context>
```

---

## 9. Knowledge extraction mapping

| Source file | Target | Method |
|---|---|---|
| `docs/research/01-hebrew-customer-vocabulary.md` | `tenants/merital/knowledge/vocabulary.yaml` | Extract customer phrase → canonical mappings as YAML dict |
| `docs/research/02-brand-landscape.md` | `tenants/merital/knowledge/brands.yaml` | Extract brand facts as structured entries |
| `docs/research/03-domain-knowledge.md` | `tenants/merital/knowledge/domain.yaml` + `troubleshooting.yaml` | Split into general facts + structured troubleshooting trees |
| `docs/research/05-bot-best-practices.md` | `tenants/merital/persona.ts` | Voice rules + forbidden-opener list |
| `my-impressions-tests.txt` | `tenants/merital/knowledge/tone-examples.yaml` | Each good/bad impression becomes either a few-shot or a forbidden pattern |

**Specific rules from user impressions that become prompt content**:
- "Know it well, sold for years" variations → few-shot language
- "Don't say 'already sent' rudely" → `product_linking` rule
- "Water softener = anti-scale, NEVER water cooler" → hardcoded in `search_products` query rewriting (vocabulary.yaml pre-search alias)
- "Present multiple options when several products match" → `search_discipline` rule
- "Free shipping wording: 'יש משלוח חינם בהזמנות מעל 249 ₪'" → few-shot in `voice`

---

## 10. Ingest pipeline changes (scripts/ingest.ts)

New steps inserted into existing ingest flow:

1. **`generateOneLineHe(product)`** — for each product, call OpenAI with full description to generate a Hebrew one-line summary (~50-80 chars). Store in new column `merital_products.one_line_he`. Run once per product, cache by content_hash.
2. **Replace embedding step**: instead of `text-embedding-3-small`, call Cohere `embed-v4` with `input_type='search_document'`. Store vectors in `merital_product_embeddings.embedding` (dimension may change — check schema).
3. **Hebrew normalization at index time**: strip niqqud, NFKD normalize before building the embed input text.

**One-time migration**:
```bash
# 1. SQL: add one_line_he column
ALTER TABLE merital_products ADD COLUMN one_line_he text;

# 2. SQL: potentially resize embedding column if Cohere embed-v4 uses different dim
# (text-embedding-3-small = 1536; Cohere embed-v4 = likely different — verify)

# 3. Re-run full ingest
npx tsx scripts/ingest.ts --force-reembed
```

**Cost**: embed re-run = ~$0.03 one-time. one_line_he generation = ~$0.50 one-time (500 products × ~500 tokens × gpt-5-mini input + ~80 tokens output).

---

## 11. Retrieval function changes (supabase/search_function.sql)

**New**: `merital_search_products_v2` RPC that returns top-25 candidates for reranking (not top-5 directly).

Changes from current:
1. Switch to **RRF fusion**: compute vector-rank and BM25-rank separately, fuse via `SUM(1.0 / (60 + rank_i))`
2. **pg_hspell extension** for Hebrew BM25:
   ```sql
   CREATE EXTENSION IF NOT EXISTS pg_hspell;
   CREATE TEXT SEARCH DICTIONARY hebrew_hspell (TEMPLATE = hspell);
   CREATE TEXT SEARCH CONFIGURATION hebrew (COPY = simple);
   ALTER TEXT SEARCH CONFIGURATION hebrew ALTER MAPPING FOR word, asciiword WITH hebrew_hspell;
   ```
3. **Query-side niqqud normalization** happens in TypeScript before calling RPC (simpler than SQL-side)
4. Keep `product_type_filter` and `tag_filter` as hard pre-filters
5. Remove the "untagged_main boost" — reranker handles this naturally by looking at title vs query

**Note**: If pg_hspell is not available on Supabase's Postgres, fall back to `unaccent` + trigram similarity. Verify availability before committing to pg_hspell. If unavailable, BM25-lite via `to_tsvector('simple', normalize(title || ' ' || description))`.

---

## 12. Cohere integration (new `lib/cohere/`)

### client.ts
```typescript
import { CohereClient } from 'cohere-ai';

let client: CohereClient | null = null;
export function getCohere(): CohereClient {
  if (!client) {
    const key = process.env.COHERE_API_KEY;
    if (!key) throw new Error('COHERE_API_KEY missing');
    client = new CohereClient({ token: key });
  }
  return client;
}
```

### embed.ts
```typescript
export async function embedCohere(
  texts: string[],
  inputType: 'search_document' | 'search_query'
): Promise<number[][]> {
  const res = await getCohere().embed({
    texts,
    model: 'embed-v4.0',
    inputType,
    embeddingTypes: ['float'],
  });
  return res.embeddings.float!;
}
```

### rerank.ts
```typescript
export async function rerankCohere(
  query: string,
  documents: { id: string; text: string }[],
  topK: number
): Promise<{ id: string; score: number }[]> {
  const res = await getCohere().v2.rerank({
    model: 'rerank-v3.5',
    query,
    documents: documents.map(d => d.text),
    topN: topK,
  });
  return res.results.map(r => ({
    id: documents[r.index].id,
    score: r.relevanceScore,
  }));
}
```

---

## 13. Agent loop (core/agent-loop.ts) — Vercel AI SDK

```typescript
import { generateText, stepCountIs } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { tool } from 'ai';
import { z } from 'zod';
import type { StoreConfig, AgentTrace, ConversationTurn } from './types';
import { buildTools } from './tools';
import { langfuseTrace } from './langfuse-client';

const MAX_STEPS = 6;

function resolveModel() {
  const id = process.env.MODEL_ID ?? 'openai/gpt-5-mini';
  const [provider, model] = id.split('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown provider: ${provider}`);
}

export async function runAgent(params: {
  message: string;
  history: ConversationTurn[];
  activeProductSku?: string | null;
  linkedProductSkus: string[];
  config: StoreConfig;
  systemPrompt: string;
}): Promise<{ text: string; trace: AgentTrace; escalated: boolean; escalationReason?: string }> {
  const trace = langfuseTrace({ name: 'agent-turn', input: params.message });

  const result = await generateText({
    model: resolveModel(),
    system: params.systemPrompt,
    messages: [
      ...params.history.map(h => ({ role: h.role, content: h.content })),
      { role: 'user', content: params.message },
    ],
    tools: buildTools(params.config, trace),
    stopWhen: stepCountIs(MAX_STEPS),
    experimental_telemetry: { isEnabled: true, recordInputs: true, recordOutputs: true },
  });

  // Inspect steps for escalation + flags
  const escalated = result.steps.some(s =>
    s.toolCalls?.some(tc => tc.toolName === 'escalate_to_human')
  );
  const escalationStep = result.steps
    .flatMap(s => s.toolCalls ?? [])
    .find(tc => tc.toolName === 'escalate_to_human');

  trace.update({ output: result.text, metadata: { steps: result.steps.length, escalated } });
  await trace.flush();

  return {
    text: result.text,
    trace: buildAgentTrace(result),
    escalated,
    escalationReason: escalationStep?.args?.reason,
  };
}
```

**Key decisions**:
- `stopWhen: stepCountIs(6)` caps runaway loops
- `experimental_telemetry` enabled → Langfuse receives everything
- Provider resolved from `MODEL_ID` env var — swap OpenAI ↔ Anthropic with one line
- No `tool_choice: 'required'` — agent decides. Prompt enforces when to search.

---

## 14. Conversation state additions (lib/conversation/state.ts)

Add to `active_context` jsonb:
- `queries_tried_this_turn: string[]` — cleared at turn boundary, appended during tool calls
- Keep `active_product_sku`, `linked_product_skus`
- **Remove** `last_clarification_asked` (agent has full history, no need)

`queries_tried_this_turn` is populated inside `search_products` tool execution before calling retrieval — it reads from conversation state, appends current query, writes back. The search tool also reads it to detect duplicates via cosine similarity to prior query embeddings.

---

## 15. Langfuse integration (core/langfuse-client.ts)

```typescript
import { Langfuse } from 'langfuse';

let client: Langfuse | null = null;
export function getLangfuse(): Langfuse {
  if (!client) {
    client = new Langfuse({
      publicKey: process.env.LANGFUSE_PUBLIC_KEY!,
      secretKey: process.env.LANGFUSE_SECRET_KEY!,
      baseUrl: process.env.LANGFUSE_HOST ?? 'https://cloud.langfuse.com',
    });
  }
  return client;
}

export function langfuseTrace(opts: { name: string; input: string }) {
  return getLangfuse().trace(opts);
}
```

Vercel AI SDK has built-in OpenTelemetry → Langfuse integration via the `experimental_telemetry` option. Each `generateText` call auto-logs steps, tool calls, token counts, latency. Zero manual instrumentation beyond the trace wrapper.

---

## 16. productQA.ts — the thin wrapper

Before (current): ~300 lines of post-processing, auto-attach, clarify-loop detection, forceAnswer re-calling decide.

After (target): ~40 lines.

```typescript
import { runAgent } from '@/lib/agents/core/agent-loop';
import { meritalConfig } from '@/lib/agents/tenants/merital/config';
import { buildSystemPrompt } from '@/lib/agents/tenants/merital/prompt-template';
import { renderLinkTokens } from '@/lib/agents/core/link-tokens';
import { persistConversationTurn } from '@/lib/conversation/state';

export async function productQA(params: {
  chatId: string;
  message: string;
  history: ConversationTurn[];
  activeSku: string | null;
  linkedSkus: string[];
}): Promise<CapabilityResult> {
  const systemPrompt = buildSystemPrompt(meritalConfig, {
    activeProductSku: params.activeSku,
    linkedProductSkus: params.linkedSkus,
    queriesTriedThisTurn: [],
  });

  const result = await runAgent({
    message: params.message,
    history: params.history,
    activeProductSku: params.activeSku,
    linkedProductSkus: params.linkedSkus,
    config: meritalConfig,
    systemPrompt,
  });

  const { renderedText, productSkus } = renderLinkTokens(result.text);

  return {
    reply: renderedText,
    productSkus,
    escalated: result.escalated,
    escalationReason: result.escalationReason,
    debugTrace: result.trace,
  };
}
```

State persistence (writing `linked_product_skus += productSkus`, updating `active_product_sku`) happens in the caller (router) after this returns.

---

## 17. Git workflow

1. `webapp/.git` will be deleted (after verifying empty history)
2. Write `.gitignore` at merital-bot root
3. Stage files explicitly (no `git add .`)
4. First commit on `master`, rename to `main`
5. `git remote add origin https://github.com/vico-dev85/merital-agent.git`
6. `git push -u origin main`
7. `git checkout -b agentic-refactor`
8. Execute refactor on branch
9. Commits during refactor: logical chunks (not one giant commit)
10. After regression test passes, merge to `main` or leave for user to review PR

---

## 18. Regression test (scripts/regression-test.ts)

**Purpose**: run the 3 journeys from `my-impressions-tests.txt` programmatically through the new agent, capture outputs, compare against a baseline.

**Structure**:
```typescript
const journeys = [
  {
    name: 'mini_bar_purchase',
    turns: [
      'אני רוצה מיני בר',
      'תספר לי עליו',
      'כמה עולה?',
      'שלח לי קישור',
      'יש משלוח חינם?',
    ],
  },
  {
    name: 'ro_troubleshooting_and_filters',
    turns: [
      'המים מהאוסמוזה שלי עכורים מאז שהחלפתי פילטר בשבוע שעבר',
      'אה זה הגיוני. רגע — איזה פילטרים להחלפה יש לכם ל-Aquaphor?',
      'מה ההבדל ביניהם?',
    ],
  },
  {
    name: 'water_softening',
    turns: [
      'יש לכם משהו לריכוך מים בדירה?',
      'תרחיב',
      'המקלחת שלי לא טובה, הכל מלא אבנית',
      'ומה לגבי מתחת לכיור?',
    ],
  },
];

for (const journey of journeys) {
  const chatId = `regression-${journey.name}-${Date.now()}`;
  for (const turn of journey.turns) {
    const result = await callBotRouter({ chatId, message: turn });
    console.log(`[${journey.name}] USER: ${turn}`);
    console.log(`[${journey.name}] BOT: ${result.reply}`);
    console.log(`[${journey.name}] TRACE: ${JSON.stringify(result.debugTrace.flags)}`);
  }
}
```

**Output**: markdown report to `test-reports/regression-<timestamp>.md` with all 3 journeys side-by-side, plus flags summary.

**Ship criterion**: every turn in every journey performs same or better vs the user's documented impressions. User manually reviews the report before merging.

---

## 19. Execution order (time-boxed)

| Block | Task | Time |
|---|---|---|
| **A** | Knowledge extraction: research docs + impressions → `tenants/merital/knowledge/*.yaml` | 45 min |
| **B** | Install deps (ai, cohere-ai, langfuse), set up `.env.local` entries | 10 min |
| **C** | Core types + folder scaffolding (`core/types.ts`, empty stub files) | 20 min |
| **D** | Cohere client + embed + rerank helpers | 20 min |
| **E** | Ingest script changes: one_line_he, Cohere embed, niqqud normalization | 40 min |
| **F** | Run ingest against Cohere (~$0.50 total cost) | 10 min |
| **G** | Schema + search function SQL: add column, RRF, pg_hspell (or fallback) | 30 min |
| **H** | Hebrew normalization helper (`lib/rag/hebrew-normalize.ts`) | 10 min |
| **I** | 4 tool implementations | 60 min |
| **J** | `tenants/merital/config.ts`, `facts.ts`, `persona.ts` | 30 min |
| **K** | `prompt-template.ts` — XML-tagged assembler from config + knowledge | 40 min |
| **L** | `agent-loop.ts` — Vercel AI SDK wrapper + Langfuse integration | 30 min |
| **M** | `link-tokens.ts` — parser + renderer | 20 min |
| **N** | `productQA.ts` thin wrapper refactor | 20 min |
| **O** | Conversation state: add `queries_tried_this_turn` | 15 min |
| **P** | Delete legacy files (decide.ts, understand-query.ts, old post-processing) | 10 min |
| **Q** | Regression test script | 30 min |
| **R** | Run regression + iterate on failures | 60 min |
| **S** | `docs/architecture.md` — tenant pattern + multi-tenant migration notes | 20 min |

**Total**: ~6.5 hours. Blocks A-H are pre-agent-loop work that doesn't require Anthropic/Cohere to be ready — blocks D, F, G need Cohere key, block L needs Langfuse key.

---

## 20. Risks + mitigations

| Risk | Mitigation |
|---|---|
| pg_hspell unavailable on Supabase Postgres | Verify first; fall back to `unaccent` + trigram. Either works for our scale. |
| Cohere embed-v4 dimension differs from text-embedding-3-small (1536) | Check docs; if different, recreate `merital_product_embeddings` column with correct dimension. One SQL statement. |
| Vercel AI SDK v6 API has subtle breaking changes from docs I read | Read `node_modules/ai/README.md` before writing agent-loop.ts. |
| Langfuse free tier rate limits | Unlikely at refactor scale (~500 traces); fallback: disable `experimental_telemetry` flag. |
| gpt-5-mini stricter schema validation throws on Zod outputs | Set `strict: true` on all tools from day one, fix validation errors as they surface. |
| Agent over-searches (tool spirals) | `queries_tried_this_turn` + `near_duplicate_of_prior` detection + effort budget in prompt + `stopWhen: stepCountIs(6)`. |
| Agent under-searches (hallucinates) | Hard rule in `<hard_rules>`: "must call search_products before any product answer". Search tool description reinforces. |
| Agent tone drifts to template/formal | Forbidden openers list at END of prompt (recency bias). Few-shot examples of target voice. If still bad, second-pass rewrite. |
| Regression test reveals the new agent is WORSE than legacy pipeline | `MERITAL_USE_AGENT=false` env flag flips to legacy. Investigate, iterate, re-test. Legacy stays alive until user blesses the agent. |
| Hebrew few-shots are off-tone | User reviews `tone-examples.yaml` before refactor runs. They are the final authority on Hebrew voice. |

---

## 21. Success criteria

**Must pass before merging `agentic-refactor` → `main`**:
1. All 3 regression journeys complete without crashes
2. No hallucinated SKUs in outputs (validated against catalog)
3. No tool-call spirals (all turns finish in ≤5 steps on average)
4. Hebrew tone passes user's manual read-through (the subjective criterion)
5. Each journey performs **same or better** vs the documented user impressions
6. Link tokens render correctly (no dangling `[[PRODUCT:...]]` in output)
7. Langfuse traces are readable and show step-by-step logic
8. Cost per turn stays under $0.01 for gpt-5-mini (sanity check)

**Nice-to-have**:
- User spontaneously says "this feels much better" or equivalent
- Demo-worthy screen recording of a 5-turn journey produced in one take

**Explicit non-goals** (don't chase these in this refactor):
- 100% accuracy — we're building for impressive demo, not perfect
- Streaming responses (can add later)
- Production WhatsApp delivery (separate phase, GreenAPI)
- Multi-language beyond Hebrew (not needed for merital)
- Perfect retrieval for all edge cases (reranker + escalate covers gaps)

---

## 22. Rollback plan

If the agentic refactor goes badly:
1. Set `MERITAL_USE_AGENT=false` in `.env.local` → productQA.ts routes to legacy pipeline
2. Both codepaths stay in the tree for one week
3. Diagnose in Langfuse, fix, redeploy
4. Worst case: `git checkout main` — the working pipeline is preserved in the initial commit

The legacy pipeline is NOT deleted until the user explicitly blesses the agent in manual testing.

---

## 23. Deferred to post-refactor

These are mentioned but NOT part of this refactor scope:
- Streaming responses to the UI
- Mystery-shopping Tami4 (`055-7006944`) for tone reference — do during QA phase
- Claude Haiku 4.5 side-by-side test (do once OpenAI version ships and you top up Anthropic)
- Langfuse self-hosting (hosted free tier is fine for now)
- Multi-tenant DB migration (documented in `docs/architecture.md`, not executed)
- GreenAPI integration (Phase 7+)
- Owner dashboard (Phase 9+)

---

## Appendix: environment variables after refactor

```bash
# webapp/.env.local

# Existing
OPENAI_API_KEY=sk-...
NEXT_PUBLIC_SUPABASE_URL=https://wipjgechqsuazizehqbt.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
ALGOLIA_APP_ID=NRJKPPS145
ALGOLIA_SEARCH_KEY=...

# New
COHERE_API_KEY=...                           # signup needed
LANGFUSE_PUBLIC_KEY=pk-lf-...                # signup needed
LANGFUSE_SECRET_KEY=sk-lf-...                # signup needed
LANGFUSE_HOST=https://cloud.langfuse.com

# Optional (for Claude swap)
ANTHROPIC_API_KEY=sk-ant-...                 # add when topping up

# Flags
MODEL_ID=openai/gpt-5-mini                   # or anthropic/claude-haiku-4-5
MERITAL_USE_AGENT=true                       # false → legacy pipeline
```

---

## End of plan

When ready to execute:
1. Confirm plan is acceptable
2. I start with Block A (knowledge extraction) since it needs no external keys
3. Work through blocks in order, skipping D/F/G/L if their required keys aren't yet set up (can do those later in a second pass)
4. Run regression test at end
5. User reviews output, approves or iterates
