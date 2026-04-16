# Architecture — Merital Agent

**Last updated**: 2026-04-11 (post agentic refactor)

This doc explains how the code is organized and how to extend it — especially how to add a second store (tenant) later without rewriting the engine.

## Principle

**Single-tenant deployment, multi-tenant architecture.** One store runs today. Everything store-specific lives in a named tenant folder with a known shape. Adding a second store = create a new tenant folder + register it + run one DB migration. Not a refactor.

## File layout

```
webapp/lib/
  agents/
    core/                            ← generic, tenant-agnostic (do NOT put store-specific code here)
      types.ts                       (StoreConfig, Tool<T>, AgentTrace, KnowledgeBase, BrandInfo, ...)
      agent-loop.ts                  (Vercel AI SDK wrapper — generateText + stopWhen + telemetry)
      link-tokens.ts                 ([[PRODUCT:sku]] → SKU list + cleaned text)
      prompt-template.ts             (XML-tagged system prompt assembler from config + knowledge)
      tenant-registry.ts             (getTenantConfig(tenantId) — the single dispatch point)
      tools/
        search-products.ts           (wraps pgvector → Cohere Rerank; uses vocabulary.yaml for aliases)
        get-product-details.ts       (single-SKU deep fetch)
        get-shop-facts.ts            (topic → Hebrew fact text from config.shopFacts)
        escalate-to-human.ts         (terminal tool; ends turn)
        index.ts                     (buildTools(config, state) wires all four)
    tenants/
      merital/                       ← ALL Merital-specific content
        config.ts                    (StoreConfig instance — merges persona + facts + knowledge)
        facts.ts                     (loadMeritalShopFacts() — warranty/shipping/hours/troubleshooting topics)
        persona.ts                   (voice rules, forbidden openers, preferred openers, few-shots)
        knowledge-loader.ts          (parses YAML/MD files from knowledge/ into KnowledgeBase)
        knowledge/
          vocabulary.yaml            (Hebrew customer phrase → canonical catalog term + category)
          brands.yaml                (brand entries with owner_perspective derived from research)
          domain.md                  (free-form markdown — RO basics, softening vs scale, ...)
          troubleshooting.md         (4-step decision trees per symptom)
          tone-examples.yaml         (12 good + 10 bad few-shot examples from my-impressions-tests.txt)
  capabilities/
    product-qa.ts                    (~180-line wrapper: loads tenant config, runs agent, applies 3 guardrails)
    smalltalk.ts                     (unchanged — rule-based greetings)
    escalation-rules.ts              (unchanged — rule-based keyword escalation)
  conversation/
    state.ts                         (load/save conversation turns to Supabase merital_* tables)
  cohere/
    client.ts                        (lazy CohereClientV2 singleton)
    embed.ts                         (batched embed-v4 wrapper, input_type aware, normalizes Hebrew first)
    rerank.ts                        (rerank-v3.5 wrapper)
  rag/
    hebrew-normalize.ts              (NFKD + niqqud + bidi marks + quote homogenization)
    types.ts                         (RetrievedProduct, ConversationTurn — still used by capabilities/types.ts)
  router.ts                          (top-level router — unchanged)
  supabase/, openai/, algolia/       (unchanged)

webapp/
  instrumentation.ts                 (Next.js 16 entrypoint — delegates to instrumentation.node.ts)
  instrumentation.node.ts            (boots NodeSDK + LangfuseSpanProcessor for agent traces)

supabase/
  schema.sql                         (merital_* tables — one_line_he column added, embedding stays 1536 dim)
  search_function.sql                (simplified: pure pgvector cosine → top-K for rerank)
```

## The `StoreConfig` contract

Every tenant is an instance of `StoreConfig` from `core/types.ts`:

```typescript
type StoreConfig = {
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
```

`persona`, `shopFacts`, `knowledgeBase`, `escalationRules` are all **data structures**, not classes or functions. The agent loop reads them through `buildSystemPrompt(config, context)` and `buildTools(config, state)`. There is no tenant-aware logic in the agent loop itself — it just receives a config.

## The agent loop

`core/agent-loop.ts` exports `runAgent({ message, history, activeProductSku, linkedProductSkus, config, systemPrompt })`. Internal flow:

1. Build tool execution state (in-memory `priorQueryEmbeddings` map + `queriesTriedThisTurn` array — NOT round-tripped through DB)
2. Build tools from config + state
3. Resolve model from `MODEL_ID` env var (default `openai/gpt-4o-mini`) — swap to Claude by changing one env var
4. Call `generateText({ model, system, messages, tools, stopWhen: stepCountIs(6), experimental_telemetry })`
5. Extract escalation info + trace flags + return

