# Open Questions for the Customer

These must be answered before architecture is finalized and before any code is written for this project.

## Status (updated 2026-04-11)

- ✅ **Q1 (Catalog access) — RESOLVED without the cousin.** Algolia credentials captured from merital.co.il's browser JS. 486 active products pulled successfully. See `docs/site-research.md` and the `reference_merital_algolia.md` memory entry.
- ✅ **Q3 (Catalog quality) — RESOLVED without the cousin.** Data is significantly better than the HTML-scrape research suggested. The Algolia index has a structured `Tags` field with compatibility data (brand, model, product type, standards) that the rendered product pages don't expose. This is the exact data we need for "which filter fits my X" questions.
- ⏳ **Q2 (Top 5 customer questions)** — still pending. Needed for Hebrew prompt tuning (Phase 6) and to calibrate escalation rules. Will be asked when we show him the demo.
- ⏳ **Q4 (GreenAPI account)** — partially resolved. Cousin already has an account; needs to create a new instance for merital and share instance ID + token + URL. Asked at Phase 9 handover.
- ⏳ **Q5 (Manual reply frequency)** — still pending. Shapes the `bot_silent_until` duration when cousin takes over a chat. Not blocking — default 12h window works as a starting point.

**Decision on approach**: build v1 demo-first using the Algolia catalog, without waiting for cousin. Show him a working demo, then ask remaining questions in the context of concrete output.

## Critical 5 (must answer before building)

### 1. Catalog access

> "Can you export your products as a CSV from the CashCow admin? Or share an admin login I can poke at? I need clean product data — title, description, price, stock, SKU, image."

**Why it matters**: This decides whether catalog ingestion takes half a day (CSV) or 2-3 days (scraping or piecing together from Algolia). It also affects data quality — admin exports are usually richer than scraped HTML.

**Possible answers and what they mean**:
- "Yes, here's the CSV" → Best case. Use CSV directly. Half a day to ingest.
- "I can export but it's missing X" → Use what we have, fill gaps from sitemap scrape.
- "I don't see an export option in CashCow admin" → Ask if he has Algolia keys. If yes, use Algolia. If no, scrape the sitemap.
- "I'll get back to you on that" → Hold the build. Don't start until this is answered.

### 2. Top customer questions (the most valuable answer he can give)

> "What are the 5 questions customers ask you most often on WhatsApp today? Real ones — copy-paste from your phone if you can."

**Why it matters**: Tells us EXACTLY what to optimize for. The bot's job is to answer THESE questions, not generic ones. Different question types need different bot capabilities:
- "Is this in stock?" → needs live stock data
- "Where's my order?" → needs order lookup (CashCow API or escalate)
- "Which filter for my system?" → needs technical compatibility data
- "How do I install this?" → needs installation guide content
- "What's your return policy?" → static FAQ answer

**Possible answers and what they mean**:
- Lots of compatibility questions → bot needs rich tech specs (catalog quality matters most)
- Lots of "where's my order" → we need to escalate or build CashCow API integration
- Lots of "do you have X" → straightforward product search via embeddings
- Lots of "how to install" → ingest installation PDFs/pages alongside products

### 3. Catalog quality

> "Do your product descriptions have technical specs — filter compatibility, micron rating, replacement schedule, that kind of thing — or are they mostly short marketing copy?"

**Why it matters**: RAG quality is bounded by data quality. For water filtration, the bot needs to answer "this fits your X system, replaces every 6 months" — which requires those specs to exist somewhere. If they don't, the bot's answers will be vague.

**This is a content problem, not a software problem.** If the answer is "they're thin," he might need to enrich the catalog before the bot can be valuable. **He must own this work, not us.** We can offer a template/format, but we don't write his product copy.

**Possible answers and what they mean**:
- "Yes, all products have detailed specs" → Best case. Bot will be sharp.
- "Some do, some don't" → Bot will be uneven. Note which categories are weak. May need to limit bot scope to the well-documented ones initially.
- "They're mostly marketing copy" → Honest conversation: bot will be limited until descriptions are enriched. Either he commits to enriching, or we set realistic expectations.
- "I have specs in a separate document/spreadsheet" → Excellent! We ingest that alongside the catalog.

