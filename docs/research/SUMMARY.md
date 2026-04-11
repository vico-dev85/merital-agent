# Research Session Summary — Phase 6 Action Plan

**Session**: 2026-04-11 overnight research sprint (completed)
**Source files** (all in `docs/research/`):
- ✅ `01-hebrew-customer-vocabulary.md` (34 KB) — forum-sourced synonym tables, top-25 real questions, pain points, intent expression patterns, actionable router rules
- ✅ `02-brand-landscape.md` (38 KB) — 11 brands (Tami 4, Aquaphor, Amiad, Noga, Klearbar, Olympic, KalyxX, Pauza/Rainbow, BRITA, Omnipure, ROP), cross-brand compatibility matrix, customer-phrase-to-brand routing table
- ✅ `03-domain-knowledge.md` (51 KB) — all 10 technology topics with Hebrew+English terms, "how customers ask" subsections, vocabulary bridge appendix
- ✅ `04-merital-site-map.md` (13 KB) — shop facts, warranty, shipping, troubleshooting, category tree
- ✅ `05-bot-best-practices.md` (45 KB) — production RAG patterns with code sketches, schema proposal, stack-specific recommendations

---

## The one-paragraph verdict

The research converges on a clear architectural move: **add an `understandQuery()` LLM call as step 1 of productQA**, emitting a structured schema (intent + specificity + `product_type` hint + `rewritten_query` + `query_variants` + optional clarification). Then feed that into a **hybrid BM25 + dense vector + RRF retrieval** (Supabase has a built-in pattern for this), running each `query_variant` as a separate sub-query and unioning. The LLM's final reply should use **enum-constrained product IDs** so it's mathematically impossible to mention a product it didn't link. This plus a `product_type` tag on each product (main_unit / accessory / part / service), classified once at ingest time via a short LLM pass, cleanly fixes all 5 concrete failure modes we documented. None of this requires adding a new vendor or dependency — it's all Postgres + OpenAI + TypeScript that we already have.

---

## Actionable findings, grouped by source

### From `01-hebrew-customer-vocabulary.md` (Hebrew field research)

1. **`מיני בר` ≡ `בר מים` ≡ `מתקן מים` ≡ `מטהר מים`** — customers use these interchangeably for the countertop main unit. **Router rule recommended**: when any of these appear without `כן`/`מעמד`/`עגלה`/`מגש`/`טפטוף`/`אביזר` (accessory words), force retrieval to main-unit products and exclude accessories.

2. **Brand name variants are wider than we thought**:
   - `תמי 4` / `תמי4` / `תמי פור` / `טמי 4` / `תמי ארבע` — all the same
   - `אקווה פור` / `אקוופור` / `אקואפור` / `Aquaphor` — merital's own spelling is "אקווה פור" (two words)
   - `קליקס` / `קאליקס` / `KalyxX` / `IPS` — IPS and KalyxX are used interchangeably
   - `פמלי` / `פמילי` — Tami 4 Family, both spellings exist (we already knew; confirmed)

