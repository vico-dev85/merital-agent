# Merital Bot — Technical Brief for Outside Advisor
**Purpose:** Answer the focused questions from `merital-bot-focused-questions.md` so you can prescribe the right fixes with full system context.  
**Date:** 2026-04-15

---

## A. The Pipeline

### Q1 — What happens when a message arrives? Exact steps in order.

This is **not** a single LLM call. It's a multi-step pipeline with 4–6 hops depending on the message type. Here's the exact flow:

```
Message arrives
│
├─ 1. Kill switch (0 tokens) — if human took over chat, bot stays silent
│
├─ 2. Rule-based escalation (0 tokens) — regex catches "I want to return / refund / speak to a human"
│
├─ 3. Rule-based smalltalk (0 tokens) — greetings, thanks
│
└─ 4. productQA() — the main pipeline
       │
       ├─ 4a. Intent classifier
       │       • Fast path: regex rules (0 tokens, ~2ms) — catches Tami4, ROP DOMO, policy keywords, etc.
       │       • Slow path: LLM call (~300 tokens, ~700ms) — for ambiguous messages
       │       • Returns one of: greeting / escalation / policy / product_new / product_followup /
       │                         guide / browse / null (unclassified)
       │
       └─ 4b. Specialized handler for the classified intent
               (see handler table below)
```

**Handler table — what runs for each intent:**

| Intent | Handler | LLM? | How it works |
|---|---|---|---|
| `greeting` | inline | none | Returns "היי! במה אפשר לעזור?" hardcoded |
| `escalation` | EscalationHandler | none | Deterministic template + escalate tool call |
| `policy` | PolicyHandler | ~800 tokens | System prompt + get_shop_facts tool → LLM generates response |
| `product_new` | ProductNewHandler | ~500 tokens | Slot extractor LLM → decision map lookup → DB fetch → template render (no LLM for the reply) |
| `browse` | BrowseHandler | none | Regex match against browse-map.ts (37 verified category URLs) |
| `guide` | GuideHandler | none | Pattern match against guide-map.ts (37 verified guide URLs) |
| `product_followup` (matched) | ProductFollowupHandler | none | Pattern match → DB lookup for price/link/stock |
| `product_followup` (missed) | ContinuationHandler | ~600 tokens | Small LLM: decides answer / route_policy / route_product_new |
| `null` / fallthrough | ClarificationHandler | ~500 tokens | Micro-LLM: reclassify OR emit a single Hebrew clarifying question |

**Typical turn cost breakdown:**
- Simple product question (rule-match): ~500 tokens total (slot extractor only)
- Policy question: ~800 tokens (policy handler with tool call)
- In-lane follow-up: 0–600 tokens depending on whether continuation handler fires
- Ambiguous first message: ~1,300 tokens (intent LLM + slot extractor + possibly continuation)

### Q2 — Is there a separate extraction/classification step before the main LLM call?

**Yes — two separate extraction steps before any response is generated.**

**Step 1 — Intent classifier** (`lib/agents/core/intent-classifier.ts`):
- Runs first. Tries regex rules (fast path, 0 tokens). If no rule matches, falls back to an LLM call.
- Extracts one label: `greeting | escalation | policy | product_new | product_followup | guide | browse | null`
- The LLM fallback prompt is ~300 tokens. Model: same as everything else (gpt-4o-mini by default).

**Step 2 — Slot extractor** (`lib/agents/core/decision/slot-extractor.ts`) — only for `product_new`:
- Runs a second LLM call to extract structured slots from the customer message + recent history.
- Extracts: `use_case`, `install_constraint`, `budget_tier`, `family_hint`, `tami4_slot`, `tami4_family`, `confidence`
- After the LLM, `applyHardOverrides()` runs a regex post-pass to correct dangerous misclassifications (e.g., "I already replaced the filter" → force uv_lamp slot).
- Output feeds directly into the decision map (no LLM for the recommendation itself).

### Q3 — What does the conversation state in Supabase actually look like?

There are **two layers**: the message transcript (rolling window) + a structured JSON context object.

**Table:** `merital_conversations`

**Schema:**
```sql
chat_id           text PRIMARY KEY   -- WhatsApp phone number or demo session ID
channel           text               -- 'whatsapp' | 'demo'
customer_phone    text
customer_name     text
history           jsonb              -- array of ConversationTurn (see below)
active_context    jsonb              -- structured state object (see below)
escalated_at      timestamptz
bot_silent_until  timestamptz        -- kill switch: bot stays silent until this time
```

