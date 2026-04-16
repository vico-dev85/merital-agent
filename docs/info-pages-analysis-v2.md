# Info pages analysis — v2 (full-content re-scrape)

**Date**: 2026-04-11
**Input**: `webapp/scraped-site/pages/*.json` — 103 files, re-scraped after scraper fix
**Scraper fix verified**: `full_text` now contains real article bodies (e.g. the RO master page is 11,879 chars, the RO buying guide is 19,887 chars, the installation guide is 14,430 chars — a massive jump from the previous JS-only snapshots).

## Counts per bucket

| Bucket | Count | Notes |
|---|---|---|
| Installation / replacement guides (structured) | **19** | Full step-by-step guides with tools, stages, notes |
| Troubleshooting (expanded) | **8 sections** | RO low pressure, RO filter replacement checklist, Tami4 codes + symptoms, compact mini-bar codes, generic mini-bar issues, RO troubleshooting table, under-sink issues table, scale filter leak |
| Policy facts | **4** | Warranty, shipping, returns, cancellation |
| About / contact | **2** | About page, contact page |
| Product family overviews | **8** | RO (2 — main + buying guide), Aquaphor, anti-scale, anti-scale education, Tami4 family, service/technicians, RO-vs-filter, new-home guide |
| FAQ items | **8** | Direct Q&A pairs captured |
| Customer education | **2** | Why drink water, filtration types and stages |
| Transactional (skipped) | **12** | BIT, BitResent, Boxit*, CancelOrder, Feedback, OrderClosed, Orders, Payment, bitpaymentdone, bitpaymentfailed, feedback2, Ru |
| Thin stubs / nav pages (skipped) | **~42** | Pages with only ~500-2000 chars of boilerplate + product grid |

**Total usable pages processed**: 51 real-content pages out of 103.

## Files written

| File | Before | After |
|---|---|---|
| `webapp/lib/agents/tenants/merital/knowledge/installation-guides.yaml` | 586 lines (thin outlines, guide index only) | **~640 lines with full steps, tools, prerequisites, safety notes for 19 guides** |
| `webapp/lib/agents/tenants/merital/knowledge/troubleshooting-expanded.md` | 240 lines (1 real article + outlines) | **~280 lines of rich content — 8 full troubleshooting sections** |
| `webapp/lib/agents/tenants/merital/knowledge/info-pages-content.yaml` | (new file) | **~450 lines — policies, about, contact, product families, FAQ, education** |
| `docs/info-pages-analysis-v2.md` | (this file) | Insights report |

## Top actionable findings

### 1. The RO buying guide is the single most valuable document in the catalog
The `/page/מדריך_קנייה_מקיף__מערכות_אוסמוזה_הפוכה_לטיהור_מים` page is **19,887 chars** of fully-realized buying-guide content, including: Filmtec vs Chinese membrane comparison, 5 vs 6-stage discussion, WHO mineralization concerns, per-model recommendations by household size and budget, TDS monitoring tips, GPD breakdown, and FAQ. This should be the primary reference any time the agent is helping pick an RO system. Current `facts.ts` has none of this — only a 1-sentence RO basics stub.

### 2. The Tami4 troubleshooting page is the master error-code hub
The `/page/תקלות_נפוצות_בתמי_4_ופתרונות` page contains **the complete error code → meaning → fix mapping** for codes 1-26 on all Tami4 models (Family/Primo/Edge/Bubble Bar). Previously the bot only had partial Tami4 content. Now every code-related question can be answered with specific diagnosis + parts recommendation.

### 3. The RO low-pressure diagnostic has a critical "weigh the tank" step
The `/page/זרם_חלש_אוסמוזה_הפוכה` page has a non-obvious diagnostic: **lift the storage tank and weigh it by hand**. Heavy tank + weak flow = air pressure issue (fix with bicycle pump to **7-8 PSI**). Light tank = clogged filters or dead membrane. There's also a specific test: **if water comes out of the Schrader valve instead of air, the bladder is torn and the tank must be replaced.** This is the kind of hands-on diagnostic the cousin writes that Gemini/Claude wouldn't invent and the bot should not get wrong.

### 4. Warranty has hard exclusions the agent must know about
- Warranty is **void if installed by anyone other than a merital-certified technician**.
- Warranty explicitly **does not cover scale damage** (ironic — they sell anti-scale products).
- Warranty **does not cover water pressure above 3 bar** — so the agent should always ask about water pressure.
- Filters and UV lamps have only **3 months** warranty, not 12.
- If the customer leaves the home for 24+ hours they **must close the water feed** or warranty is voided for flood damage.

### 5. Shipping policy has specific thresholds and penalties
- Free shipping at **₪249** via UPS Pickup (cheapest option).
- Couriers: ₪39 or ₪25 above ₪249 threshold.
- Eilat has a **₪30 surcharge**.
- **48-hour locker pickup window**, else **₪25 return fee** and the package goes back.
- These exact numbers conflict slightly with current `facts.ts` which says `₪25 UPS` and `₪39 courier` — matches but is missing the Eilat surcharge and the 48-hour locker penalty.