Telemetry flows automatically: when `experimental_telemetry.isEnabled = true`, Vercel AI SDK emits OpenTelemetry spans; `instrumentation.node.ts` has already booted `LangfuseSpanProcessor`, so spans arrive in Langfuse UI without any manual `trace()` calls.

## How to add a second store (Store B)

When Store B is real — NOT before — follow these steps:

### Step 1: Create the tenant folder

```
webapp/lib/agents/tenants/storeB/
  config.ts
  facts.ts
  persona.ts
  knowledge-loader.ts
  knowledge/
    vocabulary.yaml      (Store B's customer phrases → Store B's canonical terms)
    brands.yaml          (Store B's brand landscape)
    domain.md            (Store B's domain knowledge)
    troubleshooting.md   (Store B's troubleshooting trees)
    tone-examples.yaml   (Store B's voice — Hebrew? English? Based on testing)
```

Copy Merital's files as templates, replace content. **Do NOT modify `core/`.**

### Step 2: Register in `tenant-registry.ts`

```typescript
import { getStoreBConfig } from '../tenants/storeB/config';

const REGISTRY: Record<string, () => StoreConfig> = {
  merital: getMeritalConfig,
  storeB: getStoreBConfig,   // ← add this line
};
```

### Step 3: Database migration — unified tables

When adding the second store, migrate the schema from single-tenant (`merital_` prefix) to multi-tenant (`rag_` prefix with `tenant_id` column). This is documented as a known-cost operation, NOT a discovery project:

```sql
-- Rename tables
ALTER TABLE merital_products               RENAME TO rag_products;
ALTER TABLE merital_product_embeddings     RENAME TO rag_product_embeddings;
ALTER TABLE merital_conversations          RENAME TO rag_conversations;
ALTER TABLE merital_messages               RENAME TO rag_messages;
ALTER TABLE merital_escalations            RENAME TO rag_escalations;

-- Add tenant_id with default 'merital' for existing rows
ALTER TABLE rag_products            ADD COLUMN tenant_id text NOT NULL DEFAULT 'merital';
ALTER TABLE rag_conversations       ADD COLUMN tenant_id text NOT NULL DEFAULT 'merital';
ALTER TABLE rag_messages            ADD COLUMN tenant_id text NOT NULL DEFAULT 'merital';
ALTER TABLE rag_escalations         ADD COLUMN tenant_id text NOT NULL DEFAULT 'merital';

-- Indexes on tenant_id for all filtering
CREATE INDEX rag_products_tenant_idx            ON rag_products (tenant_id);
CREATE INDEX rag_conversations_tenant_chat_idx  ON rag_conversations (tenant_id, chat_id);

-- Update the search RPC to take tenant_id_filter param
CREATE OR REPLACE FUNCTION rag_search_products(
  query_embedding float8[],
  top_k int DEFAULT 25,
  product_type_filter text DEFAULT NULL,
  tenant_id_filter text DEFAULT NULL
) RETURNS TABLE (...) LANGUAGE sql STABLE AS $$
  -- Same as before but WHERE ... AND (tenant_id_filter IS NULL OR p.tenant_id = tenant_id_filter)
$$;
```

Then update:
- `TABLES` in `lib/supabase/schema.ts` — rename namespace
- `search-products.ts` tool — pass `tenant_id_filter: config.id`
- `get-product-details.ts` tool — filter by `tenant_id = config.id`
- `state.ts` loadConversation/saveConversationTurn — filter by tenant_id
- Router — derive `tenantId` from whatever dispatches (phone number → tenant mapping, subdomain, etc.)

**Estimated cost**: 2-3 hours focused work. Not a rewrite.

### Step 4: Catalog ingest for Store B

Store B will likely have a different catalog source (Shopify API, WooCommerce REST, CSV export, scrape). Create `lib/ingest/storeB/` with its own `fetchCatalog`, transform, and run script. The embedding + one_line_he + upsert logic is reusable.

### Step 5: Regression test per tenant

Add a tenant parameter to `scripts/regression-test.ts` and run the 4 journeys against Store B's agent instance. Ship criterion per-tenant.

### What does NOT change when adding Store B

- `core/agent-loop.ts` — untouched
- `core/prompt-template.ts` — untouched (reads from config)
- `core/tools/*` — untouched (all four accept config + state)
- `instrumentation.node.ts` — untouched (Langfuse sees both tenants in one dashboard, filtered by `functionId`)
- Vercel AI SDK or Cohere or OpenAI wiring — untouched

## Continuous Improvement Loop — Phase 7+

**Not built today. Documented so we don't lose the design.**

Once the bot is live with real customer conversations, the infrastructure below automates failure pattern detection. Until then, manual review via `my-impressions-tests.txt` + Langfuse UI is the ground truth for quality.

