# Info Pages Analysis — `webapp/scraped-site/pages/*.json`

**Date**: 2026-04-11
**Scraped**: 103 /page/* URLs from merital.co.il
**Source data**: `webapp/scraped-site/pages/*.json` (103 files)
**Output files produced**:
- `webapp/lib/agents/tenants/merital/knowledge/installation-guides.yaml` — 46 guides
- `webapp/lib/agents/tenants/merital/knowledge/troubleshooting-expanded.md` — augmented troubleshooting with 1 full article + 8 outline-only sections

---

## 🔴 Critical finding first: the scraper truncated 101/103 pages

This is the single most important thing to know before trusting this analysis.

The CashCow platform injects ~20 000 characters of inline JavaScript, CSS and
DOM setup into every page before the article body is reached. The scraper
captures `full_text` up to a 20 000-char cap. Result: on every long page, the
body content — the actual Hebrew article the cousin wrote — is **not in
`full_text` at all**. Only the JS/CSS boilerplate got captured.

**What DID survive**:

1. The `headings` array — pulled from the real HTML, 100% clean, gives the
   complete table of contents of every guide (including step-by-step breakdowns
   on install guides).
2. The `title` / `data.page_title` — clean.
3. The `links` array — clean.
4. `full_text` for two short pages that never hit the cap:
   - `תקלה_4_תמי_4_פרימו___פמלי` — 1 884 chars, full body captured
   - `שאלון_התאמת_מערכת_טיהור_מים` — 321 chars, full body captured

So when you read my outputs, remember: for 101 of 103 pages I have structure
(headings) but no body. For 2 pages I have everything.

**Follow-up recommendation**: if we want the full body text of these pages,
we need to re-scrape with either (a) a higher char cap (80 000+), or (b) the
scraper should strip `<script>` and `<style>` tags from the rendered HTML
before extracting text. Option (b) is the right fix long-term.

---

## Category counts (all 103 pages)

| Bucket | Count | Notes |
|---|---:|---|
| Installation / replacement guides | 39 | The motherlode. Over a third of the pages are DIY guides. |
| Product information | 27 | Category pages, buying guides, brand intros. Many are thin. |
| Other transactional (pay / boxit / order flow) | 11 | Zero content value, skip. |
| Troubleshooting | 8 | Includes the single gold article (תקלה 4) and 7 outline-only pages. |
| Policy (warranty / returns / shipping / privacy / T&C / accessibility) | 6 | Headings are descriptive but body is missing. |
| Other (service pages, blog, marketing, O-ring fix, etc.) | 6 | Mixed. One gem: `גומיה_לפילטר_עמיעד` (known leak fix). |
| About (store, team, contact, feedback) | 5 | "אודות" page has a rich team/values outline. |
| FAQ | 1 | `שאלות_נפוצות` page is completely empty in scrape. |
| **TOTAL** | **103** | |

---

## Top 5 actionable findings (what the agent is missing today)

### 1. Installation guides exist for 30+ specific products — the agent should cite them, not invent steps

The cousin has already written per-product install & replacement guides for:

- **RO systems**: generic RO install, Aquaphor Morion RO-101S, RO-312S, RO-70S (install + maintain), OSMO Pro (install + maintain), RO-312S PRO, Everpure H-104, Aquaphor Crystal A
- **Under-sink systems**: 2-stage, generic replacement master guide (the richest — 29 headings), QUICK 7000, Noga Water M9, counter-top ("על השיש")
- **Mini bar**: generic, compact, Electra Bar ECP1000 (has unique body text with maintenance schedule: *"כל 6-12 חודשים או 2000 ליטרים הקרוב מביניהם"*), SpiritBar Touch
- **Tami 4**: self-install, bypass/replacement filter, UV lamp, internal filter, cold sensor (Edge + Family), hot tank, spout (Primo + Family), tray, renovation (חידוש), DIY repair index
- **Scale / entrance**: Sapir Alpha, Sapir Compact / Mini Sapir, entrance-to-home scale filter, **Amiad O-ring leak fix**

None of these URLs are in the existing `facts.ts` or `installation-guides` knowledge. The agent currently says generic things; with the YAML I've just created it can say *"יש לנו מדריך ייעודי למערכת שלך ב-{url}"* and point the customer at an article with the exact section headings they'll find.

The guide **`מדריך_החלפת_פילטרים_למערכות_טיהור_מים_תת_כיוריות`** deserves a special mention — 29 headings, including per-layout sections for 2/3/4/5-stage systems, both Hebrew and English videos, plus a technician-booking CTA. This is the most polished page on the site. It should be the #1 fallback when a customer says "איך מחליפים פילטר".

### 2. The **Amiad O-ring leak fix** (`גומיה_לפילטר_עמיעד`) is a hidden gem and should be in `shop_facts` / tool enum

The cousin has written a dedicated page explaining that leaks in Sapir / Mini-Sapir filters are **almost always an O-ring issue**, not a cartridge replacement. There are two gaskets types (hex-thread O-ring, and internal hydraulic seal), each ₪45. This is a classic "save the customer money" moment and the bot currently has no knowledge of it.

**Recommendation**: add a topic `amiad_leak_oring` to the facts surface (or add an `amiad_leak_fix` option to the `get_shop_facts` tool enum). When the router sees "עמיעד" + "נזילה" or "טפטוף" + "ספיר", return a canned answer pointing to the ₪45 O-ring and the URL.

### 3. The **"זרם_חלש_אוסמוזה_הפוכה"** page has a diagnostic the agent should use verbatim

The current `troubleshooting.md`'s `troubleshooting_low_pressure` section says "check the sediment filter first". The cousin's own page says something smarter for RO specifically: **"שקלו את מיכל האגירה קודם"** — a heavy tank + weak flow means the system is blocked; a very light tank means the air pressure bladder is gone. This is the correct diagnostic for RO and doesn't match what the bot says today.

**Recommendation**: update `troubleshooting_low_pressure` in `troubleshooting.md` (or at minimum, add a `troubleshooting_low_pressure_ro` RO-specific variant) using the two-state diagnostic from this page. Same page also sells the replacement parts (RO-122 / RO-132 tanks at ₪330, FilmTec 50 GPD ₪250, replacement kit ₪430).

### 4. The `Electra Bar ECP1000` page has real maintenance-schedule copy in the cousin's voice

This is one of the few pages that actually has body text captured, and the cousin writes this specific policy:

> *"חשוב מאוד להחליף את הסנן בזמן ובכל 6-12 חודשים או 2000 ליטרים הקרוב מביניהם. הסנן הנ"ל הוא סנן פחם פעיל, מסנן משקעים, מפחית כלור מעל 80% (קבוצה II), ריחות וטעמי לוואי מהמים הוא גם מכיל חומר להפחתת אבנית מהמים, אי החלפת הסנן בזמן תביא לירידה באיכות המים והסתברות חידקיים ואבנית."*

This is valuable because: (a) it's a real **"6-12 months OR 2000 liters — whichever comes first"** rule the cousin wants customers to hear, and (b) it shows the warning-driven framing he uses ("אי החלפת הסנן בזמן תביא לירידה באיכות המים והסתברות חיידקים ואבנית"). Worth lifting into the generic filter-lifecycle content as well.

### 5. The site has a **`קודי_תקלה_של_תמי4` master error-code page** that the agent doesn't know exists

The page is a hub listing every Tami 4 error code and mapping each to the specific replacement part (cold sensor ₪109, power supply ₪140-189, etc.). The agent today handles Error 4 via the "תקלה 4" article but doesn't know about the master index. When a customer reports *any* other error code, the agent has nowhere to send them.

**Recommendation**: add to the routing layer or `get_shop_facts` enum a `tami4_error_codes` topic pointing at this URL. Pair it with the `תקלה_4_תמי_4` body content I extracted (which is the only one the scraper actually captured in full).

---

## Policy pages: what we have vs. what `facts.ts` says

Blunt truth: almost all the policy page bodies were **eaten by the JS boilerplate**, so I can't do a full fact-check of `CORE_POLICY_FACTS` against the live pages. What I CAN confirm from captured headings / links / embedded JS snippets:

| Fact topic | What `facts.ts` says today | What the scrape confirms | Gap |
|---|---|---|---|
| Shipping — free over ₪249 | ✅ Says free over ₪249 | ❓ Cannot confirm (body missing). BUT `domain.md` line 110 notes "לאישור סופי מול הקוסין — מקור בבדיקות שנערכו". | **Still unverified — ask cousin.** |
| Self-pickup free | ✅ Says "איסוף עצמי חינם מפתח תקווה/כפר סבא בתיאום מראש" | ✅ The scraped JS includes a literal `$('option[data-shipingname="SelfDelivery"]').html("איסוף עצמי חינם בתיאום מראש")` — confirms the cashier label exactly. | Facts match. |
| Shipping methods | Describes UPS pickup ₪25, courier ₪39, etc. | ✅ The `bit_YHBK` nav confirms "משלוח לנק איסוף או שליח הביתה", and the DOM labels confirm "משלוח עם שליח, נקודת איסוף או טכנאי להתקנה" and "משלוח לנקודות איסוף בפריסה ארצית". | Descriptive labels match; specific prices cannot be verified from scrape. |
| Contact phone numbers | 072-2358877, WhatsApp 055-9661561, self-pickup 054-4515652 (יעקב) | ✅ All three numbers appear in headers/footers. `שרותי_מעבדה_ותיקונים` explicitly lists "054-4515652" for technician consultation. | Facts match. |
| 1999 founding year | ✅ Says "מריטל היא חנות משפחתית לטיהור מים שפועלת מ-1999, מעל 25 שנה" | ✅ `Ru.json` Russian about-page says "Мериталь работает с 1999 года"; `בית.json` heading says "שרות ונסיון של 25 שנה"; older `בית_YHBK.json` heading says "שרות ונסיון של 20 שנה" (outdated variant). | Current page says "25 שנה", older variant says "20 שנה" — probably an old A/B template. No conflict with facts.ts. |
| Store address (ספיר 38 פתח תקווה) | ✅ | ❓ Not directly in scrape but not contradicted. | Unverified. |
| **Warranty: 12 mo main, 3 mo filters+UV, only valid with authorized installation** | ✅ | ❌ The `warranty.json` page body was not captured (only the form headings). This critical warranty wording is NOT confirmed in the scrape — it should be verified before we tell a customer. | **This is the most important policy fact to re-verify with the cousin.** It doesn't appear to be pulled from a public /page/warranty URL — it may be from a PDF or from a conversation. |
| Returns: via form, 1 coupon per order | ✅ | ✅ `ביטול_עסקה` page confirms the form ("טופס בקשת ביטול עסקה") exists. | No conflict. |

**Bottom line**: the agent's current policy facts look plausible and nothing directly contradicts them, but the **warranty details specifically are not traceable to any public page**. We need the cousin to send us the warranty text in writing, or we need to scrape `/page/warranty` with a higher char cap.

---

## New topics that should be added to `shop_facts` / `get_shop_facts` tool enum

Based on pages that exist on the site and that the agent has no current knowledge of:

| Proposed key | Hebrew title | Source URL | Why |
|---|---|---|---|
| `amiad_oring_leak_fix` | גומיה לפילטר עמיעד — תיקון נזילה | `/page/גומיה_לפילטר_עמיעד` | Classic "don't sell them a new filter, sell them a ₪45 gasket" moment. |
| `ro_low_pressure_diagnostic` | זרם חלש באוסמוזה — אבחון מיכל אגירה | `/page/זרם_חלש_אוסמוזה_הפוכה` | Has a real two-state diagnostic the current `troubleshooting.md` is missing. |
| `tami4_error_codes_hub` | קודי תקלה של תמי 4 — מדריך מלא | `/page/קודי_תקלה_של_תמי4` | Master error code hub. |
| `tami4_repair_diy_index` | תיקון תמי 4 — עשה זאת בעצמך | `/page/תיקון_מכשיר_תמי_4` | Index of DIY repair guides. |
| `compact_bar_error_codes` | תקלות במיני בר קומפקט — מיפוי קוד שגיאה | `/page/תקלות_במיני_בר_קומפקט...` | Separate error-code map for Compact Bar. |
| `sanyo_aqua_beep` | איך להפסיק את הצפצוף בבר Sanyo aqua bar | `/page/פתרון_בעיות_ותקלות_למיני_בר` | Specific annoying-noise complaint with a known fix. |
| `replacement_filters_matcher` | מצאו את הפילטר המתאים למערכת שלכם | `/page/מציאת_פילטר_מים_להחלפה` | Brand-by-brand filter-matcher, valuable as a starting point for "איזה פילטר שלי". |
| `system_matcher_questionnaire` | שאלון התאמת מערכת טיהור | `/page/שאלון_התאמת_מערכת_טיהור_מים` | 3-option quiz — "primary / under-sink / under-sink with hot-cold". Good starting point for undecided customers. |
| `new_home_buyer_guide` | מדריך הבית החדש | `/page/מדריך_הבית_החדש__הדרך_שלכם_למים_נקיים_ובריאים` | 7-section comprehensive guide — use as the fallback for "I just moved in, what should I buy?". |
| `referral_program` | חברים מרוויחים (cashback) | `/page/חבר_מביא_חבר` | A loyalty program the agent doesn't know about — if a customer asks about discounts or sharing, point here. |
| `lab_and_repair_services` | שירות מקצועי ותיקונים | `/page/שרותי_מעבדה_ותיקונים` | "חייגו למוקד 054-4515652 להתייעצות חינם" — the technician's direct line for consultations. |
| `trust_certification` | תו אמון הציבור | `/page/אמון-הציבור` | 05.07.2010 certification — nice-to-mention when a customer questions legitimacy. |
| `accessibility_statement` | הצהרת נגישות | `/page/הצהרת_נגישות` | Required in Israel; currently not in facts. |
| `privacy_policy` | מדיניות פרטיות | `/page/מדיניות_פרטיות` | 29 headings (GDPR-ish structure), worth indexing for legal questions. |
| `tos_general` | תקנון | `/page/תקנון` | Currently missing. |

---

## The cousin's voice — what I could glean

Since only two pages had captured body text, my voice sample is very small. Everything below is based on direct text from `תקלה_4_תמי_4`, `שאלון_התאמת_מערכת_טיהור_מים`, and the `החלפת_סנן_בבר_מים_אלקטרה_בר_דגם_ECP1000` body paragraph, PLUS the clean headings across all 103 pages. Only **direct quotes** below.

### Direct quotes (use as voice training material)

1. *"כל פעולה של פירוק ותיקון מכשיר חשמלי היא באחריות המשתמש בלבד. במקרה של ספק, מומלץ להזמין שירות רשמי."*
   — from `תקלה 4`. Cautious, CYA framing. Notice "באחריות המשתמש בלבד" — he's protective of himself and of the customer.

2. *"לפני שנכנסים להגדרות טכניות, מומלץ לבצע מספר בדיקות פשוטות שעשויות לפתור את הבעיה"*
   — from `תקלה 4`. Classic "do the cheap thing first" pattern. Uses "מומלץ" a lot (not "חייב" / "צריך"). Polite, not directive.

3. *"כמה שאלות קצרות – ונמצא יחד את הפתרון המושלם לבית שלכם."*
   — from `שאלון_התאמת`. Note "נמצא יחד" — *"we'll find together"*. First-person plural. Collaborative framing, not "fill out this form".

4. *"חשוב מאוד להחליף את הסנן בזמן ובכל 6-12 חודשים או 2000 ליטרים הקרוב מביניהם... אי החלפת הסנן בזמן תביא לירידה באיכות המים והסתברות חידקיים ואבנית."*
   — from `ECP1000`. Notice the **warning-driven framing**: he tells you the consequence of not doing it, not just the instruction. Also note "חידקיים" (misspelled; should be "חיידקים") — real voice, not edited marketing copy.

5. *"יש לכם שאלות? מוזמנים להשאיר תגובה ונענה בהקדם, או צרו איתנו קשר"*
   — shows up in multiple guide pages as a closer. Stock phrase. Use it verbatim when closing a troubleshooting response: **"מוזמנים להשאיר תגובה ונענה בהקדם"** is his preferred "we'll get back to you" framing.

6. *"מעדיפים להזמין איש מקצוע? הטכנאי שלנו ישמחו לתת שרות."*
   — from `הוראות_שימוש`. The escalation language. Uses "הטכנאי שלנו" (possessive, warm) and "ישמחו" (genuine, not formal). This is how the agent should escalate: not "אני לא יכול לעזור", but *"מעדיפים שטכנאי שלנו יבדוק את זה? בשמחה."*

### Two-sentence voice summary

The cousin writes like a careful, slightly protective senior technician: he frames fixes as collaborative ("נמצא יחד", "הטכנאי שלנו ישמחו"), leads with the cheapest check first, and always ends a guide with a soft escalation offer instead of a cold call-to-action. His written tone is warning-aware but never scary — the typical pattern is "do X, and if it doesn't work, Y; if still not, call us" rather than a blanket "call us".

---

## Installation guides that exist per product family (the agent should know)

This table is the short version of `installation-guides.yaml`. Use it for router / tool grounding:

| Product family | Install guide | Replacement / maintenance guide |
|---|---|---|
| RO — generic | `install_ro_generic` (7 steps) | — |
| RO — Aquaphor Morion RO-101S | `install_aquaphor_morion_ro_101s` (video) | — |
| RO — Aquaphor RO-312S | `install_aquaphor_ro_312s` (video) | `maintain_ro_312s_pro` |
| RO — Aquaphor RO-70S | `install_aquaphor_ro_70s` (4 steps) | `maintain_aquaphor_ro_70s` |
| RO — Aquaphor OSMO Pro | `install_aquaphor_osmo_pro` (4 steps) | `maintain_osmo_pro` |
| RO — Aquaphor Crystal A | `install_aquaphor_crystal_a` (5 steps) | same page |
| RO — Everpure H-104 | `install_everpure_h104` | same page |
| RO — QUICK 7000 | — | `maintain_quick_7000` (4 steps) |
| Under-sink 2-stage | `install_undersink_2stage` | `install_undersink_replace_filters_generic` (the RICHEST guide — 29 headings) |
| Counter-top ("שיש") | `install_system_on_counter` | — |
| Noga Water / M9 | `install_noga_water_m9` (3 steps) | — |
| Mini bar generic | `install_minibar_generic` (5 steps) | — |
| Mini bar Compact | — | `replace_compact_minibar_filter` |
| Electra Bar ECP1000 | — | `replace_electra_bar_ecp1000` (has full body!) |
| SpiritBar Touch | — | `replace_spiritbar_touch_set` |
| Line filter (mini bar / fridge / under-sink) | `connect_line_filter` | `replace_line_filter_minibar` |
| Tami 4 — self install | `install_tami4_self` | — |
| Tami 4 — filter bypass (save money) | `install_tami4_replacement_filter_bypass` | — |
| Tami 4 — undersink | — | `replace_tami4_undersink_carbon_filter`, `replace_tami4_uv_undersink` |
| Tami 4 — internal filter | — | `replace_tami4_internal_filter` |
| Tami 4 — UV lamp | — | `replace_tami4_uv_lamp` |
| Tami 4 — cold sensor | — | `replace_tami4_edge_cold_sensor` |
| Tami 4 — hot tank | — | `replace_tami4_primo_hot_tank` |
| Tami 4 — spout | — | `replace_tami4_primo_spout`, `replace_tami4_family_spout`, `replace_tami4_family_tray` |
| Tami 4 — general repair | — | `tami4_repair_diy_index`, `tami4_renovation` |
| Amiad Sapir Alpha | `install_sapir_alpha` | same page |
| Amiad Sapir Compact / Mini-Sapir | — | `replace_amiad_sapir_compact` |
| Amiad — O-ring leak fix | — | `amiad_oring_leak_fix` (key! — cheap fix) |
| Home entrance scale filter | — | `replace_home_entrance_scale_filter` |

---

## Recommendations for prompt injection

1. **Add `installation-guides.yaml` to the knowledge loader** so the agent's tools can query it by product family. When a customer asks "איך מתקינים X", the tool should return: (a) the Hebrew title, (b) the outline, (c) the URL. The agent then replies in Hebrew with a short summary and the URL — it should NOT try to reproduce the steps verbatim because, for 101/103 pages, the body text doesn't exist in our index.

2. **Add `troubleshooting-expanded.md` as a supplementary source** for the troubleshooting tool. The existing `troubleshooting.md` stays as the primary (it has the full diagnostic prose); the expanded file adds error-code references, the RO low-pressure diagnostic, the Amiad O-ring tip, and the full Error 4 write-up that replaces the placeholder in `troubleshooting_no_hot_water` (currently the bot has no real Error 4 content).

3. **Re-scrape** `/page/warranty`, `/page/תקנון`, `/page/משלוחים`, `/page/ביטול_עסקה`, `/page/מדיניות_פרטיות` with a higher text cap (80 000+) or with `<script>`/`<style>` stripping. These five pages are the policy source of truth and right now we're flying blind on them. Until that's done, the `warranty` fact in `facts.ts` should be flagged as "unverified — please re-confirm with cousin".

4. **Update `get_shop_facts` tool enum** with the new topic keys from the "New topics" section above, especially `amiad_oring_leak_fix`, `ro_low_pressure_diagnostic`, and `tami4_error_codes_hub`. These are three missing knowledge gaps the cousin has already written public pages for.

5. **Voice training**: feed the 6 direct quotes in the "Voice summary" section into `tone-examples.yaml` and/or into the system prompt as exemplars. Specifically:
   - *"מומלץ לבצע מספר בדיקות פשוטות"* → low-cost-first framing
   - *"נמצא יחד את הפתרון"* → collaborative, first-person plural
   - *"מוזמנים להשאיר תגובה ונענה בהקדם"* → soft close
   - *"הטכנאי שלנו ישמחו לתת שרות"* → warm escalation
   - *"כל פעולה של פירוק... באחריות המשתמש בלבד"* → safety disclaimer style

---

## Pages that are low-value / duplicates (deprioritize)

These pages can be safely skipped by any future re-scrape or knowledge pipeline:

### Zero-content transactional (11 pages)
- `BIT`, `BitResent`, `Boxit`, `Boxit-Done`, `Boxit-Error`, `CancelOrder`, `OrderClosed`, `Orders`, `Payment`, `bitpaymentdone`, `bitpaymentfailed`
- Pure checkout / post-order flow pages. Zero customer-question value.

### Empty / broken pages (3 pages)
- `שאלות_נפוצות` — 0 real headings, body lost. **CRITICAL LOSS** — this is the official FAQ page and we have nothing from it. Must re-scrape.
- `בדיקות` — 0 headings captured, purpose unknown.
- `מוצרים_נלווים` — 0 headings.
- `התאמת_פילטר_למערכת_טיהור_מים` (the slug at `/page/התאמת_פילטר...`) — 0 headings, likely replaced by `מציאת_פילטר_מים_להחלפה`.

### Near-duplicates (3 pairs)
- `בית` ("25 שנה" variant) and `בית_YHBK` ("20 שנה" variant) — same home page, older and newer versions. Keep `בית`, drop `בית_YHBK`.
- `למה_צריך_לשתות_מים` and `חשיבות_שתיית_מים_בקיץ` — both SEO-ish blog articles, minimal unique content. Low priority.
- `טיהור מים למה זה חשוב` and `מריטל_-_טיהור_מים_-_טיהור_פילטר_מים_-_סוגי_מערכות` — both are general intros to water filtration, overlap heavily with `domain.md` that we already have. Skip.

### Thin blog articles (5 pages)
- `בלוג`, `חשיבות_שתיית_מים_בקיץ`, `למה צריך לשתות מים`, `טיהור מים למה זה חשוב`, `התקנת_מערכת_מים` (this last one's "body" is actually generic autumn/winter blog promos — likely a stale template).
- Content overlaps with what's already in `domain.md`. No unique insights for the agent.

### Feedback pages (2 pages)
- `Feedback`, `feedback2` — both just say "המשוב התקבל / תודה רבה, מריטל". Zero content value.

### Russian page (1)
- `Ru` — Russian-language about page. Nice-to-have for Russian-speaking customers but we don't currently support Russian routing, so deprioritize until Phase 7+.

**After deprioritizing these ~25 pages, we have ~78 pages of real substance — and ~46 of those are installation/replacement guides that I've indexed in `installation-guides.yaml`.**
