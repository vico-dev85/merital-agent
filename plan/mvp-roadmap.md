# MVP Roadmap

This is a phased build plan **assuming the open questions get good answers**. Adjust based on actual answers from the customer.

## Phase 0 — Scoping (CURRENT)

**Status**: pending. No code written.

**Tasks**:
- [ ] Customer answers `docs/open-questions.md`
- [ ] Catalog access method confirmed (CSV / Algolia / scrape)
- [ ] GreenAPI account + credentials confirmed
- [ ] Cousin verbally agrees to GreenAPI risks
- [ ] Rough timeline and budget calibrated (no formal price yet)
- [ ] Scope locked: products + Q&A + links + handoff. NO orders, NO returns, NO checkout in v1.

**Time**: depends on customer responsiveness. Could be 1 day, could be a week.

**Output**: a clear "yes, build it" or "no, don't" decision.

---

## Phase 1 — Project skeleton

Create the Next.js project, set up Supabase, lift reusable code from ChatFlow.

**Tasks**:
- [ ] `npx create-next-app@latest webapp` (TypeScript strict, App Router)
- [ ] **Read `node_modules/next/dist/docs/`** before writing any framework-specific code (Next.js 16+ has breaking changes)
- [ ] Set up Supabase project (could be the existing shared one, or new — decide)
- [ ] Enable `pgvector` extension on Supabase
- [ ] Copy reusable lib files from `../chatflow-project/webapp/lib/`:
  - `supabase/client.ts`, `server.ts`
  - `ai/engine.ts`
  - `business/router.ts` (will be reshaped for product Q&A patterns)
- [ ] Create `.env.local` with OpenAI key, Supabase keys, GreenAPI credentials
- [ ] Initialize git repo

**Time**: 0.5 day

**Output**: empty Next.js app that compiles, connects to Supabase, can call OpenAI.

---

## Phase 2 — Catalog ingestion

Pull all products from the cousin's catalog into Supabase. Method depends on Phase 0 answers.

### If CSV export is available

**Tasks**:
- [ ] Define `products` table schema in Supabase: id, sku, title, description, price, url, image, category, raw_data (jsonb)
- [ ] Define `product_embeddings` table: product_id, embedding (vector), content_hash
- [ ] Write a one-shot import script: parse CSV → upsert into Supabase
- [ ] Verify all products imported correctly (count, spot checks)

### If Algolia is the source

**Tasks**:
- [ ] Get cousin's Algolia App ID and search-only API key
- [ ] Write Algolia client wrapper
- [ ] Write a sync script: fetch all products from Algolia → upsert into Supabase
- [ ] Schedule the sync as a cron job (every X hours) — for ongoing freshness

### If we have to scrape the sitemap

**Tasks**:
- [ ] Fetch `https://www.merital.co.il/crowlers/sitemap`
- [ ] Filter for `/p/` URLs (product pages only)
- [ ] For each URL: fetch HTML, extract title/price/description/SKU/image (using regex or cheerio)
- [ ] Throttle to 1 request per second to avoid hammering the site
- [ ] Store in Supabase `products` table
- [ ] Schedule the scrape as a periodic job

**Time**: 0.5 day (CSV) → 1 day (Algolia) → 2 days (scrape)

**Output**: all products in Supabase with structured fields.

---

## Phase 3 — Embeddings

Generate vector embeddings for each product so we can do semantic search.

**Tasks**:
- [ ] For each product, build the "embeddable text": `title + description + category + key brand names`
- [ ] Call OpenAI `text-embedding-3-small` for each (batch in groups of 100)
- [ ] Store embeddings in `product_embeddings` table
- [ ] Add a `content_hash` column so we only re-embed when content actually changes
- [ ] Cost check: ~$0.50 one-time for 200 products, pennies for re-indexing

**Time**: 0.5 day

**Output**: a vector index of all products that we can semantic-search.

---

## Phase 4 — Retrieval logic

Build the function that takes a customer's question and returns the most relevant products.

**Tasks**:
- [ ] Function: `searchProducts(query: string) → Product[]`
  - Embed the query with the same model
  - Vector search top 5-10 in Supabase via pgvector cosine similarity
  - Optionally filter by category/keyword if the query has obvious filters
  - Return product objects (with title, link, price, short description)
- [ ] Tune the top-k value based on real test queries
- [ ] Add a fallback: if no good match (low similarity scores), return empty + let the LLM say "I don't see that, let me check with the team"

**Time**: 0.5 day

**Output**: a working semantic search over the catalog.

---

## Phase 5 — Bot orchestration

Wire the retrieval into a chat pipeline that takes customer messages and returns answers.

