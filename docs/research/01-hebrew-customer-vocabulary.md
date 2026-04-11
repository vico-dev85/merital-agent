# Hebrew Customer Vocabulary Research — Merital Bot

**Purpose**: Map how real Israeli customers talk about water filtration products so the Merital RAG bot can match customer messages to catalog products. Built from field research on Israeli forums (Tapuz, HaSolidit, Jeepolog, HT Mag, Carsforum, Prog), Q&A sites (Midrag, Doctors.co.il, Zap reviews), review sites (mylist, poenta, smartcut, mishtalemli, kamaze, Finder), and brand pages (Tami4, Amiad, Mei Eden, Electra Bar, Aquaphor, Brita, Noga, KalyxX).

**Source type note**: WebFetch was blocked in this research session, so snippets below come from search-result summaries. Where a quote is verbatim from a forum title or result snippet it is marked with a leading `"`. Paraphrases are unmarked. Do NOT treat anything here as a direct word-for-word quote unless the `"` marker is present.

---

## 1. Category Synonym Map

One of the top retrieval bugs at merital.co.il is that customers blur category boundaries. In particular:

- **"מיני בר" and "בר מים"** are used interchangeably by many customers, but in Hebrew retail:
  - `בר מים` = the full floor-standing dispenser (Tami4 Primo, Mei Eden tower models).
  - `מיני בר` = countertop version (Pauza Mini, Noga, Klearbar, Eco Ora — these are the main units, not accessories).
  - The industry has blurred this: Tami4 Edge and Pauza Mini are marketed as both "בר מים" and "מיני בר" on their own product pages. Customers treat them as synonyms.
  - **Router rule**: treat `מיני בר`, `בר מים`, `מתקן מים`, `מטהר מים` as one category space; do not route "mini bar" to accessories like `כני מיני בר` (mini bar stands) unless the user also says `כן` / `מעמד` / `עגלה`.

- **"מתקן מים"** is the Mei Eden-preferred umbrella term and also appears in many marketplace category pages (Zap uses `h-water` and `h-watercleaner`). Very common customer phrasing.

- **"מטהר מים"** leans toward systems with active purification (UV, RO, multi-stage) rather than a simple filter. Customers use it loosely though.

| Canonical category | Most common customer terms (most → least common) | English | Notes |
|---|---|---|---|
| Countertop hot-cold dispenser | מיני בר, מיני-בר, בר מים, בר מים שולחני, מתקן מים שולחני, מתקן מים קומפקטי | mini bar / countertop water dispenser | See blur note above. "שולחני" = tabletop, often used to disambiguate from floor-standing |
| Floor-standing hot-cold dispenser | בר מים, מתקן מים, מתקן מים עומד, בר מים מלא, בר מים עומד | full-size water bar | Often Tami4 Primo, Mei Eden older towers |
| Shabbat-compliant dispenser | בר מים לשבת, מיני בר לשבת, בר מים שומר שבת, בר מים כשר לשבת, בר שבת, דגם שבת | kosher-for-Shabbat water bar | Big sub-segment in Israel — religious customers ALWAYS add `לשבת`. Zomet Institute certification (`אישור מכון צומת`) matters to them |
| Under-sink water bar / system | בר מים תת כיורי, מערכת תת כיורית, תת-כיורי, מתחת לכיור, בר תת כיורי, ברז משולב | under-sink water system | Also search term `tami4tap`, `electra under sink` |
| Reverse osmosis system | מערכת אוסמוזה הפוכה, אוסמוזה הפוכה, אוסמוזה, RO, מערכת RO, מערכת סינון רב שלבית, מערכת 5 שלבים, מערכת 6 שלבים | reverse osmosis (RO) | Customers specify stages: `5 שלבים` / `6 שלבים`. `7 שלבים` appears less often. "מינרלייזר" = the re-mineralizer sub-stage |
| Whole-home (main inlet) filter | מסנן דירתי, מסנן מים דירתי, פילטר דירתי, מסנן ראשי, פילטר ראשי, פילטר לבית, פילטר לכניסה לדירה, מסנן מים ביתי, מסנן כניסה | whole-home / main-line filter | The HaSolidit and Jeepolog forums consistently use `בכניסה הראשית לדירה` |
| Scale-prevention filter | מסנן אבנית, פילטר אבנית, מונע אבנית, מערכת להפחתת אבנית, פתרון אבנית, מסנן נגד אבנית | anti-scale / scale inhibitor | Often confused with softeners. See §Siliphos controversy |
| Water softener (ion exchange) | מרכך מים, מערכת ריכוך מים, מרכך מים ביתי, מרכך מלח | water softener | Distinct from anti-scale filters — uses salt. Customers often don't know the difference |
| Sediment filter | מסנן משקעים, מסנן חול, מסנן חלודה, מסנן מכני, פילטר 5 מיקרון, פילטר 1 מיקרון | sediment / mechanical filter | Micron rating heavily used: `1 מיקרון`, `0.5 מיקרון`, `5 מיקרון` |
| Carbon filter | מסנן פחם, פילטר פחם, פחם פעיל, מסנן פחם פעיל | carbon / activated carbon filter | Often requested for chlorine / taste issues |
| Under-sink purifier (non-RO) | מטהר מים תת כיורי, פילטר תת כיורי, מסנן תת כיורי, מערכת סינון תת כיורית | under-sink purifier | Distinct from under-sink water bar (no hot/cold, just filtration) |
| Pitcher filter | קנקן סינון, קנקן בריטה, קנקן מים, קנקן פילטר, קנקן לסינון מים | filter pitcher | BRITA, Dafi. Common low-budget entry point |
| Replacement filter cartridge | פילטר חלופי, מסנן חלופי, מחסנית פילטר, מחסנית סינון, סנן להחלפה, מסנן תואם, פילטר תואם, סנן פנימי | replacement cartridge | `תואם` = "compatible" / aftermarket — huge keyword, Merital sells many `תואם תמי 4` SKUs |
| UV sterilizer / lamp | נורת UV, מנורת UV, נורת אולטרה סגול, חיטוי UV, מטהר UV, נורה אולטרה סגולה | UV lamp / sterilizer | Usually a component inside a bar or purifier, replaced annually |
| Shower filter | פילטר למקלחת, מסנן למקלחת, מסנן ראש מקלחת, מקלחת עם סינון | shower filter | Smaller category but real — Tapuz thread confirms customer interest |
| Mineralizer / re-mineralizer | מינרלייזר, מחסנית מינרלים, סנן מינרלים, שלב מינרלים | mineralizer cartridge | RO post-stage component |
| Fluoride removal filter | מסנן פלואור, פילטר פלואור, מסנן פלואוריד, מסיר פלואור, מסנן אלומינה | fluoride filter | Niche but passionate; often requested with RO |
| Anti-scale magnetic/electronic (no-maintenance) | מונע אבנית אלקטרוני, מונע אבנית מגנטי, KalyxX, IPS, מערכת להפחתת אבנית ללא תחזוקה | magnetic / vortex anti-scale | Marketed as "no cartridges", "no chemicals" |