### Trigger

Nightly cron (2:00 AM Israel time) — `scripts/nightly-analysis.ts`.

### Pipeline

1. Query `merital_messages` + `merital_escalations` for conversations from the last 24 hours where:
   - `escalate_to_human` tool was called, OR
   - turn count exceeded 8 (frustration proxy), OR
   - Langfuse flag `duplicate_query = true` fired at least twice

2. For each flagged conversation, assemble the full transcript + tool trace.

3. LLM-as-judge: call a capable model (Claude Sonnet or GPT-4.1) with a prompt like:

   > "You are an AI UX Analyst. Read this conversation transcript between a customer and a Hebrew-language water filtration shop agent. The agent failed to close the sale or had to escalate. Determine the root cause: (a) lacked technical knowledge, (b) too robotic/repetitive, (c) misunderstood symptom→category, (d) ignored tool results, (e) tone drift. Output structured JSON with ONE specific, actionable addition to either vocabulary.yaml, brands.yaml, troubleshooting.md, or persona.ts that would prevent this specific failure from repeating."

4. Aggregate findings into daily summary:
   ```
   Daily Insights 2026-04-12:
   - 4 customers escalated re: "RO pressure drops" → troubleshooting.md missing pressure-drop guide
   - 3 customers triggered clarify loops on "Tami4 filters" → vocabulary.yaml needs Tami4 model disambiguation
   - 1 tone regression: agent said "אני מתנצל על אי הנוחות" — forbidden opener leaking through, review persona.ts
   ```

5. Deliver summary via email or WhatsApp to the owner.

### What this is NOT

- **Not auto-committing YAML changes.** The judge SUGGESTS, the owner REVIEWS, the owner APPROVES, a human edits and commits. Auto-committing LLM suggestions to Hebrew tone files is a quality risk — the 80% accuracy of the judge becomes 20% silent regressions over a month.
- **Not a replacement for manual review of impressions** in early iterations. Build this only AFTER 100+ real conversations exist (otherwise there's no pattern to detect).
- **Not a substitute for human Hebrew sense.** The judge catches patterns the owner might miss at scale; the owner catches taste nuances the judge can never replicate.

### Dependencies for building this

- Real traffic volume — 20+ conversations/day minimum
- Langfuse trace history with the 5 flags enabled (`duplicate_query`, `no_results`, `stopped_at_max_steps`, `answered_without_search`, `escalated`) — **already wired in this refactor's `agent-loop.ts` via `experimental_telemetry.metadata`**
- A capable judge model (Claude Sonnet 4.6 or GPT-5.1) + budget (~$0.05 per analyzed conversation)

### What's already prepared for this loop

The current refactor already logs what the analyzer will need:
- `merital_messages.metadata` captures full capability result including trace
- `merital_escalations` rows have `reason` + `conversation_id` for quick pull
- Langfuse traces have `functionId=merital-agent`, `metadata.tenantId`, `metadata.activeProductSku`, etc.
- Agent trace flags are available per turn

No DB migration is required to build the analyzer — all the data is already captured.

## Observability today (Phase 6)

Langfuse UI at https://cloud.langfuse.com shows:
- Every `generateText` call with full prompt + response
- Every tool call with args + result + latency
- Token counts + cost per turn
- Filter by `functionId=merital-agent` or `metadata.tenantId=merital`

Debug trace is also captured in `merital_messages.metadata.extra.agent_trace` for Supabase-side queries.

## Fallback strategy

If the agentic architecture regresses on a production customer — which is unlikely once `my-impressions-tests.txt` regression passes — you can:

1. **Model swap**: `MODEL_ID=anthropic/claude-haiku-4-5` in `.env.local`, restart. Same code, different provider. Often resolves tone regressions.
2. **Prompt edit**: the system prompt lives in `prompt-template.ts` + YAML/MD knowledge files. Edit, restart, done.
3. **Pipeline fallback**: the old pipeline (decide.ts, understand-query.ts) was deleted in this refactor. If you need it back, checkout `git` history — the initial commit on `main` branch has the working Phase 6 pipeline before agentic changes.

## Non-goals

- **Not a general agent framework.** We build Merital, then Store B tells us what actually differs. Premature abstraction is worse than no abstraction.
- **Not multi-tenant routing today.** One tenant exists. `router.ts` hardcodes `tenantId='merital'` until a real second tenant arrives.
- **Not auto-healing.** See Continuous Improvement Loop above — human-in-the-loop always.
- **Not an evaluation platform.** Regression testing = 4 journeys from `my-impressions-tests.txt`. When real traffic gives us more failures, extend the journey list.