**`history` field — what it actually looks like:**
```json
[
  { "role": "user",      "content": "יש לי תמי 4 פרימו, צריך פילטר" },
  { "role": "assistant", "content": "מסנן FPB ומנורה ב-₪399. https://..." },
  { "role": "user",      "content": "כמה זה עולה?" },
  { "role": "assistant", "content": "₪399. https://..." }
]
```
- Rolling window: last 20 turns (10 exchanges), older turns discarded.
- Format: `{role: 'user'|'assistant', content: string}` — plain text only. No metadata per turn.

**`active_context` field — the structured state object:**
```json
{
  "active_product_sku": "Z3IY86D2SW",
  "linked_product_skus": ["Z3IY86D2SW", "AX78A1ZMSP"],
  "last_retrieval_count": 2,
  "active_family_id": "tami4_primo",
  "active_slot": "set_with_uv",
  "active_use_case": "tami4_replacement",
  "active_guide_id": "tami4_replace_filter",
  "last_bot_action": null
}
```

**What IS persisted in active_context:**
- Which product is currently being discussed (`active_product_sku`)
- Full list of products shown in this conversation (`linked_product_skus`)
- Which Tami4 model/slot was identified (`active_family_id`, `active_slot`)
- Which use_case was established (`active_use_case`)
- Which guide was last shown (`active_guide_id`)

**What is NOT in active_context:**
- Confirmed install_constraint (e.g., "confirmed renter" vs. "asked but unanswered")
- Customer's stated home type (private vs. apartment)
- Budget tier the customer confirmed
- Any "facts confirmed by customer" vs. "hypotheses from bot questions"

This last point is the root of the contamination bug — see Q11/Q12.

### Q4 — How does product knowledge get into the LLM context?

**Three separate mechanisms, not one:**

**Mechanism 1 — Decision map (primary path for product recommendations):**
The slot extractor outputs structured slots → a hardcoded lookup table (`decision-map.ts`) maps `(use_case, install_constraint, budget_tier)` → specific SKU. Then the SKU is fetched from Supabase for the actual title/price/URL. The LLM plays no role in picking the product.

```
Slot extractor output → decision-map.ts lookup → DB row → template render
(~500 tokens)           (0 tokens, pure code)   (0 tokens)  (0 tokens)
```

Example decision map entry:
```typescript
drinking_water_filtration: {
  renter_no_drill: {
    budget:      { primary: 'meri_top',    reason: '₪499 countertop, no drill' },
    mid:         { primary: 'meri_top',    alternative: '22VN9ARUUX', ... },
    premium:     { primary: '22VN9ARUUX',  reason: 'Morion RO ₪1800' },
    unspecified: { primary: 'meri_top',    alternative: '22VN9ARUUX', ... },
  },
  under_sink_ok: {
    budget:      { primary: 'G3ARWDIH46', reason: 'MicroFilter M9 ₪499' },
    ...
  }
}
```

**Mechanism 2 — get_shop_facts tool (for policy questions):**
A policy handler calls `get_shop_facts({topic: 'returns'})` etc. This pulls from a in-memory key-value store (`tenants/merital/facts.ts`) that contains ~22 topics: warranty, shipping, returns, payment_methods, store_locations, troubleshooting_taste, tami4_error_codes, etc. These are static strings, not vector-searched.

**Mechanism 3 — RAG / vector search (legacy path, rarely used now):**
The `search_products` tool does pgvector similarity search (text-embedding-3-small, 1536-dim, cosine similarity). This was the primary path before the agentic refactor. It's still available to the policy handler and (theoretically) the legacy agent, but in the current pipeline the product_new path always uses Mechanism 1 instead. The RAG path is only triggered if a handler explicitly calls the search_products tool.

---

## B. The System Prompt

### Q5 — The actual system prompt (full text)

**There is no single "the system prompt."** Each handler has its own system prompt. Here are all of them:

---

#### System prompt 1 — Legacy/fallback agent (`lib/agents/core/prompt-template.ts`)
**Used by:** the old monolithic agent path (rarely invoked post-refactor)  
**Size:** ~12,100 chars / ~3,500 tokens  
**Content:** Full personality prompt — persona, response playbook, hard rules (17 rules), tool usage instructions, symptom handling, search discipline, escalation rules, brand isolation, Hebrew quality, troubleshooting policy, product linking, voice/tone.

The full text is in `webapp/lib/agents/core/prompt-template.ts` — the `buildSystemPrompt()` function starting at line 84. Key sections:

```
<persona> — tone/voice, correction behavior, don't-ask rules
<response_playbook> — length limits, format by request type
<trust_and_certainty> — no fabrication rules
<hard_rules> — 17 numbered rules including:
  Rule 1: Never answer from memory — must call search_products
  Rule 3: Never show prices not from tools
  Rule 5: escalate_to_human = MUST call the tool, not just write text
  Rule 7: policy questions MUST call get_shop_facts first
  Rule 9: Hebrew only, no English/Russian words in sentences
  Rule 16: Never invent Primo vs. Family differences — say "I don't know"
<symptom_handling> — get_shop_facts first, then search by category
<search_discipline> — no duplicate queries, low-score handling
<escalation_rules> — trigger list + "not escalation" list
<browse_and_families> — when to call get_product_family
<brand_isolation> — Tami4 error codes are Tami4 only
<hebrew_quality> — specific Hebrew phrasing rules
<troubleshooting_policy> — one-symptom, one-step format
<product_linking> — how to format URLs
<voice> — max sentences, no numbered lists, no chatbot phrases
```

---

#### System prompt 2 — Slot extractor (`lib/agents/core/decision/slot-extractor.ts`)
**Used by:** product_new handler (every product recommendation turn)  
**Size:** ~2,500 chars / ~700 tokens  
**Content:** Extraction instructions for use_case, install_constraint, budget_tier, tami4_slot, tami4_family. Includes defaulting rules, brand-to-use_case mapping, confidence guidance, and history labeling rules.

**Critical excerpt:**
```
HISTORY LABELING:
- "Customer:" lines → extract constraints from these
- "Bot (context only):" lines → do NOT treat as customer confirmations.
  Only extract constraints from Customer lines.
```

---

#### System prompt 3 — Continuation handler (`lib/agents/core/handlers/continuation-handler.ts`)
**Used by:** in-lane follow-ups that don't match deterministic patterns  
**Size:** ~1,800 chars / ~500 tokens  
**Content:** Decision rules for `answer` vs `route_policy` vs `route_product_new`. Key rules: no unsolicited capability claims, no fabricating URLs, route to product_new when customer needs a second product for a different use case.

---

#### System prompt 4 — Policy handler (`lib/agents/core/handlers/policy-handler.ts`)
**Used by:** warranty, shipping, returns, payment, store location, troubleshooting questions  
**Content:** Topic-aware fact-lookup instructions. Calls get_shop_facts for any of the 22 supported topics, then generates a WhatsApp-format response. Strips markdown from output.

---

#### System prompt 5 — Clarification handler (`lib/agents/core/handlers/clarification-handler.ts`)
**Used by:** messages that all specialized handlers missed  
**Content:** Small LLM that either asks one Hebrew clarification question, re-classifies the intent, or flags for escalation.

---

### Q6 — One system prompt or multiple?

**Multiple — one per handler.** There is no single monolithic prompt. The architecture is:
- Fast deterministic handlers (guide, browse, escalation, product_followup pattern-match) → zero tokens, no prompts
- Small focused LLMs (slot extractor ~700t, continuation ~500t, clarification ~500t, policy ~800t) → each with a short, purpose-specific system prompt
- Legacy agent (rarely invoked) → the large 3,500-token prompt

This was an intentional design choice: small focused prompts are more predictable and cheaper than one large prompt doing everything.

### Q7 — How long is the system prompt in tokens?

| Handler | System prompt size | Total prompt (with history + message) |
|---|---|---|
| Slot extractor | ~700 tokens | ~900 tokens |
| Continuation | ~500 tokens | ~700 tokens |
| Policy | ~600 tokens | ~900 tokens (+ tool schema) |
| Clarification | ~400 tokens | ~600 tokens |
| Legacy agent | ~3,500 tokens | ~4,500 tokens (+ tool schemas) |

---

## C. The LLM

### Q8 — Which model?

**Default: `gpt-4o-mini` (OpenAI)**  
Configurable via `MODEL_ID` environment variable. The resolver supports both OpenAI and Anthropic:
```typescript
const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
// Format: 'openai/gpt-4o-mini' | 'anthropic/claude-haiku-4-5'
```

All handlers use the same model. The Vercel AI SDK's `generateObject` and `generateText` functions are used (not direct OpenAI/Anthropic calls).

### Q9 — What temperature?

**Not explicitly set.** All LLM calls use `generateObject()` from the Vercel AI SDK without passing a temperature parameter. This means the provider's default applies, which for OpenAI is `temperature=1` for chat completions. In practice `generateObject` with a JSON schema enforces structure so temperature has limited effect, but it's not been tuned.

### Q10 — Tool use / function calling?