---

## 2. Brand Name Variants

Brand confusion is a top source of retrieval misses. Israeli customers frequently mix Hebrew phonetic spellings, English brand names, and abbreviated/slang forms in the same sentence.

| Canonical brand | Hebrew variants seen | English variants | Common misspellings / slang | Category |
|---|---|---|---|---|
| Strauss Water Tami4 | תמי 4, תמי4, תמי פור, טמי 4, טמי4, תמי-4, תמי ארבע | Tami4, Tami 4, TAMI4, Tami-4 | "תמי" alone (just "Tami"), "המתקן של תמי", "המכשיר של תמי" | Water bars (brand = category for many customers) |
| Strauss Water parent brand | שטראוס מים, שטראוס | Strauss Water | Usually reached via Tami4 | Parent company |
| Tami4 Primo model | פרימו, תמי 4 פרימו, Primo | Primo | — | Floor-standing bar |
| Tami4 Edge model | אדג', Edge, תמי 4 אדג', Edge+, אדג' פלוס | Edge, Edge+ | — | Compact countertop |
| Tami4 Family model | פמלי, family, תמי 4 פמלי | Family | — | Mid-size bar |
| Tami4 Bubble Bar | באבל בר, בועות, בר מים מוגזים | Bubble Bar | — | Sparkling water bar |
| Mei Eden | מי עדן, מיעדן, מיי עדן | Mei Eden, Mey Eden, Eden Waters | — | Water company + bars |
| Pauza (Mei Eden sub-brand) | פאוזה, פאוזה מיני, פאוזה מי עדן | Pauza, Pauza Mini, Pauza mini | — | Mini bar |
| Aquaphor | אקווה פור, אקוופור, אקואפור, אקווהפור, אקווה-פור | Aquaphor, AquaPhor, Aqua Phor | `אקווה פור` is Merital's own spelling | RO + filter systems (Merital stocks heavily) |
| Amiad | עמיעד, עמייעד | Amiad | — | Whole-home filters, scale |
| Amiad Sapir Alpha | ספיר אלפא, עמיעד ספיר, ספיר אלפא הכחול | Sapir Alpha | — | Popular scale filter |
| Amiad Alpha | אלפא, עמיעד אלפא | Alpha | — | Scale filter |
| Electra Bar | אלקטרה בר, אלקטרה, בר אלקטרה, אלקטרה תת כיורית | Electra Bar, Electra | — | Water bars |
| Noga | נוגה, נוגא, נוגה שבת, Noga, נוגה דיגיטלי, Noga ELZA, אלזה | Noga, NOGA, Noga Water | Noga Shabbat ≡ `נוגה שבת` | Mini bars, Shabbat models |
| BRITA | בריטה, ברייטה, בריתה | BRITA, Brita | — | Pitcher filters |
| BRITA Maxtra Pro | מקסטרה, מקסטרה פרו, maxtra | Maxtra, Maxtra Pro, Maxtra+ | — | Pitcher cartridge |
| BRITA Marella | מארלה, מרלה | Marella | — | Pitcher model |
| Dafi | דאפי, דפי | Dafi | — | Pitcher filters (BRITA alt) |
| 3M | 3M, 3 אמ, תרי אמ, 3M אקווה פור | 3M, 3M Aqua-Pure | — | Sediment + carbon cartridges |
| 3M HF10 | HF10, HF-10, 3M HF10, פילטר HF10 | HF10 | — | 0.5 micron cartridge |
| KalyxX / IPS | קליקס, קאליקס, קליקס IPS, IPS, מערכת IPS | KalyxX, IPS KalyxX, IPS BlueLine, KalyxX Active, Luigi, Mario | Models `לואיג'י`, `מריו` spelled phonetically | Magnetic/vortex scale prevention |
| Klearbar / ClearBarWater | מי בר צלולים, קלירבר, צלולים, צלול | Klearbar, Clear Bar Water | — | Mini bars + under-sink |
| Matrix (Mayanot HaChaim) | מטריקס, מעיינות החיים, מעיינות | Matrix | — | Mini bars + filters |
| Afikim | אפיקים, אפיקים מים, אפיקים סינון | Afikim Water | — | Water bars + filters |
| Gordon | גורדון, גורדון מערכות מים | Gordon | — | RO specialist |
| Quooker | קווקר, קוקר | Quooker | — | Premium instant-hot tap |
| Nyga / Niga | ניגא, ניגה | Nyga, Niga | Official 3M importer in IL | Filters |
| Eco Bar / Eco Ora | אקו בר, אקו אורה, ECO ORA | Eco Bar, Eco Ora | — | Mini bars |
| Filtershop | פילטרשופ | Filtershop | — | Retailer, often in queries |
| Merital own brand (ROP) | ROP, ROP DOMO, רופ | ROP, ROP 500, ROP DOMO 500 | `דומו` sometimes written `דומי` | RO systems |
| Siliphos (ingredient brand) | סיליפוס, סילגארד, סילגרד, סיליגארד, Silguard, Siliphos | Siliphos, Silguard, Siligard | Rebranded from Siliphos → Silguard after controversy | Anti-scale polyphosphate beads |