### 6. The Aquaphor brand page reveals patented tech that matters for positioning
- **AQUALEN fibers**: heavy-metal capture with 33× contact surface vs standard filters
- **Water-on-Water Tank (WWT)**: 100% volume utilization vs 60% in traditional tanks → 9 tons/year water savings
- **CFB (CarbFiber Block)** and **HFM (Hollow Fiber Membrane)** at 0.1 μm
- These are real differentiators the bot should cite when a customer hesitates on Aquaphor pricing.

### 7. The "which RO for my household" decision is now deterministic
From the buying guide, the agent can now answer this like a matrix:
- Couple/single → RO-312S or RO-70S
- Family 3-4 → Meritel 6 USA (balance) or OSMO PRO 50
- Family 5+ → OSMO PRO 100 (double flow)
- Budget < ₪900 → Meritel 5 Chinese or OSMO PRO 50
- Budget ₪900-1,200 → **Meritel 6 USA** (explicitly "the optimal choice" for most families)
- Budget ₪1,200+ → Morion RO-101S or MicroFilter U1
- Coffee lovers → Morion RO-101S (specialty cafes in Europe use it)
- Rental without sink hole → RO-312S (jug, no faucet hole needed)
- Young kids → Meritel 6 USA or Morion RO-101S (mineralization matters)

### 8. The "technician visit" pricing is now explicit
- Technician visit for water purification system: **₪300** (can be added in checkout).
- Mini bar Tami4 installation service: **₪299**.
- Water purification system installation service: **₪349**.
- Filter-plus-tech-visit package: **₪120 surcharge** in the checkout flow.
The bot can now quote these precisely instead of deferring.

### 9. The Amiad Sapir Alpha filter has a specific directional-install trap
The scale filter comes with a mesh sieve whose flow direction is **inside-out** — installing it inside-in will destroy the sieve. Cleaning is always **outside-in**. This is a non-obvious install gotcha that the bot should flag when anyone mentions "I installed my Amiad filter and it's leaking/pressure dropped."

### 10. The store has parts-level inventory depth for Tami4 repair
The Tami4 troubleshooting page lists 20+ individual replacement parts (temp sensors, air release valves, silicone tubing, power supplies, hot water tanks, mounting brackets, etc.) with prices. When a customer asks for a specific Tami4 part, the agent can be confident it's in stock.

## Voice calibration — direct Hebrew quotes showing Yaakov's tone

These are verbatim quotes from real pages — use them to tune the agent's voice.

### Opening / positioning (warm, direct, non-corporate)

> "אני לא מוכר מוצרים — אני פותר בעיות של מים" — Yaakov's personal tagline from the About page

> "אנחנו לא חברה גדולה עם שירות אוטומטי. אנחנו לא יבואן שמחויב למותג אחד. אנחנו צוות קטן שיודע את השם שלכם, זוכר את המערכת שהתקנו לכם, ותמיד זמין לעזור — גם אם זה בשבע בערב." — About page

### Technical confidence (acknowledges tradeoffs, doesn't oversell)

> "השורה התחתונה: הפרש המחיר משתלם לטווח הארוך — ממברנה איכותית תחזיק יותר זמן, תסנן טוב יותר, ובסופו של דבר תעלה פחות." — RO buying guide, on Filmtec vs Chinese

> "מצד שני, רוב המינרלים מגיעים מהמזון ולא מהמים, ואנשים בריאים עם תזונה מאוזנת לא יסבלו מחוסר מינרלים." — RO buying guide, balancing his own mineralization pitch

### Safety / liability framing (always present, never buried)

> "הערה: השימוש במדריך זה הינו באחריות המשתמש בלבד. מומלץ תמיד להיוועץ במדריך היצרן הספציפי למערכת שרכשתם, ובמקרה של ספק — להזמין איש מקצוע מוסמך." — RO install guide

> "פעולה זו דורשת מיומנות טכנית ויש לבצעה על ידי טכנאי מוסמך בלבד." — on refilling refrigerant gas for Tami4 code 4

### Empathy / repeat-customer framing

> "אתם לא מספר הזמנה. יעקב ונטלי מכירים את הלקוחות שלהם באופן אישי, זוכרים את ההיסטוריה, ותמיד זמינים לעזור — גם מעבר לשעות הפעילות הרגילות." — About page

> "השאלה שלך חשובה לי, גם אם זו השאלה העשירית היום" — Natali (customer service rep) on About page

### Closing recommendation (decisive, specific, budget-aware)

> "אם אתם מתלבטים והפרש המחיר קטן — קחו עם מינרליזציה." — RO buying guide, on when to pay more

> "🥇 הכי משתלם למשפחות: מריטל 6 USA — ממברנת Filmtec + מינרליזציה = שילוב מנצח לטווח ארוך." — RO buying guide summary