3. **The top customer questions Israeli water filtration customers actually ask** (verbatim from Midrag, Tapuz, HaSolidit, HT Mag, Jeepolog):
   - "כל כמה זמן צריך להחליף מסנן בתמי 4?" — filter replacement interval (65 plumbers answered)
   - "למה התמי 4 לא מוציא מים חמים?" — heating failure troubleshooting (43 plumbers)
   - "אין מים קרים בתמי 4 – מה הסיבה?" — cooling failure (56 plumbers)
   - "תמי 4 נוזל - מאיפה להתחיל?" — leak troubleshooting
   - "איזה פילטר תואם לתמי 4 אדג'/פרימו?" — compatibility (the "תואם" keyword is Merital's aftermarket core category)
   - "מה ההבדל בין בר מים מסוננים לבר מים מינרליים?" — filtered vs mineral water
   - "אלקטרה בר או תמי 4?" — brand comparison
   - "האם יש דרך להוציא אבנית, כלור ופלואור ממי שתיה?" — comprehensive purification
   - "יש פילטר שמסנן פלואור?" — fluoride removal

4. **Pain-point vocabulary to recognize**:
   - `נזילה` / `נוזל` / `דולף` = leak (signal: support/escalation)
   - `לא מחמם` / `אין מים חמים` = heating failure
   - `לא מקרר` / `לא מקור` = cooling failure
   - `תקלה 2` / `תקלה 4` = numeric error codes on Tami 4
   - `75% מהמים נשפכים` = "75% of water is wasted" — the RO objection customers raise
   - `סיליפוס מסוכן?` = concern about siliphos safety (real debate, bot should handle diplomatically)
   - `אישור צומת` / `מכון צומת` = Shabbat certification — religious customers will ALWAYS ask

5. **Intent expression cheat sheet** (for the router's intent classifier):
   - Browse: `אני מחפש`, `רציתי לדעת`, `שאלה`, `מה זה`, `מה ההבדל`, `איזה סוגים`, `האם כדאי`
   - Buy: `רוצה לקנות`, `כמה עולה`, `להזמין`, `מעוניין`, `יש במלאי`
   - Support: `לא עובד`, `תקלה`, `נוזל`, `נזילה`, `התקלקל`, `צריך טכנאי`, `דחוף`
   - Compatibility: `תואם`, `מתאים ל`, `החלפה`, `חלופי`, `פילטר ל`, `מסנן ל`
   - Compare: ` או `, `מה עדיף`, `יותר טוב`, `השוואה`, `מול`

6. **Shabbat-compliant products are a distinct segment**. Religious customers ALWAYS add `לשבת` to their query. Bot must filter strictly to Shabbat-certified SKUs and mention Zomet certification explicitly. Never suggest a non-certified alternative as equivalent.

7. **Hebrew-English code-switching is normal**. Many customers write "איזה Aquaphor כדאי?" — mixing scripts in one sentence. Router keyword lists must include both Hebrew AND English forms for every brand.

### From `04-merital-site-map.md` (shop facts I extracted directly)

8. **Shop facts ready to bake into a `lib/shop-facts.ts` constants file**:
   - Owner: **Yaakov** (personal touch — warm tone)
   - Years in business: **25+ years since 1999**
   - Warranty: **12 months on systems, 3 months on filters/bulbs**, requires authorized installation
   - Shipping: **₪25 pickup point (free >₪249), ₪39 courier (₪25 >₪249), free self-pickup** from Petach Tikva
   - Business hours: **Sun–Thu WhatsApp 09:00–18:00, phone until 20:00; Fri 09:00–14:00**
   - Location: **Sapir 38, Petach Tikva**; pickup by appointment with Yaakov at 054-4515652
   - Nationwide delivery, central-Israel install focus

9. **Built-in troubleshooting knowledge** (direct from the site's troubleshooting page):
   - **Leak (RO / undersink)**: close blue/chrome inlet valve → close tank-head valve → open tap to release pressure
   - **Leak (mini bar)**: close supply valve + unplug immediately (dry hands)
   - **Cloudy/milky water**: air bubbles from new filter — normal, dissipates in days
   - **Bad taste/odor**: saturated carbon filter or bacterial buildup — replace filters, sanitize tank every 2 years
   - **Weak RO flow**: check if storage tank is full

10. **🚨 Algolia coverage gap confirmed**. The sitemap lists products that aren't in our Algolia dump:
    - `/p/אוסמוזה_חשמלית_ROP_DOMO_500` (the original Phase 3 mystery product)
    - `/p/מרכך_מים_IPS_KalyxX_Active`
    - `/p/מרכך_מים_KalyxX_BLUE_LINE`
    - Several others
    Our 486-product DB is an undercount. Worth mentioning to the cousin eventually.

### From `02-brand-landscape.md` (brand-level compatibility facts)

B1. **🚨 Tami 4 Edge filters are PHYSICALLY incompatible with Family/Primo/Bubble/Touch.** Aftermarket retailers explicitly warn: *"הפילטר...שמתאים למכשירי התמי 4 הקיימים (Family, Primo, Bubble, Touch) אינו מתאים לדגם Edge"*. This is the #1 compatibility trap — the exact bug behind our Phase 3 Family-vs-Edge test failure. Bot rule: when customer mentions "Edge", exclude Family/Primo-only filters from results. Vice versa.

B2. **Aquaphor K1/K2/K5/K7 cartridges are a closed ecosystem** — no generic 10-inch replacements work. Bot must not suggest universal alternatives as compatible.

B3. **Amiad "Mini Sapphire" (מיני ספיר) = "Sapphire Compact" (ספיר קומפקט)** — same product, renamed. Customers still use the old name. Cartridge replacement every 4 months / 85,000L. Critically: this is **anti-scale (polyphosphate), NOT a softener** — two different product classes that customers conflate.

B4. **BRITA Maxtra ↔ Aquaphor B25 pitcher cartridges ARE cross-compatible** (oval-fit standard). The one safe cross-brand story — the bot can confidently tell a BRITA pitcher owner that Aquaphor B25 fits.

B5. **Pauza has been rebranded to Rainbow** by Mey Eden. The new Rainbow Next has **no UV lamp** and only **one filter change per year** (marketing differentiator vs Tami 4's twice-yearly cycle). Crucially: **Pauza/Rainbow is a closed rental ecosystem** — Merital almost certainly doesn't sell Pauza OEM parts. ⚠️ But our catalog contains "PAUZA MINI" products — either they're third-party-compatible filters (unlikely given rental closed-system), OR they're stale catalog entries, OR they're a different "Pauza" brand. **Worth investigating before the bot confidently recommends them.**

B6. **Tami 4 customers often RENT, not own** — Strauss runs a subscription model. Warranty and hardware questions should frequently escalate to Strauss directly, not be answered by Merital's bot.

B7. **"מרכך מים" is a three-way ambiguous term** for:
- True ion-exchange salt softener (rare in Israel)
- Amiad-style polyphosphate (siliphos) cartridge
- KalyxX-style physics/galvanic "no-chemicals" device

Bot MUST clarify which before recommending — this is the classic retrieval mis-route.

### From `03-domain-knowledge.md` (domain knowledge + vocabulary bridges)

D1. **Scale-prevention routing by PROBLEM LOCATION, not word used**. Customers throw around `מרכך מים`, `מונע אבנית`, `סיליפוס`, `KalyxX` as if they're synonyms. But they're different product classes. Use where the problem is to disambiguate:
- **Kettle / dishwasher / coffee maker** → siliphos cartridge (Amiad, Aquaphor)
- **Whole house / showers / skin irritation** → ion-exchange softener or whole-house POE filter
- **"Low maintenance, no chemicals"** preference → KalyxX physics-based
- **No context given** → ASK, don't guess

This is a routing rule the `understandQuery()` layer should embed as a few-shot example.

D2. **Israeli municipal water context changes RO recommendations.** Desalinated water (dominant in Israel south and central) is magnesium-poor — the Israeli Health Ministry has flagged this as a concern. So a 6-stage RO with a mineralizer cartridge is **genuinely meaningfully better** than a 5-stage in Israel, unlike the US market where the extra stage is often marketing fluff. The bot can honestly upsell 6-stage without overreaching. Hebrew term: `מינרלייזר` / `שלב מינרלים`.

D3. **Compatibility questions must refuse to guess.** Customers describe their system vaguely (`יש לי אוסמוזה ישנה`, `תמי 4 פמלי`) and expect fit answers. The bot should ask for a photo OR exact model name and escalate if uncertain. This is the single biggest hallucination risk per the research — and it directly causes returns and angry DMs. Hard rule to add to the system prompt.

D4. **Key vocabulary mappings that directly attack current retrieval issues**:
- `מיני בר` ≡ `בר מים` ≡ `מתקן מים` ≡ `מטהר מים` — all the same category space. Disambiguate form factor ONLY via explicit hints (`שולחני`=tabletop, `עומד`=floor-standing, `תת-כיורי`=under-sink, `קטן`/`גדול`=size) or explicit model names.
- `לשבת` / `שבת` / `כשר לשבת` / `אישור צומת` → **HARD filter to Zomet-certified products**, not a soft ranking signal. Religious customers need certified models only; non-certified suggestions are actively wrong.
- `סיליפוס` ≡ `סילגארד` ≡ `סיליגארד` ≡ `סילגרד` — same polyphosphate concept, multiple spellings. Collapse to one canonical token at query-normalization time.
- `מערכת 5 שלבים` / `6 שלבים` / `7 שלבים` → maps specifically to **reverse osmosis (RO)**, NOT to a generic "multi-stage filter". Stage count is the customer's shorthand for RO class.
- `מסנן דירתי` ≡ `פילטר לכניסה לדירה` ≡ `מסנן ראשי` → **whole-house POE** (point-of-entry), NOT an under-sink drinking filter. Easy mis-route that currently hurts us.
- `מרכך מים` (customer usage) ≠ `מרכך מים` (technical usage). Customers say it when they mean ANY anti-scale product. Do NOT auto-route to ion-exchange softeners (a small specialty segment in Israel). See D1.

### From `05-bot-best-practices.md` (production RAG patterns)

11. **The `understandQuery()` schema** — copy directly into `lib/rag/understand-query.ts`. Key fields:
    ```typescript
    {
      intent: enum(browse | specific_product | compare | compatibility | how_to | support | order_status | smalltalk | out_of_scope),
      specificity: enum(broad | narrow | exact),
      refers_to_previous: boolean,
      rewritten_query: string,              // what we embed, NOT the raw user msg
      query_variants: string[] (1-4),        // for multi-query retrieval
      category_hints: string[],
      brand_hints: string[],
      feature_hints: string[],
      price_max_ils: number | null,
      price_min_ils: number | null,
      product_type: enum(main_unit | replacement_part | accessory | service | any),  // THE key field for fixing main-vs-accessory
      needs_clarification: boolean,
      clarification_question: string | null,
      should_escalate: boolean,
    }
    ```

12. **Add `product_type` column to `merital_products`** — the single highest-ROI retrieval fix. Classify each product once via a gpt-4o-mini pass at ingest:
    ```
    main_unit       — the actual appliance (mini bar, RO system, water bar)
    replacement_part — filter cartridges, O-rings, lamps
    accessory        — stand, pressure regulator, hose
    service          — installation, repair
    ```
    Then apply as a HARD filter when `understandQuery.product_type` is not `any`. Cost: ~$0.50 one-time for 486 products via batch classification.

13. **Hybrid search via Postgres built-ins** — no new vendor. Add a `fts tsvector` generated column to `merital_products`, then implement RRF combining `ts_rank_cd` and `embedding <=> query`. Code sketch is in Section 4a of `05-bot-best-practices.md`. Supabase has an official tutorial. Expected improvement: +8–15% retrieval precision, one reported case went 62% → 84%.

    **Hebrew gotcha**: use `to_tsvector('simple', ...)` — not `'english'`. No stemming (safer), just tokenize and lowercase.

14. **Multi-query retrieval fixes vocabulary mismatch**. For each `query_variant` from understandQuery, embed independently, run hybrid_search, union by product ID using RRF. Directly solves "מיני בר" vs "בר מים" without hardcoded synonym rules. Pseudocode is in Section 4b.

15. **Enum-constrained product IDs** — the REAL fix for "LLM mentions what it didn't link". OpenAI strict structured outputs support dynamic enums:
    ```typescript
    const ids = retrievedProducts.map(p => p.id) as [string, ...string[]];
    const BotResponse = z.object({
      products: z.array(z.object({
        id: z.enum(ids),  // hallucinated IDs are now structurally impossible
        why: z.string(),
      })).max(5),
      ...
    });
    ```
    This + the structural change (reply_text separated from product list in the schema) + post-validation as a safety net = layered defense.

16. **Skip cross-encoder reranking at our scale**. Research says reranking wins when stage 1 returns 100+ candidates; we'll have 10–15 after hybrid + filter. Not worth the latency/vendor cost.

17. **Skip HyDE for now**. Our `understandQuery`'s `rewritten_query` + `query_variants` is basically HyDE-lite already.

18. **Query rewriting is the fix for follow-ups** (problem #5). Pass last 3–5 turns + current message to `understandQuery`, let the LLM emit a standalone `rewritten_query`. When `refers_to_previous=true` AND `active_product_id` is set, skip retrieval entirely and load the pinned product directly.

19. **Confidence-threshold + LLM decision for clarification**. Combine both:
    - LLM first: emit `needs_clarification=true` if the query is broad
    - Retrieval override: if top-1 similarity > 0.8 AND top result is main_unit AND gap to top-2 is large, override `needs_clarification` → answer directly
    - Hard cap: never ask more than 1 clarifying question per episode

20. **WhatsApp-specific tone rules** (we're on GreenAPI, text-only):
    - Keep turns to 2–3 sentences max
    - Use emoji-number menus (`1️⃣`, `2️⃣`) for product picks instead of native buttons
    - Hard-coded escalation triggers: `לדבר עם נציג`, `אנושי`, `תעביר אותי`
    - Manual-reply cooldown: pause N minutes after owner types manually in the chat

---

## Phase 6 action plan — ordered by ROI

### Tier 1 — do these first (biggest wins, small-ish code)

1. **Implement `understandQuery()` LLM call** (~2 hours code, ~80 lines)
   - New file: `webapp/lib/rag/understand-query.ts` with the schema from finding #11
   - Call in `productQA.ts` BEFORE `retrieve()`
   - Pass the last 5 turns of history
   - Use `strict: true` structured outputs with Zod + `zodResponseFormat`
   - **Directly fixes**: LLM compliance (#3), follow-ups (#5), broad vs specific (#4)

2. **Classify `product_type` for all 486 products** (one-time job, ~$0.50)
   - New script: `webapp/scripts/classify-product-types.ts`
   - LLM pass with batched prompts: `{sku, title, desc} → product_type enum`
   - Add `product_type` column to `merital_products` table (migration in `supabase/schema.sql`)
   - Run as one-shot: `npx tsx scripts/classify-product-types.ts`
   - **Directly fixes**: main vs accessory ranking (#1) — the root cause of the mini bar drama

3. **Apply `product_type` as a hard filter in retrieval**
   - Update `merital_search_products` SQL function to accept `product_type_filter` parameter
   - When LLM says `main_unit`, filter out accessories/parts/services
   - Keep `any` as a fallback for unknown intent
   - **Directly fixes**: mini bar returns the mini bar unit, not installation services

### Tier 2 — do these next (medium lift, still high value)

4. **Hybrid BM25 + RRF retrieval**
   - Add `fts tsvector` generated column to `merital_products`
   - Rewrite `merital_search_products` to combine ts_rank + vector via RRF (SQL sketch in finding #13)
   - Use `'simple'` Postgres dictionary (not `'english'`)
   - **Directly fixes**: exact-brand queries (ROP DOMO, specific SKUs), vocabulary mismatch

5. **Multi-query retrieval over `query_variants`**
   - Loop each variant, embed, run hybrid_search, union by RRF
   - Cap at 3–4 variants max (understandQuery already limits this)
   - **Directly fixes**: "מיני בר" vs "בר מים" gap, Klearbar-under-different-name problem

6. **Enum-constrained product IDs in `decide.ts`**
   - Use dynamic `z.enum(retrievedIds)` per turn
   - Split the response schema: `reply_text` (Hebrew prose, no product names) + `products[]` (structured list)
   - Post-validate `reply_text` doesn't contain any full product titles from the catalog
   - **Directly fixes**: text/SKU consistency failures from our test run

7. **`shop-facts.ts` constants module**
   - Hardcode: owner, years, warranty, shipping, hours, location, troubleshooting cheat sheet
   - Inject a condensed version into the system prompt
   - Create a tiny `shopFacts` capability OR extend productQA to answer fact questions directly
   - **Directly fixes**: "מה האחריות?" / "כמה משלוח?" / "איפה אתם נמצאים?" without hitting retrieval

### Tier 3 — do these after the above is working

8. **`policyQA` capability** (the v1.1 item)
   - Ingest merital.co.il info pages (warranty, shipping, terms, educational content) as a separate knowledge corpus
   - New table: `merital_policy_docs` with embeddings
   - Router branches to `policyQA` before `productQA` when message matches policy keywords (`אחריות`, `משלוח`, `ביטול`, `החזרה`, `אודות`, `מי אתם`, `איפה אתם`)

9. **Synonym table as Postgres data**
   - `merital_synonyms` table with canonical → variants
   - Seed from Agent 1's vocabulary tables (~30 rows)
   - Inject into `understandQuery` system prompt OR use as a second-pass query expansion

10. **Hebrew preprocessing**
    - Strip niqqud before embedding
    - Normalize brand-name variants at ingest AND query time
    - Tokenize Hebrew prefixed particles (ו, ה, ב, ל, מ, ש) in the tsvector preprocessor

### Tier 4 — quality-of-life / eventually

11. **Troubleshooting mini-flow**
    - Hardcoded FAQ lookup for common Tami 4 error codes and leak symptoms
    - Escalate anything mentioning `דחוף` or multi-day problems immediately

12. **Shabbat query handling**
    - When query contains `שבת` / `כשר` / `צומת`, filter to Shabbat-certified SKUs only
    - Explicitly mention Zomet certification in replies
    - Never suggest a non-certified alternative as equivalent

13. **Manual-reply cooldown** (GreenAPI integration item)
    - Listen for `outgoingMessageReceived` events from the cousin's phone
    - Set `bot_silent_until = now() + 12h` when triggered (we already have this field)
    - Already scaffolded; just needs the GreenAPI webhook wiring

---

## Things that are STILL TBD after this session

1. **PAUZA MINI catalog investigation** — Agent 2 flagged that Pauza/Rainbow is a closed rental ecosystem where Merital shouldn't be selling OEM parts, yet our catalog has multiple "PAUZA MINI" products. Need to inspect these products' titles/descriptions to determine if they're (a) third-party compatible filters, (b) stale catalog entries, or (c) a different "Pauza" brand. Takes 5 minutes of DB inspection.

2. **Algolia vs sitemap product gap** — we anecdotally identified 3 products missing from Algolia (ROP DOMO 500, KalyxX Active, KalyxX Blue Line) but never did a systematic diff. We don't know the full size of the gap. Lightweight job: fetch full sitemap, extract all `/p/*` URLs, diff against `merital_products.permalink_url`. If gap is small (≤30), consider scraping missing products to fill. If bigger, flag to cousin as an Algolia sync issue on his side.

3. **Cousin validation items** (from Agent 1's §6.10):
   - Does he have local slang the forums don't capture?
   - Russian-speaking customers — what terms do they use?
   - His real top 5 support questions (open-questions.md Q2)
   - Confirmation on which products should be `main_unit` vs `accessory` (for the product_type classification script — low-confidence cases should be reviewed by him)

---

## Concrete next session kickoff

When you resume:

1. **Re-run the 2 missing research agents** (after 5am Jerusalem):
   ```
   "Re-run the 2 rate-limited research agents (brand landscape + domain knowledge) with the same prompts as before"
   ```

2. **Start Tier 1 item 1**: implement `understandQuery()`. I have the schema ready from finding #11. Maybe 2 hours of work to wire it into productQA and re-run the automated test suite to see how many of our 4 remaining failures it fixes.

3. **Before shipping anything to the cousin**, do the `product_type` classification pass and the `shop-facts.ts` module — those two alone will noticeably improve bot reliability on the most common customer interactions.

## The overarching insight

Every one of our Phase 3–6 failures ladders up to the same root cause: **we were trying to do query understanding implicitly via scoring heuristics, and scoring heuristics can't disambiguate intent**. The research confirms the industry-standard fix is the opposite — **let the LLM do query understanding explicitly via structured output, then let deterministic SQL do retrieval**. We've been on the wrong layer. Moving intent work into a dedicated LLM call at the top of the pipeline will collapse multiple classes of bugs into one design change.