**Tasks**:
- [ ] Create `/api/bot` route (lifted shape from ChatFlow's bot route)
- [ ] Pipeline:
  1. Receive message + conversation history
  2. Try smart router (greetings, store hours, contact info — no LLM needed)
  3. If no router match: call `searchProducts(message)` → top 5 products
  4. Build prompt: "You are a helpful Hebrew shopping assistant for Merital, a water filtration store. The customer asked: '{message}'. Here are relevant products from our catalog: {products}. Answer their question. If a product fits, mention its name and link. If you don't know, say so honestly and suggest contacting the team."
  5. Call OpenAI gpt-4o-mini with the prompt + last 6 messages
  6. Return the bot's text response + the matched product links
- [ ] Test with real Hebrew water-filtration questions

**Time**: 1 day

**Output**: a bot API that answers product questions in Hebrew with relevant links.

---

## Phase 6 — Hebrew prompt tuning

The single most important phase for quality. Real Hebrew testing.

**Tasks**:
- [ ] Get the cousin's "5 most common questions" list (from open questions Q2)
- [ ] Run each through the bot
- [ ] Identify failures: hallucinations, missed products, wrong tone, missed compatibility info
- [ ] Iterate on the system prompt
- [ ] Test edge cases:
  - "מה ההבדל בין X ל-Y?" (compare two products)
  - "יש בלי ניקל?" (technical filter question)
  - "כמה זה?" (price-only question)
  - "תביא לי לינק" (just want a link, no chat)
  - "הזמנה שלי איפה?" (order status — should escalate)
- [ ] Save the final prompt with comments explaining each rule

**Time**: 1 day

**Output**: a bot that handles real customer questions reliably.

---

## Phase 7 — GreenAPI integration

Connect the bot to actual WhatsApp via GreenAPI. This phase assumes credentials are ready.

**Tasks**:
- [ ] Create `/api/webhook/greenapi` route
- [ ] Parse GreenAPI's incoming webhook payload (verify with their docs at build time — payload shape may have changed)
- [ ] Validate it's a real customer message (not the cousin himself, not a status notification)
- [ ] Pass the message to the bot pipeline → get response text + product links
- [ ] Format the response for WhatsApp (Hebrew, links inline, no markdown)
- [ ] POST to GreenAPI's `sendMessage` endpoint to send the response back
- [ ] Handle errors gracefully (log, don't crash)
- [ ] Add API ID + token to `.env.local`

**Time**: 0.5 day

**Output**: end-to-end flow — customer messages cousin's WhatsApp, bot responds via GreenAPI.

---

## Phase 8 — Race condition handling (critical)

Make sure the bot doesn't double-message when the cousin replies manually.

**Tasks**:
- [ ] When a webhook arrives, queue the bot response with a delay (default 25 seconds)
- [ ] Before sending, query GreenAPI for any outgoing messages from the cousin to that same chat in the last N seconds
- [ ] If found → suppress the bot response, log it
- [ ] If not found → send the bot response
- [ ] Make N tunable via env var

**Time**: 0.5 day

**Output**: the bot stays silent when the cousin replies first.

---

## Phase 9 — Deployment

Deploy somewhere the cousin's webhook can reach.

**Tasks**:
- [ ] Decide hosting: shared with ChatFlow's VPS or a new instance
- [ ] If shared: mount this as a separate Next.js standalone bundle on the same VPS
- [ ] If separate: provision a new VPS or use Vercel/Railway
- [ ] Configure GreenAPI webhook URL to point at our deployed endpoint
- [ ] Test end-to-end from a real WhatsApp number
- [ ] Set up monitoring: log webhook hits, log bot errors, alert on session disconnect

**Time**: 0.5-1 day

**Output**: live, customer-facing bot.

---

## Phase 10 — Real-world testing with the cousin

Before declaring "shipped," validate with the customer.

**Tasks**:
- [ ] Cousin tests it himself with hard questions
- [ ] Cousin invites 1-2 trusted customers to test
- [ ] Collect failure cases — bot's wrong answers, missed intents, weird tone
- [ ] Iterate on prompts and retrieval based on real failures
- [ ] Document remaining limitations honestly

**Time**: 1-3 days (calendar time, much of it waiting for feedback)

**Output**: a bot the cousin trusts enough to leave on for real customers.

---

## Phase 11 — Owner-side niceties (LATER, not v1)

Things that are nice but NOT blocking the cousin from being a paying customer:

- Owner dashboard: see what customers asked, what the bot answered, success rate
- Unanswered-questions queue (so the cousin can review and improve product descriptions or escalate)
- "Out of stock" awareness (live data from CashCow if API is available)
- Multi-language support (Russian, English)
- Order status integration (CashCow API if available)
- Returns workflow

These are Phase 11+ — DO NOT BUILD in v1. Get the cousin paying with the basic bot first.

---

## Total estimate (rough)

| Path | Time |
|---|---|
| **Best case** (CSV catalog + good descriptions + GreenAPI ready) | **4-5 days focused** |
| **Median case** (Algolia source + decent descriptions) | **5-7 days focused** |
| **Worst case** (scraping + thin descriptions + new GreenAPI setup) | **8-12 days focused** |

Add 1-3 days of calendar time for cousin's testing and feedback iteration.

**Don't promise the cousin a date until Phase 0 is complete.**

## What's NOT in scope for v1

- Multi-tenant architecture (single customer)
- Owner dashboard (Phase 11+)
- Order/checkout integration
- Returns workflow
- Customer memory across conversations
- Reminders / proactive messaging
- Multi-language (Hebrew only)
- Generalizing this to "ChatFlow for e-commerce"

These are all interesting. None of them help the cousin start paying. Resist the urge.