---

## 3. Top 20 Real Customer Questions

Curated from forum thread titles, Q&A page titles, and result-snippet paraphrases across Midrag Q&A, Tapuz, HaSolidit, HT Mag, Jeepolog, Doctors.co.il, Facebook group mentions, and review-site FAQs. Most are verbatim thread/question titles (marked `"`); some are paraphrases from snippets.

### Maintenance and replacement

1. "כל כמה זמן צריך להחליף מסנן בתמי 4?" — How often to replace the filter in Tami 4? *(Midrag, 65 plumbers answered)*
2. "כמה פעמים בשנה צריך להחליף מסנני מים?" — How many times a year to replace water filters? *(My-Water blog)*
3. "מתי להחליף את הפילטר במיני בר שלי?" / "איך אני יודע שהגיע הזמן להחליף את הפילטר?" — When should I replace the filter in my mini bar / how do I know the time has come? *(paraphrase from multiple FAQ pages)*
4. "תקלות תמי 4 אחרי החלפת פילטר – מה חשוב לבדוק?" — Tami 4 problems after filter replacement, what to check? *(watertechnician.co.il)*
5. "איזה פילטר תואם לתמי 4 אדג'/פרימו?" — Which compatible (aftermarket) filter fits Tami 4 Edge / Primo? *(paraphrase, very common on Merital's own site per product URLs)*

### Troubleshooting

6. "למה התמי 4 לא מוציא מים חמים?" — Why isn't my Tami 4 producing hot water? *(Midrag, 43 plumbers)*
7. "אין מים קרים בתמי 4 – מה הסיבה?" — No cold water from Tami 4 — what's the cause? *(Midrag, 56 plumbers)*
8. "תמי 4 נוזל - מאיפה להתחיל?" — My Tami 4 is leaking — where to start? *(Jeepolog forum)*
9. "תקלה בתמי 4 - נזילות מתחתית המכשיר" — Tami 4 problem — leaks from the bottom of the device *(HT Mag)*
10. "בעיה בתמי 4 - family" — Problem with Tami 4 Family *(HT Mag thread title)*

### Purchase decision and comparison

11. "מה ההבדל בין בר מים מסוננים לבר מים מינרליים?" — What's the difference between a filtered water bar and a mineral water bar? *(Smartcut, comparison article)*
12. "אלקטרה בר או תמי 4?" — Electra Bar or Tami 4? *(Midrag, 69 plumbers)*
13. "מי בר המים המומלץ? תמי 4 או פאוזה של מי עדן?" — Which water bar is recommended — Tami 4 or Mei Eden's Pauza? *(Smartcut)*
14. "שישיות או בר מים?" — Bottle six-packs or a water bar? *(HaSolidit forum)*
15. "בר מים תת-כיורי של אלקטרה - שווה?" — Is Electra's under-sink water bar worth it? *(Mishtalemli article)*

### Health and water quality

16. "האם אוסמוזה הפוכה מסנן סיליפוס?" — Does reverse osmosis filter out siliphos? *(Tapuz)*
17. "סיליפוס מסוכן?" — Is siliphos dangerous? *(Tapuz)*
18. "האם יש דרך להוציא אבנית, כלור ופלואור ממי שתיה?" — Is there a way to remove scale, chlorine and fluoride from drinking water? *(Doctors.co.il forum)*
19. "יש פילטר שמסנן פלואור?" / "איך אני מסיר פלואוריד מהמים?" — Is there a filter that removes fluoride / how do I remove fluoride from water? *(paraphrase from Gordon, New Horizon, Amazon result titles)*
20. "פילטר מים דירתי - כדאי?" — Is a whole-home water filter worth it? *(HT Mag thread)*

### Bonus (often asked, 21-25)

21. "האם מומלץ להתקין מסנן אבנית בדוד שמש?" — Is it recommended to install a scale filter on the solar water heater? *(Midrag, 50 technicians)*
22. "המלצה על פילטר מים בכניסה הראשית לדירה" — Recommendation for a water filter at the main entrance of the apartment *(Jeepolog)*
23. "מסנן מים 3M מול תמי 4" — 3M water filter vs Tami 4 *(Tapuz)*
24. "מחפש המלצה על מסנן פחם לברז מים ראשי בכניסה לדירה" — Looking for a recommendation for a carbon filter at the main water inlet *(HaSolidit)*
25. "סינון מים ע"י בריטה - שווה משהו?" — Water filtration via BRITA — is it worth anything? *(Tapuz)*

---

## 4. Pain Points and Complaints

Grouped by theme with the specific customer language used.

### 4.1 Cost of ongoing replacement
- Customers complain that original Tami 4 replacement filters are expensive, which drives a big `תואם` (compatible / aftermarket) market — Merital's own core category.
- "חלקי החלפה יקרים מאוד" — "replacement parts are very expensive" (Electra Bar complaint seen on mishtalemli).
- Low-income customers cite this as the reason to stay with BRITA pitchers.
- Ongoing monthly subscription vs buy outright: active debate. Pauza is 89₪/month rental, Tami4 Primo is ~101₪/month over 3 years as buy-out.

### 4.2 Leaks and device failures
- `נזילות מתחתית המכשיר` (leaks from bottom of device) — common Tami 4 complaint, root causes:
  - Cracked sealing gaskets inside pipes, scale buildup cracking seals.
  - Worn O-rings (4 of them typically).
  - Cold-water tank to UV lamp housing connection leaks.
  - Cracked UV lamp (internal).
- `מיכל מים חמים דולף` — leaking hot-water tank.

### 4.3 Heating / cooling failures
- "לא מוציא מים חמים" — doesn't produce hot water. Usually electric faucet (`ברז חשמלי`) or heating element (`גוף חימום`) failure.
- "לא מקרר" — not cooling. Causes: thermostat (`תרמוסטט`), gas leak (`חוסר גז`), or cooling sensor (`חיישן קירור`).
- Error codes `תקלה 2`, `תקלה 4` — customers ask about these by number.

### 4.4 Service quality complaints
- Electra Bar: "השירות גרוע מאוד, החלפות חברות תכופות" (very poor service, frequent company changes).
- Pauza: "אחד השירותים הגרועים שהכרתי" (one of the worst services I've encountered) — from forum comments.
- Tami 4 is generally seen as having better service but higher cost.

### 4.5 Reverse osmosis concerns
- **Water waste**: "75% מהמים נשפכים" (75% of the water is wasted). Major objection in HT Mag and cannabis-growing forum threads. Customers worry about this.
- **Mineral stripping**: customers ask if RO water is "too pure" and whether they need a re-mineralizer (`מינרלייזר`) stage.
- **Cost of maintenance**: 5 filters to change at different intervals confuses people.
- **Installation complexity**: needs plumbing work, storage tank under sink takes space.

### 4.6 Siliphos / scale controversy
- "סיליפוס מסוכן?" — Is siliphos dangerous? Recurring question.
- Concern: NSF standard for siliphos was revoked, no MSDS disclosure.
- Israeli Ministry of Health says it's safe and certified (`תו תקן`); critics disagree.
- Rebranding from `סיליפוס` to `סילגארד` (Silguard) is seen as suspicious by some consumers.
- Alternative terminology customers use: `ללא סיליפוס` (without siliphos), `ללא כימיקלים` (no chemicals), `פתרון טבעי לאבנית` (natural scale solution).

### 4.7 Installation hassles
- Under-sink systems: customers worry about space, plumbing, need for technician.
- Scale filters at main inlet: "האם אני יכול להתקין לבד?" (can I install it myself?) — common.
- Often confused about pipe diameter: `3/4 אינץ'` vs `1 אינץ'`.

### 4.8 Shabbat compliance anxieties
- Religious customers will ask specifically `האם יש אישור צומת?` (is there a Zomet certification?).
- Concerned about compressor cycle noise during Shabbat.
- Want to be SURE before purchase, will ask 2-3 times in one conversation.

### 4.9 Taste and smell
- "טעם של כלור" — chlorine taste.
- "המים מעוננים" / "מים עכורים אחרי התקנת פילטר" — cloudy water after new filter install (actually because filter wasn't rinsed before use — common miscommunication).
- "טעם לא נעים" — unpleasant taste, often a sign filter needs replacement.
- "ריח של ביוב" — sewer smell, drainage issue not filter.

### 4.10 Warranty confusion
- Warranty period unclear to many customers.
- Who pays for technician visit? Parts vs labor?
- Transfer of warranty when moving apartments.

---

## 5. Intent Expression Patterns

How customers signal intent in the first message. The router should key off these.

### 5.1 Browsing / researching (no purchase intent yet)
Soft, exploratory phrasing. Bot should educate, not push.
- "אני מחפש..." — I'm looking for...
- "אני רוצה להבין..." — I want to understand...
- "שאלה כללית" / "שאלה קטנה" — general / small question
- "רציתי לשאול..." — I wanted to ask...
- "מה זה..." — what is... (e.g., `מה זה סיליפוס?`)
- "מה ההבדל בין..." — what's the difference between...
- "איזה סוגים יש?" — what types exist?
- "האם כדאי...?" — is it worth it to...?

### 5.2 Purchase-ready
Direct, specific, uses product names or model numbers.
- "רוצה לקנות..." — I want to buy...
- "כמה עולה ה...?" — how much does the ... cost?
- "יש לכם את הדגם...?" — do you have model ...?
- "האם יש במלאי...?" — is the ... in stock?
- "איך אני מזמין?" — how do I order?
- "אני צריך להזמין..." — I need to order...
- "תמי 4 פרימו – כמה?" — Tami 4 Primo – how much? *(model name + price, the purchase-intent signature)*
- "מעוניין ב..." — interested in...
- "קניתי אצלכם פעם, צריך עוד אחד" — I bought from you before, need another one

### 5.3 Comparison shopping
- "מה ההבדל בין X ל-Y?" — what's the difference between X and Y?
- "איזה יותר טוב?" — which is better?
- "X או Y?" — X or Y? *(bare form, very common on Midrag)*
- "מה עדיף...?" — which is preferable?
- "האם X טוב יותר מ-Y?" — is X better than Y?
- "השוואה בין..." — comparison between...

### 5.4 Support / troubleshooting (existing owner)
Urgent tone, often single-sentence.
- "לא עובד לי ה..." — my ... isn't working
- "התקלקל..." — ... broke
- "יש תקלה ב..." — there's a problem with...
- "איך אני מחליף...?" — how do I replace...?
- "הבר שלי נוזל" — my bar is leaking
- "אין מים חמים" / "אין מים קרים" — no hot/cold water
- "תקלה 4" / "תקלה 2" — error 4 / error 2 *(numeric error codes)*
- "מה זה אומר כש...?" — what does it mean when...?
- "איך אני מאפס?" — how do I reset?
- "צריך טכנאי?" — do I need a technician?
- "דחוף" / "דחוף!" — urgent

### 5.5 Compatibility questions (very high volume for Merital)
These need special routing — they are lookup queries, not browsing.
- "פילטר תואם ל..." — compatible filter for... *(key phrase — Merital's aftermarket catalog)*
- "איזה פילטר מתאים ל...?" — which filter fits...?
- "האם הפילטר הזה מתאים ל...?" — does this filter fit...?
- "יש לי תמי 4 פמלי, איזה פילטר לקחת?" — I have Tami 4 Family, which filter should I take?
- "החלפה לתמי 4" — replacement for Tami 4
- "מסנן להחלפה" — replacement cartridge

### 5.6 Urgency / escalation signals
- "דחוף" (urgent) / "בהקדם" (ASAP) / "מיידי" (immediate) → hand off to human faster
- "כבר שעה" / "כבר יומיים" (already an hour / two days) → problem has been ongoing
- "אף אחד לא עונה לי" (nobody is answering me) → customer is frustrated
- Multiple `!!!` / ALL CAPS in Hebrew → escalation

### 5.7 Hebrew-English code-switching
Many customers mix languages, especially with brand and model names. Examples:
- "איזה Aquaphor כדאי?" — which Aquaphor is worth it?
- "יש לכם RO system?" — do you have an RO system?
- "הפילטר HF10 שלכם תואם?" — is your HF10 filter compatible?
- "תמי 4 Edge Plus" — Tami 4 Edge Plus *(model always in English)*

The embeddings model should tokenize both scripts; router keyword lists should include both Hebrew and English forms of every brand.

---

## 6. Actionable Recommendations for the Bot

### 6.1 Build a synonym dictionary as a first-class data file
Create `lib/merital/synonyms.ts` keyed by canonical category. At minimum:

```ts
{
  "water_bar_countertop": ["מיני בר", "מיני-בר", "בר מים שולחני", "בר מים", "מתקן מים", "מטהר מים"],
  "water_bar_floor": ["בר מים עומד", "בר מים מלא", "מתקן מים עומד"],
  "water_bar_shabbat": ["בר מים לשבת", "מיני בר לשבת", "בר מים כשר", "דגם שבת", "אישור צומת", "מכון צומת"],
  "ro_system": ["אוסמוזה הפוכה", "אוסמוזה", "מערכת RO", "RO", "מערכת 5 שלבים", "מערכת 6 שלבים", "מערכת סינון רב שלבית"],
  "scale_filter": ["מסנן אבנית", "פילטר אבנית", "מונע אבנית", "פתרון אבנית", "מים קשים"],
  "whole_home": ["מסנן דירתי", "פילטר דירתי", "מסנן ראשי", "פילטר בכניסה", "מסנן כניסה לדירה"],
  "replacement_cartridge": ["פילטר חלופי", "מסנן חלופי", "מחסנית", "סנן להחלפה", "פילטר תואם", "תואם"],
  ...
}
```

Use this for: (a) query expansion before embedding search, (b) rule-based routing, (c) filter facet generation.

### 6.2 Fix the mini-bar-vs-accessory collision up front
Hard rule in the router: if the query contains `מיני בר` or `בר מים` WITHOUT any of `כן`/`מעמד`/`עגלה`/`מגש`/`טפטוף`/`אביזר`, force the retrieval namespace to "main units" and exclude accessories. This is the single highest-ROI retrieval fix given the known bug described in the task.

### 6.3 Normalize brand-name queries before embedding
Run every incoming query through a brand-normalization pass that rewrites:
- `תמי 4`, `תמי4`, `תמי פור`, `טמי 4` → canonical `תמי 4`
- `אקווה פור`, `אקוופור`, `אקואפור` → canonical `Aquaphor` (Merital's own spelling)
- `קליקס`, `קאליקס`, `IPS` → `KalyxX`
- `סיליפוס`, `סילגארד`, `סילגרד`, `סיליגארד` → both kept (it's a genuine debate)
- `עמיעד`, `עמייעד` → `עמיעד`
- `פאוזה` → `Pauza / פאוזה`

Do this BEFORE embedding. Otherwise `תמי פור` and `Tami4` will land in different neighborhoods of the embedding space.

### 6.4 Treat compatibility queries as a distinct intent
`פילטר תואם`, `מתאים ל`, `החלפה ל` queries need a different retrieval strategy: they must return the specific replacement cartridge SKU for the mentioned device, NOT the device itself. Consider adding a separate `compatible_with` metadata field on replacement cartridge products and routing compatibility queries to a facet-filter search, not pure vector search.

### 6.5 Handle Shabbat queries with extra care
Religious customers are a real and loyal segment in Israel. When a query contains `שבת`, `כשר`, `מכון צומת`, `אישור צומת`:
1. Filter results strictly to Shabbat-certified SKUs.
2. In the response, explicitly mention the Zomet certification status.
3. If no certified product matches, say so honestly and offer to hand off — do NOT suggest a non-certified alternative as if it were equivalent.

### 6.6 Build a troubleshooting mini-flow
Error codes (`תקלה 2`, `תקלה 4`), leaks (`נזילה`), heating/cooling failures are recurring enough that a small hardcoded FAQ table beats RAG here. Route these to a lookup, not to vector search. Escalate anything that says `דחוף` or mentions a technician visit straight to human.

### 6.7 Embed both Hebrew and English forms of the same product
For indexing: for every product, concatenate the Hebrew title, the English brand name, the model number, and 2-3 known synonyms into the embedding input. This closes the code-switching gap without inflating the catalog.

### 6.8 Don't invent specs
Consistent with CLAUDE.md hard rule: when the product description is thin (true for many merital.co.il pages — no labeled specs, no JSON-LD), the bot returns the product link and name but says `אין לי פרטים טכניים מלאים, אפשר להיכנס לדף המוצר או לדבר עם הנציג`. Never synthesize micron ratings, flow rates, or compatibility lists from thin air.

### 6.9 Router keyword lists — starter set

**Browsing**: `אני מחפש`, `רציתי לדעת`, `שאלה`, `מה זה`, `מה ההבדל`, `איזה סוגים`, `האם כדאי`, `להבין`

**Buying**: `רוצה לקנות`, `כמה עולה`, `להזמין`, `מעוניין`, `יש במלאי`, `במלאי`, `מחיר`, `עלות`

**Support**: `לא עובד`, `תקלה`, `נוזל`, `נזילה`, `התקלקל`, `צריך טכנאי`, `אין מים חמים`, `אין מים קרים`, `לא מחמם`, `לא מקרר`, `דחוף`

**Compatibility**: `תואם`, `מתאים ל`, `החלפה`, `חלופי`, `פילטר ל`, `מסנן ל`

**Comparison**: ` או `, `מה עדיף`, `יותר טוב`, `השוואה`, `מול`

### 6.10 Vocabulary gaps to confirm with the customer (cousin)
Before shipping v1, ask the cousin to validate:
1. What do HIS customers actually call the thing? He may have local slang the forums don't capture (e.g., repeat customers may invent nicknames for his store's house brand `ROP DOMO`).
2. Are there terms in Russian that the cousin hears often? (The store lists Russian as an alt language but the sitemap is Hebrew-only.)
3. What are HIS top 5 support questions? (Open question #2 in `docs/open-questions.md` — that list should override anything in this file where they conflict.)
4. Does the catalog tag products by brand consistently? If `Aquaphor` is sometimes `אקווה פור` in the DB and sometimes `Aquaphor`, normalize the catalog too, not just the query.

---

## Sources (representative subset)

Forums and real customer voices:
- [HaSolidit — "שישיות או בר מים"](https://www.hasolidit.com/kehila/threads/%D7%A9%D7%99%D7%A9%D7%99%D7%95%D7%AA-%D7%90%D7%95-%D7%91%D7%A8-%D7%9E%D7%99%D7%9D.5187/)
- [HaSolidit — main entrance carbon filter recommendation](https://www.hasolidit.com/kehila/threads/%D7%9E%D7%97%D7%A4%D7%A9-%D7%94%D7%9E%D7%9C%D7%A6%D7%94-%D7%A2%D7%9C-%D7%9E%D7%A1%D7%A0%D7%9F-%D7%A4%D7%97%D7%9D-%D7%9C%D7%91%D7%A8%D7%96-%D7%9E%D7%99%D7%9D-%D7%A8%D7%90%D7%A9%D7%99-%D7%91%D7%9B%D7%A0%D7%99%D7%A1%D7%94-%D7%9C%D7%93%D7%99%D7%A8%D7%94.17023/)
- [Jeepolog — "תמי 4 נוזל"](https://www.jeepolog.com/forums/showthread.php/115576-%D7%AA%D7%9E%D7%99-4-%D7%A0%D7%95%D7%96%D7%9C)
- [Jeepolog — apartment main-entrance filter](https://www.jeepolog.com/forums/showthread.php/100414)
- [Tapuz — "סיליפוס מסוכן?"](https://www.tapuz.co.il/threads/%D7%A1%D7%99%D7%9C%D7%99%D7%A4%D7%95%D7%A1-%D7%9E%D7%A1%D7%95%D7%9B%D7%9F.10997359/)
- [Tapuz — 3M vs Tami 4](https://www.tapuz.co.il/threads/%D7%9E%D7%A1%D7%A0%D7%9F-%D7%9E%D7%99%D7%9D-3m-%D7%9E%D7%95%D7%9C-%D7%AA%D7%9E%D7%99-4.11612611/)
- [Tapuz — BRITA filtration discussion](https://www.tapuz.co.il/threads/%D7%A1%D7%99%D7%A0%D7%95%D7%9F-%D7%9E%D7%99%D7%9D-%D7%A2-%D7%99-%D7%91%D7%A8%D7%99%D7%98%D7%94-%D7%A9%D7%95%D7%95%D7%94-%D7%9E%D7%A9%D7%94%D7%95.14938861/)
- [HT Mag — Tami 4 leaks from bottom](https://htmag.co.il/phpbb/viewtopic.php?t=277443)
- [HT Mag — is a whole-home filter worth it](https://htmag.co.il/phpbb/viewtopic.php?t=362978)
- [Carsforum — Amiad anti-scale kit, really effective?](https://carsforum.co.il/topic/369764)
- [Carsforum — scale filter recommendations](https://carsforum.co.il/topic/741603)
- [Prog (Haredi forum) — Pauza / Mei Eden discussion](https://www.prog.co.il/threads/%D7%91%D7%A8-%D7%9E%D7%99%D7%9D-%D7%A9%D7%9C-%D7%A4%D7%90%D7%95%D7%96%D7%94.764139/)
- [Doctors.co.il — scale, chlorine, fluoride removal question](https://www.doctors.co.il/forum-1282/message-32174/)

Q&A sites:
- [Midrag — Tami 4 filter replacement frequency](https://www.midrag.co.il/Expanel/Question/1560)
- [Midrag — Electra Bar vs Tami 4](https://www.midrag.co.il/Expanel/Question/1875)
- [Midrag — Tami 4 no hot water](https://www.midrag.co.il/Expanel/Question/1485)
- [Midrag — Tami 4 no cold water](https://www.midrag.co.il/Expanel/Question/1827)
- [Midrag — scale filter on solar heater](https://www.midrag.co.il/Expanel/Question/78)
- [Midrag — apartment water filter info](https://www.midrag.co.il/content/tip/7260)

Review / comparison sites:
- [Smartcut — Tami 4 vs Pauza](https://www.smartcut.co.il/tami4-or-pauza-water/)
- [Smartcut — mini water bar guide](https://www.smartcut.co.il/mini-water-bar/)
- [Smartcut — mineral vs filtered water bar](https://www.smartcut.co.il/mineral-water-bar-or-filtered-water-bar/)
- [Poenta — 2026 water bar buyers' guide](https://www.poenta.co.il/article/water-devices-comparison/)
- [Mishtalemli — Electra under-sink review](https://www.mishtalemli.co.il/electra-under-sink-water-bar/)
- [Mishtalemli — Pauza / Mei Eden review](https://www.mishtalemli.co.il/pause-from-my-eden-opinion-and-review/)
- [Kamaze — water bar 2026 guide](https://www.kamaze.co.il/health/reviews/14869/water-bar/water-bar)
- [Mylist — mini bar rankings](https://www.mylist.co.il/%D7%93%D7%99%D7%A8%D7%95%D7%92%D7%99%D7%9D/%D7%91%D7%A8-%D7%9E%D7%99%D7%9D/)
- [Finder — 2026 filter reviews](https://www.finder.co.il/reviews/%D7%9E%D7%A1%D7%A0%D7%9F-%D7%9E%D7%99%D7%9D/)

Brand and reference:
- [Tami 4 — official Q&A](https://www.tami4.co.il/qna)
- [Tami 4 — bar comparison](https://www.tami4.co.il/bar-compare)
- [Amiad — home filters](https://www.amiadhomefilters.com/)
- [Amiad — FAQ page](https://www.amiadhomefilters.com/faq/)
- [Amiad — Siliphos/Silguard page](https://www.amiadhomefilters.com/our-products/siliphos/)
- [Aquaphor Israel — category on Merital](https://www.merital.co.il/c/Aquaphor)
- [KalyxX — EKS water systems](https://eks.co.il/water-systems/kalyxx-ips-water-improvement-system/)
- [Zomet Institute — mini bar kosher certification](https://zomet.org.il/product/%D7%9E%D7%99%D7%A0%D7%99%D7%91%D7%A8/)
- [Siliphos safety on Tipa Tech](https://www.tipatech.co.il/%D7%A1%D7%99%D7%9C%D7%99%D7%A4%D7%95%D7%A1-%D7%9E%D7%A1%D7%95%D7%9B%D7%9F-%D7%9C%D7%A9%D7%AA%D7%99%D7%99%D7%AA-%D7%90%D7%93%D7%9D/)
- [Tamhil — apartment filter without siliphos](https://tamhil.com/%D7%9E%D7%A1%D7%A0%D7%9F-%D7%90%D7%91%D7%A0%D7%99%D7%AA-%D7%9C%D7%9C%D7%90-%D7%A1%D7%99%D7%9C%D7%99%D7%A4%D7%95%D7%A1/)
- [Merital — Tami 4 error 4 troubleshooting page](https://www.merital.co.il/page/%D7%AA%D7%A7%D7%9C%D7%94_4_%D7%AA%D7%9E%D7%99_4_%D7%A4%D7%A8%D7%99%D7%9E%D7%95___%D7%A4%D7%9E%D7%9C%D7%99)
- [Merital — compatible filter install guide](https://www.merital.co.il/page/%D7%94%D7%AA%D7%A7%D7%A0%D7%AA_%D7%A4%D7%99%D7%9C%D7%98%D7%A8_%D7%97%D7%9C%D7%95%D7%A4%D7%99_%D7%9C%D7%AA%D7%9E%D7%99_4_%D7%9B%D7%95%D7%9C%D7%9C_%D7%9E%D7%A2%D7%A7%D7%A3_%D7%95%D7%A4%D7%99%D7%9C%D7%98%D7%A8)

---

*This research was compiled via ~18 WebSearch calls (WebFetch was denied). Snippets come from result summaries; direct forum quotes are marked with a leading `"`. Treat as vocabulary scaffolding — validate with the customer (open questions in `docs/open-questions.md`) before hardcoding any of these patterns into production.*