**Yes — the policy handler and legacy agent use tool calling.** Six tools are defined:

| Tool | Purpose | Called by |
|---|---|---|
| `search_products` | pgvector semantic search over product catalog | Legacy agent, policy handler (rarely) |
| `get_product_details` | Fetch single product by SKU | Legacy agent |
| `get_shop_facts` | Get store facts by topic (22 topics) | Policy handler |
| `escalate_to_human` | Trigger human handoff with reason + summary | All handlers (as a side-effect call) |
| `get_product_family` | Get recommended products for a brand/family | Legacy agent |
| `get_installation_guide` | Get guide URL for a product | Legacy agent |

**For the product_new path specifically:** tools are NOT used. The slot extractor runs `generateObject` (structured output, no tools), the decision map lookup is pure code, and the DB fetch is a direct Supabase query. This path is effectively deterministic after the slot extraction step.

---

## D. The Extraction Bug

### Q11 — The "assistant-framing contamination" — which mechanism?

**Both mechanisms you described are happening simultaneously, and they compound.**

**Mechanism A (confirmed): The raw transcript is fed to the slot extractor, which can't cleanly separate "asked" from "confirmed."**

The slot extractor receives the last 6 turns labeled as `Customer:` and `Bot (context only):`. Despite the "context only" label, the LLM still semantically reads the bot's product titles. Example:

- Customer says at T1: "private house, scale problem"
- Bot recommends at T1: "**מערכת טיהור ללא חור בשיש** ₪499" (countertop, no-hole = renter product)
- Bot asks at T2: "Is this a rented apartment where you can't drill?"
- Customer at T3 asks a different question without confirming/denying
- Slot extractor at T4 reads the bot's previous recommendation title (which implies renter context) even though it's labeled "Bot (context only)" → still infers `renter_no_drill`

The label fix helped with explicit bot statements ("I'm assuming you're a renter") but not with implicit semantic signals in product names.

**Mechanism B (confirmed): The LLM treats the customer's next message as an answer to the bot's clarifying question — even when it isn't.**

When the bot asks "Is this a rented apartment?" and the customer says "Also the water doesn't taste good" (changing topic, not answering), the slot extractor sees the juxtaposition:
- `Bot: "Is this a rented apartment?"`
- `Customer: "Also the water doesn't taste good"`

Without an explicit denial, the LLM can infer: "the customer didn't deny renter status → renter_no_drill is possible." Especially when the default confidence is medium.

**Root cause**: There is no state for "bot asked X, customer didn't confirm or deny." The system treats "no denial" as permission to carry the hypothesis forward.

### Q12 — Has anyone tried explicitly separating confirmed facts from hypotheses in the state?

**No — this has not been tried.** The current `active_context` stores:
```json
{ "active_use_case": "drinking_water_filtration", "active_product_sku": "G3ARWDIH46" }
```

There is no `confirmed_constraints` field, no `hypothesized_constraints` field, no distinction between "customer said X" and "bot inferred X from an unanswered clarification."

The closest existing mechanism is `establishedUseCase` — a string passed to the slot extractor when a use_case was previously confirmed. This successfully prevents use_case drift. A parallel `establishedConstraint` mechanism for install_constraint would likely fix 60-70% of the contamination cases.

---

## E. Product Data

### Q13 — How many products/SKUs total?

- **Algolia index**: 530 products (the full catalog)
- **Active in Supabase**: ~200 products marked `is_active=true` (the synced subset with embeddings)
- **Decision map**: ~40 SKUs explicitly mapped across all use_case/constraint/budget combinations (these are the "hero" products Yaakov wants recommended)

### Q14 — What does a single product entry look like?

```json
{
  "sku": "LW066GTE9R",
  "title": "אוסמוזה חשמלית ROP DOMO 500",
  "short_description": "מערכת אוסמוזה הפוכה חשמלית תת-כיורית",
  "description_plain": "מערכת אוסמוזה הפוכה ROP DOMO 500 — מסנן 5 שלבים, תפוקה 500 ליטר/יום, ללא מיכל ...",
  "one_line_he": "אוסמוזה חשמלית תת-כיורית ב-500 ל/יום",
  "category": "אוסמוזה הפוכה",
  "more_categories": ["מסנני מים", "מערכות תת-כיוריות"],
  "tags": { "brand": ["ROP"], "model": ["DOMO 500"] },
  "retail_price": 1549,
  "sell_price": 1549,
  "stock": null,
  "product_type": "main_unit",
  "permalink_url": "אוסמוזה_חשמלית_ROP_DOMO_500",
  "image_urls": ["https://..."],
  "is_active": true
}
```