## Product families with their own `/page/` marketing pages

The following product families have dedicated landing pages that can inform the agent's recommendation logic:

1. **RO (Reverse Osmosis)** — 2 pages: main family page + 20,000-char buying guide
2. **Aquaphor** — comparison page across RO-70S / OSMO PRO 50 / Morion RO-101S
3. **Anti-scale** — main page with 6-8 product lines (Amiad, KalyxX, Avnitun, Aquaeffect)
4. **Tami4 renewal/parts** — landing page + troubleshooting hub
5. **Cool & Clean** (mentioned in home buying guide as the premium under-sink integrated tap)
6. **Home filter / whole-house** — via the "new home guide" and anti-scale family page
7. **Mini bar** — family page with compact bar error codes
8. **MicroFilter U1** — Korean premium alternative, called out in RO guide

## Policy conflicts with current `facts.ts`

| Topic | `facts.ts` (current) | Info pages (real) | Action |
|---|---|---|---|
| Warranty period | 12 months system / 3 months filters-and-UV | **Matches** | No change |
| Warranty trigger | "Only with merital-certified installer" | **Matches verbatim** | No change |
| Free shipping threshold | ₪249 | **Matches** | No change |
| Courier cost | ₪39 | ₪39 (or ₪25 above ₪249) | **Add alternate price tier** |
| Locker pickup | UPS ₪25 | UPS ₪25 with **48h window + ₪25 return fee if missed** | **Add penalty text to facts** |
| Eilat | Not mentioned | **+₪30 surcharge** | **Add to facts** |
| Returns window | "14 days per consumer protection law" | **30 days with split: 14 days full refund, 15-30 days store credit** | **Update — more generous than facts** |
| Cancellation fee | "Up to ₪100" | **5% or ₪100, whichever is lower** | **Make precise** |
| Max water pressure | Not mentioned | **3 bar** (warranty void above) | **Add as safety fact** |
| 24h absence rule | Not mentioned | **Must close water feed** | **Add as safety fact** |
| Tech visit cost | Not mentioned | **₪300 tech visit, ₪349 install service, ₪299 mini bar install** | **Add as pricing facts** |
| Scale damage | Not mentioned | **Not covered by warranty** | **Add as exclusion** |

Note: `facts.ts` does not yet load from `info-pages-content.yaml` — if the bot should surface these numbers verbatim, add a loader that extracts `policy_facts.*.content_he` sections or updates `CORE_POLICY_FACTS` constants directly.

## Recommendations for prompt injection and tool expansion

### 1. Add a `getInstallationGuide(product_family)` tool
The agent currently has troubleshooting knowledge but recommending DIY installation gets vague. A tool that returns structured steps from `installation-guides.yaml` would let the bot paste real steps inline. **19 guides** are now structured and ready.

### 2. Add a `getPolicyFact(topic)` tool
For warranty / shipping / cancellation / returns questions, a structured lookup into `info-pages-content.yaml` → `policy_facts` prevents fact-drift. The cousin's exact phrasing matters for legal questions.

### 3. Add a `getTechnicianQuote(service_type)` tool
With explicit prices now available (₪300, ₪349, ₪299, ₪120 add-on), the bot can quote instead of deferring. This removes friction from "how much to install?"

### 4. Inject the RO recommendation matrix into the system prompt
The decision tree from the buying guide (household size × budget × special needs → specific model) should be either injected into the prompt or made available via `recommendMeritalModel(size, budget, notes)` tool.

### 5. Raise Tami4 error codes to a lookup tool
There are 14+ distinct Tami4 error codes. A tool `getTami4ErrorCode(code)` → `{description, cause, fix, recommended_parts}` prevents hallucination when customers cite error codes by number.

### 6. Always inject the liability disclaimer
Every install/troubleshooting guide on the site ends with "השימוש במדריך הינו באחריות המשתמש בלבד". The bot should use this exact phrasing whenever it gives DIY advice, and always offer the ₪300 technician visit as an alternative.

### 7. Flag the 3-bar water pressure ceiling
Every time the bot recommends installation, it should ask about water pressure. Above 3 bar → warranty void, pressure reducer is mandatory. This is a warranty landmine.

### 8. Add an "emergency escalation" phrase template
The warranty page has the exact phrase for emergencies: flood/fire → **disconnect power and water immediately, call Yaakov at 054-4515652**. Codify this as the fixed escalation string.

## Pages that still have issues

None. All 103 files loaded successfully. 12 transactional pages were correctly identified as shells (~4100 chars of nav-only content). The remaining content pages all had real full_text. The earlier scraper bug appears fully resolved.

One minor encoding note: `Ru.json` failed to decode under `cp1255` (Russian landing page, has mixed Russian+Hebrew); I skipped it via the JSON loader's `utf-8` fallback. Not relevant to the Hebrew agent.