### 4. GreenAPI account

> "Are you OK with me using GreenAPI on the same number as your WhatsApp Business app? And — do you already have a GreenAPI account/instance I can use, or do we need to create one?"

**Why it matters**: GreenAPI is the delivery mechanism. We need credentials to do anything.

**Possible answers and what they mean**:
- "Yes I have one, here are the credentials" → Best. Same-day integration.
- "Yes I have one but I want a separate instance for this" → Fine, takes 30 min to create.
- "I don't have one yet" → We create one together. Add 1 hour to the build.
- "I don't want to risk my number — let's use a new SIM" → Adds complexity but is the SAFEST option from a TOS-risk standpoint. Worth considering even if he doesn't suggest it.

### 5. Manual reply frequency (race condition planning)

> "How often will YOU still want to reply manually to customers, vs let the bot handle everything? I want to make sure the bot doesn't double-message your customers when you've already responded."

**Why it matters**: This shapes the race-condition timing in the GreenAPI integration. If he wants to handle 50% manually, the bot needs a long wait window. If he wants to handle <5%, the bot can respond fast.

**Possible answers and what they mean**:
- "I want the bot to handle everything" → Bot responds fast (5-10s), no race detection needed.
- "I'll manually handle complaints and complex stuff" → Bot waits 20-30s, polls for manual reply, stays silent if found.
- "I respond to everyone myself, the bot is just for after-hours" → Bot is time-window-aware: only responds outside business hours.

## Important secondary questions

### 6. Order status / returns scope

> "Should the bot handle order status, returns, and complaints — or just product discovery and Q&A? If a customer says 'where's my package' or 'I want to return this,' what should the bot do?"

**Why it matters**: Order status needs CashCow API access (or manual lookup). Returns need a defined workflow. Without these, the bot just escalates for those topics — which is fine, but we should agree upfront.

### 7. Languages

> "Hebrew only? Or also Russian and English? I noticed your site has a Russian option."

**Why it matters**: Multi-language adds prompt work and embedding work. Not huge, but real. Probably Hebrew-only for v1.

### 8. Stock awareness

> "Should the bot tell customers 'this is out of stock' if it is, or stay silent about availability and let them find out at checkout?"

**Why it matters**: Out-of-stock awareness needs live data, not cached embeddings. Different architecture (live API check at query time, not embedding-based).

### 9. CashCow webhooks / sync

> "Does CashCow expose any webhooks, public API, or scheduled exports for product data? Or is Algolia the only thing that stays in sync with your catalog?"

**Why it matters**: Determines our long-term sync mechanism. If CashCow has webhooks, those are clean. If not, we poll Algolia. If neither, we re-scrape periodically.

## Commercial questions (only after the above are answered)

### 10. Budget

> "I'll give you a real price after I see the catalog and confirm scope. But ballpark — are we talking a few hundred shekels a month, or more? I want to know I'm in your range before I spend a few days building."

**Why it matters**: Don't quote a price; just calibrate. If "couple hundred a month," the build is 3-5 days max. If "several thousand," can do something more substantial. **Frames you as someone who respects his time and yours.**

### 11. Timeline

> "When do you want this live? End of the month? Sooner? Whenever?"

**Why it matters**: If "no rush," do it well. If "next week," scope down. Either way, knowing matters.

## Throwaway question (worth asking at the end)

> "Tell me about a typical customer. What's frustrating about serving them today?"

Open-ended. He'll mention things he didn't think to mention in structured questions. Often the most valuable insight comes from this kind of throwaway prompt.

## What we WON'T ask in this conversation

- Don't show him our roadmap
- Don't quote a price
- Don't promise WhatsApp delivery on a specific date (until GreenAPI is tested on his number end-to-end)
- Don't ask about his CRM product (probing it is awkward; if he wants to share, he will)
- Don't offer to integrate with his CRM