**Notes on data quality:**
- `stock` is frequently `null` — the bot is instructed never to claim "in stock" when null
- `description_plain` varies widely in quality — some products have detailed specs, others have just marketing copy
- `one_line_he` is a one-sentence AI-generated summary added during ingest — used in RAG search results to keep context lean
- Compatibility information (e.g., "works with Tami4 Primo and Family") is encoded partly in `tags`, partly in the title/description, and partly in the decision map's `tami4_family` override logic

### Q15 — Is there a product-to-problem mapping?

**Yes — this is the decision map, and it's the primary recommendation engine.** Located at `lib/agents/tenants/merital/decision-map.ts`.

Structure:
```
(use_case, install_constraint, budget_tier) → { primary: SKU, alternative?: SKU, reason: string }
```

Use cases covered: `drinking_water_filtration`, `hot_cold_water_bar`, `whole_house_scale`, `appliance_scale`, `ro_system`, `pitcher_portable`, `tami4_replacement`, `aquarium`, `coffee_machine`

For Tami4, there's a separate policy block:
```
(tami4_slot, budget_tier) → { primary: SKU, alternative?: SKU }
```
Where `tami4_slot` ∈ `filter_only | set_with_uv | annual_set | uv_lamp | bypass | faucet`

Additionally, there's a `BRAND_SKU_MAP` for direct brand-name → SKU lookups (when customer names a specific product like "ROP DOMO 500" or "Aquaphor Morion").

**What the LLM does NOT decide:** which product to recommend. That's pure code. The LLM only extracts the slots (use_case, constraint, budget) — the decision map does the rest.

---

## F. Quick Reference — The 3 Most Critical Things

Per your priority order, the three you cannot work around:

### 1. The pipeline in one sentence:
**Intent classifier** (regex or ~300-token LLM) → **specialized handler** (0–800 tokens, no handler generates a product recommendation via LLM — recommendations come from a hardcoded decision map keyed on extracted slots).

### 2. The system prompt — where to find each one:
| What | File | Lines |
|---|---|---|
| Main persona/rules | `lib/agents/core/prompt-template.ts` | 84–303 |
| Product slot extraction | `lib/agents/core/decision/slot-extractor.ts` | 64–144 |
| In-lane follow-up decisions | `lib/agents/core/handlers/continuation-handler.ts` | 55–112 |
| Policy / store facts | `lib/agents/core/handlers/policy-handler.ts` | (POLICY_SYSTEM_PROMPT const) |
| Fallback clarification | `lib/agents/core/handlers/clarification-handler.ts` | (CLARIFICATION_SYSTEM_PROMPT const) |

### 3. Conversation state schema — the key fields:
```typescript
// What's persisted per conversation in Supabase:
{
  history: Array<{ role: 'user' | 'assistant', content: string }>,  // last 20 turns, plain text
  active_context: {
    active_product_sku: string | null,       // last product shown
    linked_product_skus: string[],            // all products shown this conversation
    active_use_case: string | null,           // e.g. "tami4_replacement"
    active_family_id: string | null,          // e.g. "tami4_primo"
    active_slot: string | null,               // e.g. "set_with_uv"
    active_guide_id: string | null,           // e.g. "tami4_replace_filter"
    // MISSING: confirmed_install_constraint — this is the contamination bug root
  }
}
```

---

## Appendix: Known Bugs from the 20-Case Evaluation

These are the top 5 structural issues that outside advice could help design fixes for:

| # | Bug | Root cause | Current workaround | Status |
|---|---|---|---|---|
| 1 | Bot's clarification question about drilling contaminates future slot extraction — private house owners get renter product recommendations | No `confirmed_constraint` in state; bot's unanswered question leaks into slot extractor via product titles in history | "Bot (context only)" labeling (partial) | Active, high priority |
| 2 | "Is there one product for everything?" loops without direct answer | No combined-use_case policy; continuation routes to product_new which re-runs slot extraction and loses context | None | Active |
| 3 | "I'll think about it and come back" fires the order-link affirm pattern | Affirm regex (`אני לוקח`) matches "בסדר אני אחשוב ואחזור" | None | Active, easy fix |
| 4 | Tami4 taste-after-filter only detects "החלפתי פילטר" (verb) not "שינוי פילטר" (noun) | Hard override regex only covers verb form; also isTami4TasteAfterFilter gated on use_case=tami4_replacement | None | Active |
| 5 | Comparison follow-up ("which is better?") after policy explanation resets to use_case=unknown | No conversation state for "comparison in progress" | None | Active |
