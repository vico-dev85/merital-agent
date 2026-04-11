# Brand Landscape — Merital Bot Reference

**Purpose**: Deep reference on each water-filtration brand sold through merital.co.il so the RAG bot can answer compatibility, recommendation, and "what's the difference between X and Y" questions without hallucinating. Used as retrieval context for brand-level intents (pre-product-level retrieval).

**Scope**: This doc covers the ~10 brands that account for the bulk of Merital's catalog. For pitchers and commercial-only brands we stay shallow; for Tami 4 and Aquaphor (biggest customer-facing questions) we go deep.

**Source note**: Research was done via search-result snippets (WebFetch was mostly blocked during this session, so direct page-text quotes are limited). Where a fact came from a manufacturer spec page vs a forum vs an Israeli reseller, we mark it. Where info was thin, we say "unknown" rather than invent.

**Hebrew verbatim**: Hebrew terms appear as customers actually write them. Do not "correct" phonetic spellings — those are the exact strings we need to match.

---

## 1. Strauss Water — Tami 4 (תמי 4)

### Identity
- **Parent**: Strauss Water, subsidiary of Strauss Group (Israeli food/beverage conglomerate). Acquired Tami 4 in 2008.
- **Positioning**: The default, market-leading home water bar in Israel. "תמי" is effectively a generic word for "water bar" for many customers — like "Kleenex" in the US.
- **Business model**: Mostly **monthly subscription / rental** (service contract includes filter changes, tech visits) — not an outright-buy model. This matters: many Tami 4 customers DON'T own their device, they lease it. Merital's business is selling aftermarket (`תואם`) filters to people who want to skip the subscription or own their bar outright.
- **Customer service**: Generally seen as "expensive but good" vs Electra/Pauza. Forums say Strauss service is premium-priced.

### Model lineup (current, most → least common)

| Model | Type | Key distinguishers | Status |
|---|---|---|---|
| **Primo** (פרימו) | Floor-standing / large countertop | The "classic" full-size bar. Hot/cold/room-temp. Direct connection to water line. Has UV lamp + filter. Now has "Primo Connect" IoT variant. | Current |
| **Family** (פמילי / פמלי) | Mid-size countertop | Similar to Primo but more compact. Hot/cold/room. Has UV lamp + filter. | Current |
| **Family Touch** (פמילי טאצ') | Mid-size countertop | Family with touch panel instead of physical buttons. | Current |
| **Bubble Bar / Bubble X** (באבל בר / באבל X) | Countertop + sparkling | All Family features PLUS CO2 cylinder for sparkling water. Two modes: still and sparkling. | Current |
| **Edge** (אדג') | Compact countertop | Launched ~2020 per Strauss press release. ~20% smaller than Primo/Family. IoT-connected (WiFi, mobile app notifications). **Different internal filter architecture from Family/Primo — this is critical.** | Current, the flagship |
| **Edge+** (אדג' פלוס) | Compact countertop, premium | Edge with expanded feature set (exact differences vary by year — may include sparkling option as "Edge+ Bubble"). | Current |
| **Edge+ Bubble** | Edge+ with sparkling | The Edge-line answer to Bubble Bar — combines small footprint + CO2 carbonation. | Current |
| **tami4tap** | Under-sink (no visible bar) | Filter + hot/cold system that lives under the counter and dispenses through a dedicated faucet at the sink. Different form factor entirely. | Current |
| **tami4amiad** | Whole-home co-brand | Strauss × Amiad collaboration on a whole-home filter product. Not a water bar. | Current |
| **tami4mini** | Small footprint | Compact hot/cold unit. Recent addition to the lineup. | Current |
| **tami4shabbat** | Shabbat-certified | Launched 2024-2025. Has the LARGEST hot-water tank in the Tami 4 line: ~6.5L (~40 cups), designed to dispense throughout Shabbat without boiling. Has mechanical lever mode for Shabbat + certified by Institute for Science and Halacha / Zomet-equivalent. | Current |
| **Basic / Classic** (בייסיק / קלאסיק) | Entry level | Customers use these names but they're not clearly current Strauss SKUs. Most likely these are customer slang for older/discontinued Family models, OR for the entry-level option in the current catalog. **Bot should treat as "please clarify which model"** rather than guess. | Ambiguous |

### The most important compatibility rule the bot must know

**Tami 4 Edge uses a DIFFERENT internal filter cartridge shape than Family / Primo / Bubble Bar / Family Touch.**

- Filters marketed as "תואם תמי 4 פמילי / פרימו / באבל בר / טאצ'" DO NOT fit Edge.
- Edge has its own filter (Strauss calls it MAZE — sometimes "MAZE 2.0" or just "מייז"). The Edge MAZE filter is a different physical shape.
- Source: multiple Israeli aftermarket filter retailers (iip.co.il, filteroutlet.co.il, menahem-water-eilat.com) explicitly list their "Primo/Family/Bubble/Touch compatible" filter and note separately that it is NOT for Edge — "הפילטר של סמארט פילטר שמתאים למכשירי התמי 4 הקיימים (Family, Primo, Bubble, Touch) אינו מתאים לדגם Edge החדש - הפילטר הוא בעל צורה מעט שונה מהתמי 4 המקורי".
- There ARE aftermarket filters specifically for Edge — but they're a separate SKU.

**This is the #1 retrieval trap the bot needs to handle.** If a customer says "יש לי Edge, איזה פילטר?", the bot must:
1. Recognize the Edge keyword.
2. NOT retrieve the Family/Primo/Bubble filter products.
3. Either retrieve Edge-specific filters or ask for clarification if the catalog is ambiguous.

Conversely, if a customer says "יש לי תמי 4 פמילי, אפשר את הפילטר הזה?" and points at an Edge filter, the bot must flag the incompatibility.

### Filter and lamp replacement schedule (all Tami 4 models)

- **Water filter**: replace every **6 months or 2,000 liters**, whichever comes first. Same cadence on Family/Primo/Bubble/Edge — just different cartridge shape.
- **UV lamp** (נורת UV): replace **once a year**. Present in Family, Primo, Bubble, Touch, Edge. (Not present in all minor models.)
- Edge/Edge+ sends notifications via the tami4edge app when filter and UV are due.
- Bubble Bar models also track CO2 cylinder replacement in the app / control panel.

### Typical customer questions about Tami 4

1. "כל כמה זמן צריך להחליף מסנן בתמי 4?" — filter replacement cadence
2. "איזה פילטר תואם לתמי 4 אדג'?" — **high-risk compatibility question, see rule above**
3. "איזה פילטר תואם לתמי 4 פרימו / פמילי / באבל בר?" — compatibility, safer
4. "למה התמי 4 לא מוציא מים חמים?" — hot water fault
5. "אין מים קרים בתמי 4" — cold water fault
6. "תמי 4 נוזל מהתחתית" — leak from bottom (common fault, multiple root causes)
7. "תמי 4 או אלקטרה?" / "תמי 4 או פאוזה?" — brand comparison
8. "איך אני יודע שצריך להחליף?" — when to know filter/UV is due
9. "תקלה 2 / תקלה 4" — error codes (customer asks by number)
10. "יש תמי 4 לשבת?" — kosher-for-Shabbat variant (answer: yes, tami4shabbat)

### Things NOT to say about Tami 4
- Don't promise the bot can book a service call — that's a Strauss Water / rental-company matter.
- Don't claim a generic "Tami 4 filter" fits all models — always check Edge vs pre-Edge.
- Don't assume the customer owns the bar; many are on rental. If customer asks about cancelling their subscription or warranty, escalate to human.

---

## 2. Aquaphor (אקווה פור / אקווהפור / אקוופור)

### Identity
- **Origin**: Founded in Russia / operates globally. Strong presence in Eastern Europe and Israel. Common Hebrew spelling on Merital's own site is `אקווה פור` (two words); customers also write `אקוופור`, `אקווהפור`.
- **Positioning**: Mid-to-premium under-sink RO and filtration systems. Emphasizes proprietary cartridge tech (Aqualen sorption fiber, K-series cartridges). Not a water-bar brand — pure filtration.
- **Market in Israel**: Aquaphor has an official Israeli storefront (`aquaphor.com/en-il`). Merital stocks them heavily based on the URL catalog. Among the most-stocked brands on merital.co.il after Tami 4 aftermarket.
- **Key tech**: Proprietary "K-series" cartridges (K1, K2, K5, K7, K7M, K7BM). These are NOT interchangeable with generic 10-inch cartridges — Aquaphor systems take Aquaphor cartridges only.

### Model lineup (RO systems — the main Aquaphor category in Israel)

| Model | Type | Key distinguishers |
|---|---|---|
| **RO-70S** | Compact RO (under-sink) | Reduced version of RO-101S. ONE prefilter instead of two. For small kitchens or where there's already a central pre-filter. ~1/3 the space of classic RO. Price ~₪1,490-1,890 at official retail. |
| **RO-101S** (Morion) | Compact RO, full-feature | The "flagship" Aquaphor home RO in Israel. 4-stage cartridge set (K1-K2-RO50s-K7BM). Built-in 5L tank. Works at low pressure (down to ~1.86 bar) — no pump needed. Dimensions 42×19×37 cm. ~190 L/day. ~₪1,990-2,390 retail. "Morion" = proprietary tank architecture (water-water storage, not air-pressurized). |
| **RO-102S** (Morion, higher capacity) | Compact RO, higher throughput | Like 101S but with RO100s membrane (~375 L/day, 2× the 101S). Different cartridge set: K2-K5-RO100s-K7M. For households with higher water demand. |
| **RO-312S PRO** | Countertop RO | Tankless RO with 2.5L jug. No storage tank under the sink. ~₪1,490 retail. Uses 3-stage cartridge set + remineralization. |
| **OSMO PRO 50** | RO system | Higher-capacity pro-series RO. 50 gal/day. |
| **OSMO PRO 100** | RO system | 100 gal/day. |

### Non-RO Aquaphor products sold in Israel

| Category | Models | Notes |
|---|---|---|
| **Under-sink sorption (non-RO)** | **Crystal H**, Crystal, Crystal Soft | Crystal H = 3-stage sorption filter with water softening via ion-exchange resin. For "moderately hard" water where limescale builds over 10-14 days. Cartridges regenerable with salt. NOT a replacement for RO when you need pure water. |
| **Pitcher filters** (קנקנים) | Onyx, Jasper, Time, Orion, Amethyst, Agate, **Smile A5**, **J.Shmidt 500** | Smile A5 is the entry pitcher. J.Shmidt 500 is the premium "smart" pitcher — USB-charged electric pump, filters at 0.1 micron, cuts bacteria/cysts. |
| **Pitcher cartridges** | **B25 / B100-25 Maxfor** | B25 fits Aquaphor pitchers AND Brita/Dafi pitchers (oval fit, Maxtra-compatible). Filters ~200L / ~2 months for 3-4 person family. |
| **Faucet/tap systems** | **B200 / B200H** | B200H is the softening variant for hard water. Sold as a 2-cartridge set (upper + lower, replaced together). |
| **U-series (universal)** | U1 / MicroFilter U1 | Mentioned in catalog research but specs unclear in public sources. |

### Key technical differences the bot should know

- **RO vs Crystal H**: RO removes "everything" (minerals included, then re-mineralizes at the K7BM stage). Crystal H is a sorption-only softening filter — it reduces hardness but does NOT give you reverse osmosis water. If a customer wants "the purest water possible", RO. If they want "less limescale in coffee machines" with no plumbing drain, Crystal H is acceptable.
- **RO-70S vs RO-101S**: 70S is a stripped-down 101S — ONE prefilter, smaller footprint, slightly cheaper, fewer stages. If customer has soft water or already has a main-inlet filter, 70S is fine; otherwise 101S.
- **RO-312S PRO**: has NO storage tank. It's designed for people who don't have space for a tank under the sink. It fills a 2.5L jug directly. Slower fill time but way less space.
- **Morion label**: "Morion" is an Aquaphor family name covering RO-101S and RO-102S — it refers to the monoblock water-water tank architecture. Customers may search "מוריון" or "Morion" expecting a standalone product; it's actually the RO-101S/102S product line.

### Compatibility rule
Aquaphor cartridges (K-series) work ONLY with Aquaphor systems. Generic 10-inch cartridges WILL NOT FIT. If a customer asks "I have an Aquaphor RO-101S, can I use this generic 5-stage cartridge?" — answer: **no**.

### Typical customer questions about Aquaphor
- "מה ההבדל בין RO-70S ל-RO-101S?" — which to buy
- "אקווה פור עם מיכל או בלי?" — with or without tank (Morion vs RO-312S PRO)
- "איזה Crystal מתאים למים קשים?" — Crystal H
- "כל כמה להחליף קרטריג' K1 / K2 / K7?" — cartridge replacement schedule per stage
- "האם הקרטריג'ים של אקווה פור נמכרים בארץ?" — availability of Aquaphor cartridges in IL (yes, Merital stocks)

---

## 3. Amiad (עמיעד)

### Identity
- **Origin**: Israeli company, Kibbutz Amiad. Publicly traded. Large industrial/irrigation filtration business globally, plus a consumer whole-home division (`amiadhomefilters.com`).
- **Positioning**: The default Israeli whole-home / scale-prevention brand. Products install on the main water line entering the apartment/house. "עמיעד" is to whole-home filters what "תמי 4" is to water bars.
- **Standards**: Explicitly Israeli-standard certified (תקן 1505 for drinking water, תקן 900 for quality).

### Model lineup (the ones Merital stocks)

| Model | Hebrew | Type | Notes |
|---|---|---|---|
| **Mini Sapir / Sapir Compact** | מיני ספיר / ספיר קומפקט | Whole-home scale + sediment | The brand's best-seller. Combines siliphos anti-scale chamber + washable 50-micron stainless screen for sediment. One compact unit. Cartridge replaced every 4 months / 85,000 L. **Naming**: Amiad renamed this from "Mini Sapir" (מיני ספיר) to "Sapir Compact" (ספיר קומפקט) — but customers still use the old name. The bot MUST treat them as synonyms. |
| **Sapir Alpha / SW400 Alpha** | ספיר אלפא / אלפא | Whole-home scale + sediment | Step up from Mini Sapir. 550g siliphos cartridge (replaced every 6 months / 125,000 L). Also has washable 50-micron steel screen. For larger households. |
| **Alpha / בלוז אלפא** | אלפא | Whole-home scale | Older/entry variant referenced by customers, not always on catalog. Treat as clarify-needed. |
| **Sapir (full size)** | ספיר | Whole-home | The original Sapir line. Higher capacity than Mini Sapir. |
| **Siliphos / Silguard cartridge** | סיליפוס / סילגארד / סילגרד | Replacement cartridge | The polyphosphate beads used across the Sapir line. Amiad rebranded "Siliphos" → "Silguard" in Israel after consumer controversy over NSF status (see pain-point §4.6 in doc 01). Customers still type "סיליפוס". |

### Key customer confusions about Amiad

1. **"Mini Sapir" vs "Sapir Compact"** — same product, different name. Don't let the bot say "these are different models."
2. **Anti-scale filter vs water softener** — customers think they're the same. They're not. Amiad products are polyphosphate-based **anti-scale** (changes calcium behavior so it doesn't deposit). A true water softener uses ion exchange (salt). Amiad = anti-scale, not softener. Be careful if customer asks "מרכך מים" (softener) — they may mean "something that removes scale," which IS Amiad, OR they may mean a true salt-based ion-exchange softener, which Amiad DOESN'T sell.
3. **Siliphos safety** — recurring forum topic. NSF revoked its siliphos standard years ago; Israeli Health Ministry re-certified it. Customers ask "סיליפוס מסוכן?" The bot should stick to facts: Israeli standard 1505 certifies it, some customers prefer alternatives like KalyxX for ideological reasons, don't take sides.

### Typical customer questions about Amiad
- "כמה זמן מחזיק הפילטר של מיני ספיר?" — 4 months or 85,000 L
- "מה ההבדל בין ספיר קומפקט לספיר אלפא?" — size / capacity / cartridge interval
- "איך מחליפים את המחסנית?" — cartridge replacement instructions
- "האם צריך טכנאי להתקין?" — DIY install question — generally yes if you're comfortable with basic plumbing
- "סיליפוס מסוכן?" — safety question, see above
- "עמיעד בכניסה הראשית לדירה" — main inlet install

---

## 4. Noga Water / Noga Cleanwater (נוגה)

### Identity
- **Origin**: Israeli manufacturer of water filtration and mini-bar products. Umbrella covers both filtration systems (under-sink) and water dispensers (Noga Shabbat is a known line).
- **Positioning**: Mid-range alternative to Aquaphor/Amiad for under-sink filtration. Strong presence in the Shabbat-compliant mini bar segment.

### Product families

| Family | What it is | Typical part numbers |
|---|---|---|
| **TX series** | Under-sink filtration system, 1-3 stages | TXF001 (sediment), TXF002 (carbon), TXF003 (combined carbon). "NogaWater TX" or "NOGA Quick TX" branding. |
| **FPB series** | Filter housings / replacement cartridges | Mentioned in research brief; thin public data — likely a pre-filter/sediment SKU line. |
| **TR / TRF series** | Replacement sets | Referenced as "replacement filter sets" for the TX systems. |
| **Noga Shabbat / נוגה שבת** | Shabbat-compliant hot water dispenser | Certified for Shabbat use. Customers call it "נוגה שבת" — always with the "שבת" suffix when they want that model. |
| **Noga mini bar** | Countertop dispenser | Compact hot/cold mini bar. |

### Filter replacement schedule
- All TXF filters (001/002/003): every **6-12 months**. Interval varies depending on local water quality.
- Earlier than scheduled if: water pressure drops, taste changes, odor appears.

### Known Merital-Noga connection
Merital hosts a Noga Water filter-replacement guide at `/page/מדריך_החלפת_פילטרים_למערכת_Noga_Water`. This is the authoritative doc for Noga customers on merital.co.il — the bot should link to it when Noga filter replacement comes up.

### Typical customer questions about Noga
- "איזה TXF צריך?" — which cartridge number
- "מערכת נוגה 3 שלבים" — 3-stage Noga system queries
- "נוגה שבת פילטר" — filter for Noga Shabbat model
- "איך להחליף פילטר נוגה?" — installation guide (link to Merital page)

---

## 5. Klearbar / Klear Bar / קליר בר (also: ClearBarWater / מי בר צלולים)

### Identity
- **Origin**: Israeli water-bar brand, positioned as a mid-premium alternative to Tami 4. Name spelled multiple ways: "Klearbar", "Klear Bar", "KLEAR BAR", Hebrew "קליר בר" or "מי בר צלולים".
- **Positioning**: Designer countertop mini-bars. Core play: nicer aesthetics + self-install filter + Shabbat compliance in at least one model.

### Model lineup

| Model | Type | Notes |
|---|---|---|
| **Panamera** (פנמרה) | Countertop mini bar | Flagship model. 3 water modes: hot / cold / lukewarm (`פושר`). "Extra hot" button for rapid boil. Integrated anti-scale + odor filter pair (dual cartridge, Israeli standard 1505 certified). 5 color options. Marketed as "the only unit in Israel that supports Institute for Science and Halacha Shabbat mode" — though this claim is dated and should be cross-checked with competitors like Olympic and Noga that also claim similar. Price: ~₪1,210-1,589 at Israeli retail. |
| **Panamera Touch** (פנמרה טאצ') | Countertop mini bar | Panamera with touch panel. |
| **Cooler** | Countertop mini bar | Cheaper/simpler variant. Thin public data. |

### Typical customer questions
- "קליר בר פנמרה כמה עולה?" — price
- "הקליר בר שלי לא מוציא מים חמים" — troubleshooting (less Google data than Tami 4 but similar causes)
- "פילטר לקליר בר פנמרה" — replacement filter
- "יש אישור שבת לפנמרה?" — Shabbat certification

### Known issues
- Zap reviews are mixed. Some customers report reliability/warranty-service issues. If a customer mentions warranty frustration, the bot should be careful not to promise fixes — escalate to human.

---

## 6. Olympic (אולימפיק)

### Identity
- **Origin**: Israeli home-appliance brand (not to be confused with similarly named electronics brands). Sells mini-bars as one product line.
- **Positioning**: Value/mid-range mini-bar with a strong Shabbat angle.

### Model lineup

| Model | Notes |
|---|---|
| **Olympic Mini Bar Dor 4 Digital** (אולימפיק מיני בר דור 4 דיגיטלי) | "Generation 4" digital mini-bar. Has digital display, temperature control, child-safety lock on hot tap. |
| **Olympic 3-tap Mini Bar with Shabbat Mechanism** (אולימפיק מיני בר 3 ברזים כולל מנגון שבת) | 3 separate taps: hot, cold, lukewarm (`חם / קר / פושר`). Three separate stainless-steel tanks. External heating element (doesn't touch water directly). Integrates the Institute for Science and Halacha Shabbat control — marketed as "the only device in Israel" for this, competing with Klearbar's identical claim. **Bot should not arbitrate this claim — both brands say it.** |

### Certifications
- Israeli Standards 900 and 1505.
- CE European standard mentioned in Israeli-retailer copy (unverified).

### Typical customer questions
- "אולימפיק מיני בר שבת" — Shabbat variant
- "אולימפיק דור 4 vs תמי 4 אדג'" — comparison
- "פילטר לאולימפיק מיני בר" — replacement filter
- "3 ברזים או 2 ברזים?" — number of taps (customer preference)

---

## 7. IPS KalyxX (ק ליקס / קאליקס / IPS)

### Identity
- **Origin**: Swiss Aqua Technologies (Switzerland/Slovakia). Patented "Turbulent Galvanic Polarization" (TGP) technology. Inline, maintenance-free, no cartridges, no salt, no electricity.
- **Positioning**: "The anti-scale without chemicals or cartridges." Marketed to customers who specifically want to AVOID siliphos/Silguard and also avoid salt-based softeners. Premium price vs Amiad Sapir Compact.
- **How it works**: Water flows over turbine-shaped electrodes of two different metals; galvanic current changes calcium crystallization from calcite to aragonite, so it doesn't stick to pipes/heating elements. Minerals are NOT removed; only their physical behavior changes. Manufacturer claims 76% scale reduction (BlueLine) or up to 90% (Active), with silver-plated electrodes giving antibacterial effect. Claimed lifespan: 10+ years, zero maintenance.

### Model lineup (as sold in Israel)

| Model | Notes |
|---|---|
| **KalyxX BlueLine** (קליקס IPS BlueLine) | Entry model. ~76% scale reduction. Antibacterial (silver-plated electrodes). Sold in G 3/4", G 1/2", G 1" thread sizes. |
| **KalyxX Active / Super Active** (קליקס IPS Active) | Higher-performance version. Claims ~90% scale reduction. |
| **KalyxX Luigi** (קליקס לואיג'י) | Variant with different form factor / larger flow. Israeli retailers (galpure.co.il, laguna-water) sell as "מונע אבנית דירתי KalyxX דגם LUIGI כחול". |
| **KalyxX Mario** (קליקס מריו) | Variant mentioned in doc 01 vocab research; less info publicly. |
| **RedLine / IPS KXR** | Hot-water-line variant (for solar water heater / boiler loop). |

### Verified Merital availability
User research confirms merital.co.il has two KalyxX product pages live:
- `/p/מרכך_מים_IPS_KalyxX_Active`
- `/p/מרכך_מים_KalyxX_BLUE_LINE`

These did NOT show up in the Algolia index sample, likely because the Algolia index is partial or stale. **The bot should not rely on Algolia alone as the source of truth for "does Merital sell this?"** — always fall back to the catalog directly.

### Typical customer questions
- "מה ההבדל בין KalyxX Active ל-BlueLine?" — Active has higher efficiency claim (90% vs 76%) and different electrode material
- "KalyxX או מיני ספיר?" — comparison: KalyxX = no cartridges, no chemicals, higher upfront cost, permanent; Amiad = cheaper, siliphos-based, needs cartridge every 4-6 months
- "האם KalyxX באמת עובד?" — trust/scepticism question (forums are split; bot should present claims + caveat that physics-based anti-scale is controversial vs proven chemical methods)
- "איזה גודל חיבור צריך?" — G 3/4" for most Israeli apartments, 1" for bigger mains

### Warning
KalyxX is a physics-based scale inhibitor, not a softener and not an RO. It does NOT remove chlorine, fluoride, or organics. If a customer wants clean drinking water, KalyxX is NOT the answer — they want RO (Aquaphor) or a carbon filter.

---

## 8. Pauza / Rainbow (פאוזה / ריינבו) — Mey Eden group

### Identity
- **Origin**: Israeli. Mey Eden (מי עדן) is the classic Israeli mineral water brand. Pauza was Mey Eden's filtered-water-bar sub-brand, competing directly with Tami 4. **Rebranded to "Rainbow" by Mey Eden in recent years.** Customers still say "פאוזה" — Rainbow is the new name.
- **Positioning**: Filtered water bars sold on monthly rental (no buy-outright), typically ~₪89/month. Counter-positioned against Tami 4 Primo's ~₪101/month.

### Model lineup (current, under "Rainbow" branding)

| Model | Notes |
|---|---|
| **Rainbow Mini** | Countertop compact mini-bar, the modern successor to "Pauza Mini". Small-footprint design. |
| **Rainbow Next** | New generation. **Notable: no UV lamp, and filter is replaced only ONCE a year (not twice).** This is marketed as their key advantage vs Tami 4 and BRITA-style 6-month-filter devices. |
| **Rainbow Under-Sink** | Designer taps with under-sink filter + heat/cool + simple install. Competes with tami4tap. |

### Customer service reputation
Forum sentiment on Pauza/Rainbow service is **mixed, leaning negative**. Comments like "אחד השירותים הגרועים שהכרתי" (one of the worst services I know) appear in forum data (doc 01 §4.4). If a customer's intent is "my Pauza broke," escalate to human gently — don't promise service resolution.

### Typical customer questions
- "פאוזה או תמי 4?" — brand comparison
- "פאוזה הפכה ל-Rainbow?" — name change confusion
- "כמה עולה פאוזה לחודש?" — monthly rental cost
- "יש קנייה או רק שכירות?" — buy vs rent (mostly rent)
- "מי מהחברות הכי זולה?" — cheapest brand

### Important: Merital almost certainly does NOT sell Pauza/Rainbow devices or filters directly
Pauza/Rainbow is a closed-ecosystem rental product. Filters are not sold as aftermarket. If a customer asks Merital about Pauza/Rainbow filters, the bot should say "we don't carry Pauza/Rainbow replacement parts — those come from Mey Eden directly."

---

## 9. BRITA (בריטה)

### Identity
- **Origin**: German brand. Global leader in consumer pitcher filters and commercial coffee/espresso water filtration. Sold in Israel with full Hebrew phonetic spelling `בריתה` / `בריטה` (both appear).
- **Positioning in Israel**: Two distinct segments:
  - **Consumer pitchers** — entry-level water filtration. Low price. Family-name synonymous with "filter pitcher." Merital may stock but it's not the core business.
  - **Commercial PURITY C** — coffee shops, cafes, vending machines. Professional segment. Merital likely stocks these for small-business customers.

### Consumer pitcher line (thin Merital relevance)
- **Marella** (מארלה) — classic pitcher model
- **Maxtra / Maxtra+ / Maxtra Pro** (מקסטרה פרו) — the replacement cartridge line for BRITA pitchers. **Note**: BRITA Maxtra cartridges ARE cross-compatible with Aquaphor pitchers and Dafi pitchers (oval-fit standard). So an Aquaphor B25 cartridge fits a BRITA pitcher and vice versa.

### Commercial PURITY C line (this is where Merital might care)

| Model | Capacity (at 10°dH, 40% bypass, for coffee machines) | Target |
|---|---|---|
| **PURITY C50** | ~960 L | Home office, single espresso machine |
| **PURITY C150 Quell ST** | ~3,200 L | Small cafe |
| **PURITY C300** | ~5,000 L | Medium cafe / high-volume |
| **PURITY C500** | ~8,000 L | Large cafe |
| **PURITY C1100** | ~11,500 L | Hotel / multi-machine operation |

All PURITY C cartridges use the same decarbonization tech; they differ only in physical size / capacity / runtime. They mount on a common BRITA filter head with adjustable bypass (0-70%) and max operating pressure 8.6 bar. Can install vertical or horizontal.

### Typical customer questions
- "איזה BRITA מתאים למכונת קפה?" — which PURITY C for a given coffee machine
- "מקסטרה פרו או רגיל?" — Maxtra variants
- "מתי להחליף קרטריג' בריטה?" — pitcher cartridge replacement (typically 4 weeks or 100L)
- "בריטה או אקווה פור לקנקן?" — pitcher brand comparison

---

## 10. Omnipure

### Identity
- **Origin**: American inline-filter manufacturer. Sells to OEMs and dispensers worldwide. In Israel, Omnipure cartridges are the "generic standard" for inline filters inside water dispensers, RO pre-filter stages, and aftermarket Tami 4 bypass kits. Merital's catalog includes Omnipure explicitly (per the brief).
- **Positioning**: Industry-standard inline cartridges. Low profile. Not a consumer brand people know by name — customers know them by part number (SCL10, K2566, K5605, etc.).

### Key models Merital likely stocks

| Model | Type | Use |
|---|---|---|
| **SCL10** | 2"×10" inline GAC + polyphosphate scale inhibitor | Reduces chlorine taste/odor AND polyphosphate for lime/scale control. Used in ice machines, water coolers, drinking fountains, RO systems. ~1/8", 1/4", 3/8" FPT thread options. Filter life 6 months or ~1250 gallons. Max pressure 125 PSI. |
| **K2566** | Activated alumina inline | Fluoride reduction. 1/4" Female fittings. Customers asking about "פילטר פלואור" could be steered here. |
| **K-series (generic)** | Various inline carbon / GAC / scale | Whole K-series line is used as OEM inside water bars. |

### Compatibility note
Omnipure inline cartridges are NOT drop-in replacements for Tami 4 / Aquaphor / Noga branded cartridges. They're used either:
1. In DIY bypass kits that plumb an external inline filter into a Tami 4 water line.
2. Inside RO systems as one of the stages.
3. As standalone inline filters for ice machines / dispensers.

If a customer says "יש לי תמי 4 פמילי, אפשר להשתמש ב-SCL10?" — the answer is "only with a bypass kit, not as a direct replacement." Escalate to human if unclear.

---

## 11. ROP / ROP DOMO (Merital house brand)

Mentioned here for completeness though it's not one of the requested brands:

- **ROP DOMO 500** is the flagship RO system on merital.co.il (SKU `LW066GTE9R`, ~₪1,549). It's Merital's own label, probably a rebadged OEM RO system.
- Customers spell it `ROP`, `רופ`, `דומו`, sometimes `דומי`.
- When customers ask "הRO של מריטל" they likely mean ROP DOMO.
- **The bot should prioritize ROP DOMO** when a customer asks "מה ה-RO הכי טוב אצלכם?" — it's the house brand Merital wants to sell.

---

## Cross-Brand Compatibility Matrix

**How to read**: A row × column of "✓" means the filter from brand-model in the row fits the device in the column. "✗" = does not fit. "aftermarket" = there's an aftermarket compatible SKU.

| Filter SKU | Tami 4 Primo/Family/Bubble | Tami 4 Edge/Edge+ | Aquaphor RO | Noga TX | Amiad Sapir | BRITA pitcher | Aquaphor pitcher |
|---|---|---|---|---|---|---|---|
| Strauss MAZE (original shape) | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Strauss MAZE for Edge | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Aftermarket `תואם תמי 4` (Primo/Family shape) | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Aftermarket `תואם תמי 4 Edge` | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Aquaphor K1 / K2 / K5 / K7 / K7M / K7BM | ✗ | ✗ | ✓ (by stage) | ✗ | ✗ | ✗ | ✗ |
| Noga TXF001/002/003 | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ |
| Amiad Siliphos / Silguard cartridge | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ |
| BRITA Maxtra / Maxtra Pro | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ (via oval fit) |
| Aquaphor B25 / MAXFOR | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (via oval fit) | ✓ |
| Omnipure SCL10 / K2566 | ~ (via bypass only) | ~ (via bypass only) | ~ (as pre-stage) | ~ | ✗ | ✗ | ✗ |

**Key takeaways from the matrix**:

1. **Tami 4 Edge is its own island.** No pre-Edge Tami 4 filter fits Edge. No Edge filter fits pre-Edge Tami 4. This is the single biggest compatibility trap.
2. **Aquaphor is a closed ecosystem.** K-series cartridges only fit Aquaphor systems.
3. **BRITA Maxtra ↔ Aquaphor B25 IS cross-compatible** in the pitcher segment (oval-fit standard). This is the ONE cross-brand compatibility the bot can safely recommend.
4. **Omnipure is the "plumbing" option** — inline cartridges that go into custom bypass setups, not drop-in replacements.
5. **Whole-home scale brands (Amiad, KalyxX) have no cartridge interchange** — different form factors entirely.

---

## Customer-Phrase → Brand-Intent Mapping

When the bot's router hits one of these phrases, it should bias retrieval toward the listed brand(s). These are pulled from doc 01 vocab research + forum patterns.

| Customer phrase (Hebrew) | Probably means | Routing hint |
|---|---|---|
| "תמי" alone, "תמי 4", "התמי שלי", "המכשיר של תמי" | Tami 4 brand family | Always: ask model (Primo/Family/Bubble/Edge) if not specified |
| "אדג'", "Edge", "תמי 4 Edge" | Tami 4 Edge specifically | **Do not offer pre-Edge-shape filters** |
| "פרימו", "Primo", "תמי 4 פרימו" | Tami 4 Primo | Offer Primo-shape (pre-Edge) filter family |
| "פמילי", "פמלי", "Family" | Tami 4 Family | Same shape family as Primo |
| "באבל בר", "Bubble", "בר מים מוגזים", "סודה" | Tami 4 Bubble Bar or Edge+ Bubble | Ask if sparkling setup |
| "מיני ספיר", "ספיר קומפקט", "סיליפוס", "סילגארד", "Sapir" | Amiad Sapir Compact / Mini Sapir | Whole-home anti-scale category |
| "אלפא", "ספיר אלפא", "SW400" | Amiad Sapir Alpha | Bigger whole-home |
| "אקווה פור", "אקוופור", "אקווהפור", "Aquaphor" | Aquaphor | Ask if RO, pitcher, or under-sink |
| "RO-70S", "RO-101S", "Morion", "מוריון", "רו 101" | Aquaphor RO-101S / RO-70S | Direct product lookup |
| "K1", "K2", "K5", "K7", "K7M", "K7BM" | Aquaphor cartridge by stage | Direct SKU lookup |
| "נוגה", "נוגה שבת", "NogaWater", "TX", "TXF001/2/3" | Noga Water | Filtration or Shabbat mini bar |
| "קליר בר", "Klearbar", "פנמרה", "Panamera" | Klearbar | Mini-bar segment |
| "אולימפיק", "דור 4", "מנגון שבת של אולימפיק" | Olympic mini bar | Mini-bar with Shabbat mode |
| "קליקס", "KalyxX", "IPS", "BlueLine", "Active", "לואיג'י", "מריו" | IPS KalyxX | Anti-scale without cartridges (physics-based) |
| "פאוזה", "Pauza", "מי עדן", "Rainbow", "ריינבו" | Pauza/Rainbow by Mey Eden | **Not sold at Merital — deflect gracefully** |
| "בריטה", "בריתה", "Brita", "מקסטרה", "Marella" | BRITA | Pitcher or PURITY C commercial |
| "PURITY", "C50", "C150", "C300", "C500", "C1100" | BRITA PURITY C commercial | Coffee / commercial segment |
| "Omnipure", "SCL10", "K2566", "inline" | Omnipure inline cartridge | Specialty / bypass / RO pre-stage |
| "ROP", "דומו", "רופ", "DOMO 500", "ROP DOMO" | Merital house brand RO | Push as primary RO recommendation |
| "סיליפוס מסוכן?" / "ללא סיליפוס" | Customer wants non-siliphos anti-scale | Route to KalyxX or explain options |
| "מרכך מים" | Ambiguous: could be Amiad anti-scale OR true salt softener | **Ask for clarification** — bot should not assume |
| "מסנן דירתי" / "בכניסה הראשית" | Whole-home main inlet filter | Amiad > KalyxX for most customers |
| "פילטר לקנקן" | Pitcher cartridge | BRITA Maxtra or Aquaphor B25 — cross-compatible |

---

## What the bot should always do

1. **For any Tami 4 compatibility question**, extract the sub-model (Primo / Family / Bubble / Touch / Edge / Edge+ / Shabbat). If not given, ask. **Never assume.**
2. **For whole-home "which anti-scale is best" questions**, present Amiad and KalyxX as the two options with their different trade-offs (cartridge vs no-cartridge, chemical vs physics, cost, lifespan). Don't push one over the other.
3. **For "is this filter compatible with X?" questions**, use the compatibility matrix above as a hard rule, not a hint. Don't fudge.
4. **For Aquaphor questions**, steer by use case: RO for pure drinking water, Crystal H for softening-only, pitcher for entry-level.
5. **For Pauza/Rainbow, Mey Eden, Strauss service contracts, or rental cancellation**, say "we can't help with that, contact the provider directly" — and escalate to human if frustration is detected.

## What the bot should never do

1. **Never invent a model name.** If Merital's catalog doesn't list "Tami 4 Classic" as a current SKU, don't make up specs for it. Say "I don't see that specific model in our catalog — which Tami 4 do you have?"
2. **Never promise warranty service.** Merital sells parts; warranties come from brands.
3. **Never claim KalyxX or Amiad "removes chlorine / purifies drinking water"** — they're scale-inhibitors, not purifiers. That's RO or carbon filters.
4. **Never suggest crossing a Strauss MAZE filter between Edge and pre-Edge Tami 4.** Reread §1 if tempted.

---

## Research gaps (known unknowns)

- **Exact Strauss current SKU list.** We have the model families right, but specific active SKUs in 2026 are not publicly listed in one place. Before shipping, cross-check against merital.co.il's actual product pages for the "תואם תמי 4" aftermarket inventory.
- **Tami 4 "Basic" / "Classic" status.** Customers use these names; we couldn't confirm they're current Strauss SKUs. Probably slang for entry-level Family or older models.
- **Noga FPB / TR / TRF part numbers.** The Merital guide only lists TXF001/002/003 explicitly. FPB/TR/TRF are mentioned in the research brief but not confirmed in public docs. Before shipping, verify against merital.co.il catalog.
- **Aquaphor RO-312S PRO vs RO-312S** — the "PRO" suffix sometimes appears and sometimes doesn't. May be the same unit.
- **KalyxX Mario model** — referenced in vocab doc but no clear public product page. May be a distributor-specific name for a variant.
- **Whether merital.co.il sells Pauza/Rainbow parts at all** — assumed NO based on Pauza being a closed rental ecosystem. Verify.
