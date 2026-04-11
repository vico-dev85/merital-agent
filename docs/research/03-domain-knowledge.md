# Water Filtration Domain Knowledge — Merital Bot

**Purpose**: Give the Merital RAG bot enough water-filtration domain grounding to map vague Israeli customer needs ("יש לי הרבה אבנית", "הילדים שותים מהברז") to the right merital.co.il product categories, and to bridge Hebrew customer vocabulary with the English technical terms that show up in brand specs.

**Scope**: Home-use e-commerce in Israel. NOT industrial, NOT scientific depth. Compact reference, optimized for retrieval grounding and answer synthesis, not for teaching chemistry.

**Honesty rules baked in**:
- No invented specs, SKUs or model claims. Numbers below are general industry ranges, not promises about specific merital products.
- Magnetic / galvanic / vortex anti-scale gets neutral, diplomatic treatment — merital stocks IPS KalyxX and similar lines. The bot must neither trash-talk them nor make health claims.
- When the bot is unsure, it says so and escalates to a human, per project hard rules.

See companion docs for vocabulary (`01-hebrew-customer-vocabulary.md`) and site mapping (`04-merital-site-map.md`). Real customer phrasings below are drawn from that vocabulary research plus the sources cited at the end of this file.

---

## 1. Reverse Osmosis (אוסמוזה הפוכה / RO)

**Hebrew terms**: אוסמוזה הפוכה, אוסמוזה, מערכת RO, מערכת סינון רב-שלבית, מערכת 5 שלבים, מערכת 6 שלבים, מערכת 7 שלבים, מינרלייזר, מינרליזטור, מיכל אגירה, ממברנת RO, שלב מינרלים, סנן מינרלים

**English terms**: reverse osmosis, RO, semi-permeable membrane, TFC membrane, storage tank, permeate, reject / brine water, GPD (gallons per day), remineralizer / mineralizer, alkaline stage, post-carbon polish, TDS

### How it works (short version)

RO pushes tap water through a semi-permeable membrane under line pressure. The membrane blocks dissolved salts, heavy metals, most organic molecules, and microorganisms, letting only water molecules pass to the "clean" side. Rejected contaminants are flushed to drain as "reject water". Clean water is stored in a small pressurized tank under the sink and delivered through a dedicated faucet (or fed into a water bar / hot-cold unit).

### What RO removes

Dissolved solids (salts), heavy metals (lead, arsenic, etc.), chlorine (via the carbon pre-stage), fluoride, most pesticides, most pharmaceutical residues, bacteria and cysts. RO produces the lowest-TDS drinking water available in a consumer product. Industry claims in the 95-99% contaminant rejection range are typical.

### What "stages" actually mean

"Stages" count the filtration steps in series before water reaches the faucet. More stages is not automatically better — marketing often inflates stage counts with redundant cartridges. Typical configurations:

| Stages | Typical composition | Who it's for |
|---|---|---|
| 3 | Sediment → Carbon pre → RO membrane | Budget / entry-level, no post-polish |
| 4 | + Post-carbon polish after the tank | Standard drinking-water quality |
| 5 | + Second carbon / fine sediment pre-stage | Most common home configuration |
| 6 | + Mineralizer / remineralization post-stage | Adds calcium / magnesium back after RO strips them |
| 7 | + UV lamp or alkaline / pH stage or second mineralizer | Premium; UV rarely needed on Israeli municipal water |

Customers who ask for "7 שלבים" are usually chasing a spec number, not a real need. The bot should surface 5/6-stage options as the default and explain the extras honestly.

### Capacity, tank, pressure

- **Production rate**: home systems are rated in GPD (gallons per day). Typical home range: 50-100 GPD. 50 GPD is about 1 gallon (~3.8 L) per hour under ideal conditions, more than enough for a family's drinking and cooking.
- **Storage tank**: small pressurized bladder tank, common sizes ~2-4 gallons (7.5-15 L) usable. Tanks only deliver roughly half their nominal volume because of the bladder.
- **Pressure**: membranes need 40-60 PSI line pressure to hit rated output. Cold water and low pressure cut production roughly in half — normal in winter.
- **Waste ratio**: consumer RO systems reject 2-4 liters of drain water per liter of clean water. High-efficiency models improve this but never eliminate it.

### Remineralization — why it matters in Israel

RO strips everything, including calcium and magnesium. Desalinated water in the Israeli municipal supply is already magnesium-poor (known Health Ministry concern), and RO on top of it can push magnesium even lower. The 6th "mineralizer" stage re-introduces some minerals for taste and to raise pH slightly. Customers often describe post-RO water as "שטוח" / "חסר טעם" — this is the problem a mineralizer addresses.

### Filter change schedule (typical)

| Component | Typical interval |
|---|---|
| Sediment pre-filter | 6-12 months |
| Carbon pre-filter | 6-12 months |
| RO membrane | 2-3 years (can be 4-5 with clean feed and good pre-filters) |
| Post-carbon polish | 6-12 months |
| Mineralizer | 6-12 months |

### When a customer NEEDS RO vs doesn't

**Likely a good fit**:
- Wants genuinely low-mineral water (tea snobs, coffee snobs, espresso machines, humidifiers, steam irons that they want to protect).
- Water tastes strongly chlorinated or salty and a carbon filter alone didn't fix it.
- Concerned about fluoride, lead, pesticides, or trace contaminants beyond taste.
- Owns an ice-maker, coffee machine, or kettle they want scale-free for.

**Probably overkill**:
- Customer's only complaint is "אבנית בקומקום" — a carbon + anti-scale solution is cheaper and sufficient.
- Customer just wants "better taste" — a countertop carbon filter or pitcher filter is simpler.
- Renter who can't install under-sink plumbing — suggest a countertop or pitcher filter.
- Customer worried about "losing minerals" — explain the mineralizer option, or steer them toward carbon-only.

### How customers ask about this

- "אני רוצה אוסמוזה הפוכה לבית, מה המערכת הכי טובה?"
- "מה ההבדל בין 5 שלבים ל-6 שלבים?"
- "האם 7 שלבים זה באמת יותר טוב מ-5?"
- "האוסמוזה מוציאה לי מים בלי טעם, יש פתרון?"
- "כל כמה זמן מחליפים ממברנה?"
- "יש לי מכונת קפה, אוסמוזה תעזור נגד אבנית?"
- "אני גר בשכירות, יש אוסמוזה בלי להתקין מתחת לכיור?"
- "המים יוצאים לאט מהאוסמוזה, זה תקין?"
- "כמה מים מבזבזת מערכת אוסמוזה לביוב?"

---

## 2. Water Softening and Anti-Scale (מרככי מים / מניעת אבנית)

**Hebrew terms**: מרכך מים, ריכוך מים, חילוף יונים, מרכך מלח, מונע אבנית, מניעת אבנית, מסנן אבנית, סיליפוס, סילגארד, סיליגארד, מונע אבנית מגנטי, מונע אבנית אלקטרוני, מונע אבנית ללא תחזוקה, KalyxX, IPS, פולי-פוספט, גיבוש מבוקר

**English terms**: water softener, ion exchange, salt-based softener, anti-scale, scale inhibitor, sequestration, siliphos, polyphosphate, Siligard, TAC (template-assisted crystallization), NAC (nucleation-assisted crystallization), galvanic / TGP (turbulent galvanic polarization), magnetic water conditioner, physical water treatment

### The key distinction customers almost never make

- **Softening** = actually removing calcium and magnesium ions (replacing them, typically with sodium). Water becomes "soft" — feels slippery, soap lathers freely, no scale anywhere.
- **Scale prevention / conditioning** = leaving calcium and magnesium in the water but changing their behavior so they don't stick to surfaces as hard scale. Water is still technically "hard" by TDS measurement.

Israeli customers use "מרכך מים" and "מונע אבנית" almost interchangeably. They shouldn't. The bot needs to read intent from context (whole house? kettle? dishwasher?) and match to the right product class without lecturing.

### 2a. Ion-exchange softeners (חילוף יונים)

**How it works**: Water flows through a tank of resin beads coated with sodium ions. Calcium and magnesium swap places with the sodium, so hard minerals stay on the resin and sodium goes into the water. Periodically the resin is regenerated with a brine (salt) solution.

**Pros**: Genuinely removes hardness, works on the entire home, protects appliances, visible result on skin and soap.

**Cons**: Needs salt refills, produces waste brine, adds sodium to water (bad for low-sodium diets), plumbing install, not a drop-in cartridge — a real appliance.

**Israeli context**: Less common in apartments because of the space, install, and salt-refill logistics. More common in private homes, villas, and for commercial use.

### 2b. Siliphos / polyphosphate (סיליפוס, סילגארד, סיליגארד)

**How it works**: A cartridge filled with food-grade polyphosphate beads (siliphos) slowly dissolves into the water stream. The phosphate molecules wrap around calcium and magnesium ions (a process called "sequestration") and keep them in suspension as a thin soluble coating, so they don't crystallize out as hard scale when the water is heated.

**What it does**: Protects heating elements — kettles, boilers, dishwashers, washing machines — from the worst of the scale buildup. Also mildly inhibits metal corrosion.

**What it does NOT do**: It does not soften the water. TDS stays the same. It doesn't remove calcium or magnesium, it just changes how they behave at heating points.

**Honest limits**:
- Effectiveness drops above ~60-70°C — at very hot boiler temperatures the polyphosphate chains break down.
- Performance falls off in very hard water (above roughly 300 ppm hardness as CaCO3).
- Needs refilling. Typical cartridge life is 3-6 months for dedicated beads, up to 12 months for larger whole-line cartridges, depending on flow volume and water hardness.

**Why customers love it anyway**: Cheap, cartridge-based, no salt, no brine, no electricity, drops into a standard "house filter" housing. Very common at Israeli apartment water inlets (`כניסה לדירה`).

**Terminology note**: Siliphos is the original brand name. Siligard / Silguard is a newer rebrand of the same family used by some suppliers. Customers spell it many ways (סיליפוס, סילגארד, סילגרד, סיליגארד). Treat all spellings as the same concept.

### 2c. Magnetic / galvanic / TGP systems (IPS KalyxX, מונע אבנית מגנטי)

**How it's marketed**: A cartridge-less, chemical-less, maintenance-free device that installs in the water line and prevents scale without removing minerals. Products in this family include IPS KalyxX, various magnetic clamps, and electronic descaler devices.

**How vendors say it works**: IPS KalyxX uses a patented turbulent-galvanic-polarization (TGP) cell — two dissimilar conductive metal turbines inside a flow body that generate a small galvanic current (~4-5 V) as water spins past. Vendors say this changes the crystal form of calcium carbonate from "calcite" (the kind that sticks to surfaces) toward "aragonite" (a loose powder form that stays suspended in the water and doesn't cling). KalyxX Active adds magnets to reinforce the effect. Simple magnetic clamps and electronic descalers claim similar outcomes by different mechanisms.

**Honest framing for the bot**:
- Scientific opinion on "physical water treatment" is mixed. Some lab and field studies show scale-reduction effects; others (including a Weizmann Institute / Davidson write-up in Hebrew on magnetic treatment) find little or no effect on standard measurements. Independent studies disagree and results depend heavily on flow rate, water chemistry, and what "scale reduction" is being measured.
- These devices do NOT soften water in the chemistry sense (TDS and hardness readings don't change).
- They are low-maintenance and have real appeal for customers who cannot install an under-sink RO or run a salt-regenerated softener.
- merital.co.il stocks products in this category. The bot should describe them in the vendors' own terms, mention the trade-off honestly ("מערכת ללא מסננים להחלפה, תוצאות תלויות בתנאי המים"), and NOT make efficacy guarantees or health claims.
- If a customer explicitly asks "does it work?" / "זה באמת עובד?", the bot should say something like: "זה תחום עם תוצאות משתנות. היצרנים מדווחים על עד 90% הפחתת אבנית בתנאים מסוימים, ויש גם מחקרים עצמאיים עם תוצאות פחות חד-משמעיות. זה פתרון בלי מסננים להחליף ובלי מלח, וזה היתרון העיקרי שלו. אם אתה רוצה פתרון עם ודאות מוכחת, חילוף-יונים או סיליפוס הם שיטות ותיקות יותר."

### 2d. TAC / NAC — template-assisted crystallization

**How it works**: Water flows past a media with engineered nucleation sites that pull dissolved calcium into pre-formed microscopic crystals. The crystals stay suspended in the water instead of sticking to pipes or heating elements.

**Where you'll see it**: Marketed as "salt-free softener" in North America (Watts OneFlow, EcoTAC, Pelican). Less common in Israel, but it's the mechanism some mid-range "no-maintenance" systems reference.

**Honest limits**: Works best in moderately hard water. Like magnetic / galvanic systems, it doesn't actually lower TDS — it changes how calcium behaves. Testing it is hard because the minerals are still in the water.

### How customers ask about this

- "יש לי הרבה אבנית בקומקום ובמדיח, מה הפתרון?"
- "המים פה ממש קשים, הגוף מתייבש אחרי מקלחת, מה לקנות?"
- "מה ההבדל בין מרכך מים לבין מונע אבנית?"
- "סיליפוס באמת עובד?"
- "כל כמה זמן מחליפים את הסיליפוס?"
- "שמעתי על KalyxX, זה פתרון אמיתי או שטות?"
- "אני לא רוצה מלח ולא רוצה להחליף פילטרים, יש משהו?"
- "המים השחירו את הבגדים במכונת הכביסה"
- "אני רוצה פתרון לכל הבית לא רק לשתייה"
- "יש לי דוד שמש, המים בקושי יוצאים חמים בגלל האבנית"

---

## 3. Carbon Filters (פחם פעיל / Activated Carbon)

**Hebrew terms**: פחם פעיל, מסנן פחם, פילטר פחם, סנן פחם, פחם קוקוס, פחם גרנולרי, פחם דחוס, CTO, קוקונט קרבון

**English terms**: activated carbon, granular activated carbon (GAC), carbon block (CB / CTO), coconut carbon, chlorine reduction, chloramine reduction, adsorption, VOC reduction

### How it works

Activated carbon has an enormous internal surface area. Contaminants stick to it via adsorption (not absorption) as water passes through. Carbon is the go-to media for anything taste-and-smell related.

### What it removes well

- Free chlorine (primary reason it's used in Israel — municipal water carries 0.1-0.5 mg/L residual chlorine).
- Chlorine byproducts (some trihalomethanes, depending on contact time).
- Taste and odor compounds.
- Many VOCs (volatile organic compounds).
- Some pesticides and herbicides.
- Lead — only if the block is specifically rated for it (not all carbon reduces lead).

### What it does NOT remove

- Dissolved minerals / hardness (no effect on scale).
- Bacteria and viruses (unless it's a specialty "carbon + silver" bacteriostatic block, and even then, not certified for disinfection).
- Fluoride (unless it's a specialty bone-char or activated alumina blend).
- Nitrates.

### Carbon block (CTO/CB) vs granular (GAC)

| | Carbon Block | Granular (GAC) |
|---|---|---|
| Structure | Carbon powder bound into a dense solid block | Loose granules in a cartridge shell |
| Filtration | Finer — also acts as a sub-micron sediment filter | Coarser — water finds easier paths between granules |
| Chlorine reduction | Excellent, consistent | Good, can channel |
| Flow rate | Lower (tight block) | Higher |
| Contaminant range | Broader (can be certified for lead, cysts, VOCs) | Narrower — chlorine, taste, odor |
| Price | Higher | Lower |
| Typical use | Under-sink, RO pre and post stages, drinking-water filters | Whole-house, shower, pre-filter behind sediment |

Most drinking-water cartridges merital sells are carbon block. GAC shows up as a stage in multi-stage systems or whole-house housings.

### Lifespan

Typical replacement: **every 6-12 months** for drinking-water carbon cartridges, or after a set water volume (e.g. 4,000-10,000 L). Carbon capacity drops invisibly — water will still flow fine after the carbon is saturated, but it stops removing chlorine. This is the single most common "my filter looks fine, why does the water taste like pool again?" complaint.

### How customers ask about this

- "המים מריחים כלור, מה לעשות?"
- "יש טעם רע למים, איזה פילטר?"
- "מה ההבדל בין פחם דחוס לפחם גרנולרי?"
- "פילטר פחם מסנן חיידקים?"
- "כל כמה זמן מחליפים פילטר פחם?"
- "פילטר הפחם שלי מלא שחור, זה תקין?"

---

## 4. Sediment Filters (פילטר משקע / Spun PP / Pleated)

**Hebrew terms**: פילטר משקעים, מסנן משקעים, מסנן מכני, מסנן חלודה, מסנן חול, פילטר 1 מיקרון, פילטר 5 מיקרון, פילטר 10 מיקרון, פילטר 20 מיקרון, פילטר PP, פילטר מכני

**English terms**: sediment filter, mechanical filter, spun polypropylene, melt-blown PP, pleated filter, string-wound, micron rating, pre-filter

### Role in the chain

Sediment filters are always the **first stage** in any multi-stage system. They catch physical particles — rust flakes, sand, silt, biofilm chunks, pipe debris — before the more expensive downstream filters see them. A good sediment pre-filter extends carbon and RO-membrane life enormously.

### Micron ratings

| Rating | What it catches | Typical use |
|---|---|---|
| 20 µm | Large debris, grit | First stage on whole-home / dirty well water |
| 10 µm | Visible fine sediment | Standard whole-home pre-filter |
| 5 µm | Most fine sediment, some biofilm | Standard drinking-water pre-filter, RO stage 1 |
| 1 µm | Very fine silt, most cysts | Drinking water, before carbon block |
| 0.5 µm | Cryptosporidium, Giardia (NSF 53) | Specialty drinking water |

Smaller micron means finer filtration but also lower flow and faster clogging. "Gradient density" melt-blown filters grade from loose-outside to tight-inside, extending life.

### Spun PP vs pleated

- **Spun polypropylene (melt-blown)**: Depth filter, cheap, disposable, best dirt-holding capacity. Standard choice for pre-filtration. Once loaded, it's dead.
- **Pleated polyester**: Surface filter with high area. Often washable and reusable a few times before replacement. More expensive per unit.
- **String-wound**: Older style, still sold, usually in whole-house housings.

### Lifespan

Typical replacement: **every 3-6 months**, much sooner if water is dirty or after plumbing work. Visual check: when the cartridge is dark brown or orange (rust) — time to replace. Sediment filters also cause pressure drop when loaded, which customers feel as "המים יוצאים לאט".

### How customers ask about this

- "יש חול / חלודה במים מהברז, מה עושים?"
- "איזה מיקרון לקחת, 1 או 5?"
- "המים ירדו בלחץ, הפילטר מלוכלך?"
- "מה זה פילטר PP?"
- "הפילטר שלי חום, צריך להחליף?"

---

## 5. UV Sterilization (חיטוי אולטרה-סגול / UV)

**Hebrew terms**: נורת UV, מנורת UV, נורה אולטרה סגולה, חיטוי UV, מטהר UV, מערכת חיטוי UV, סטריליזציה

**English terms**: UV sterilization, UV disinfection, UV-C lamp, quartz sleeve, ballast, log reduction

### How it works

A UV-C lamp (254 nm wavelength) is placed inside a quartz sleeve in the water stream. UV light damages the DNA of bacteria, viruses and protozoa as they flow past, preventing reproduction and effectively disinfecting the water. UV does NOT remove anything — it only inactivates microorganisms.

### Where it belongs in the chain

- Always **downstream of sediment and carbon filters**. UV cannot work on cloudy or sediment-laden water (turbidity blocks the light). A 5 micron pre-filter is the minimum standard.
- Usually the **final stage**, right before the faucet or dispenser.
- Inside some premium water bars and RO systems as a built-in "stage 7".

### When is it actually needed?

- **Private wells** (common in rural / agricultural areas, not so much inside Israeli cities).
- **Stored water** (roof tanks `מיכל מים בגג`, rainwater, old pipes where bacterial regrowth is a concern).
- **After RO** in high-spec systems, as an insurance stage.
- **Water bars** that store water in an internal tank — UV inside the unit prevents regrowth during idle time.

Note: Israeli municipal water is already chlorinated and tested to a high standard by the Health Ministry. For most urban apartment customers, UV is nice-to-have, not essential. The bot should not push UV onto customers on municipal supply unless they specifically ask or describe a well / stored-water situation.

### Lamp replacement

- UV-C lamps are replaced **every 12 months** regardless of whether they still visibly glow. Their germicidal output fades long before the bulb burns out.
- The quartz sleeve needs cleaning at least yearly — mineral film on the sleeve blocks UV light.
- The lamp should stay ON continuously — cycling it on and off shortens life dramatically.

### How customers ask about this

- "מה זה נורת UV במתקן המים?"
- "כל כמה זמן מחליפים נורת UV?"
- "יש לי מיכל מים על הגג, שווה להוסיף UV?"
- "הנורה של המטהר נשרפה, אפשר להשיג חלופית?"
- "UV באמת מחטא חיידקים?"

---

## 6. System Form-Factor: Under-Sink vs Countertop vs Whole-House

**Hebrew terms**: מתחת לכיור, תת-כיורי, שולחני, על השיש, כניסה לדירה, מסנן דירתי, מסנן ראשי, מערכת ביתית, מערכת לכל הבית

**English terms**: under-sink, undercounter, countertop, point-of-use (POU), whole-house, point-of-entry (POE), main-line filter

### Under-sink (תת-כיורי)

- Installed in the cabinet below the kitchen sink, fed from the cold-water supply, delivered through a dedicated faucet (or through the water bar that sits on the counter).
- Hidden, doesn't take counter space, highest-quality drinking water (RO or multi-stage carbon).
- Needs a plumber or a confident DIYer; needs space in the cabinet; needs a hole drilled in the sink or counter for the dedicated faucet (unless it feeds a bar).
- Typical category for: RO systems, premium drinking water, under-sink water bars (חם/קר תת-כיורי).
- Price range (Israeli market, ballpark): entry RO ~1,500-2,000 ILS, mid-range 2,000-3,500 ILS, premium under-sink combined systems 4,000-7,000+ ILS. Bot should not quote exact prices — pull from catalog.

### Countertop (שולחני / על השיש)

- Sits on the counter, usually connects to the sink tap with a diverter valve, or is filled manually.
- Includes: countertop carbon filters, pitcher filters (BRITA), mini-bar hot/cold dispensers that take bottled or direct-fed water, sparkling-water bars.
- Zero-plumbing variants are renter-friendly and popular with people who can't touch the plumbing.
- Lower capacity and lower maximum quality than under-sink systems.
- Typical category for: mini bars (מיני בר), pitcher filters (קנקן סינון), compact hot-cold dispensers.

### Whole-house / main inlet (מסנן דירתי / כניסה לדירה)

- Installed on the main water line at the apartment or building entry, so ALL water coming into the unit is pre-filtered — showers, toilets, kitchen, laundry.
- Usually a big "blue" or "clear" housing holding a sediment cartridge, sometimes plus a carbon block or an anti-scale cartridge.
- Goals: protect plumbing and appliances from sediment and scale, reduce chlorine for showering, longer boiler and appliance life.
- Not enough on its own for drinking-water quality — you still want a carbon block or RO at the kitchen point-of-use.
- Typical category: Amiad Sapir, Alpha, big blue housings, siliphos cartridges in that housing.

### Choosing between them

| Customer says | Point them at |
|---|---|
| "אני רוצה מים יותר נקיים לשתייה ובישול" | under-sink carbon or RO |
| "יש לי אבנית בכל הבית, גם בדוד" | whole-house anti-scale + siliphos or KalyxX |
| "אני בשכירות, אסור לי לקדוח" | countertop filter or pitcher |
| "אני רוצה מים חמים וקרים ומסוננים" | countertop mini-bar or under-sink water bar |
| "המים יוצאים מלוכלכים מהברז" (sediment) | whole-house sediment, possibly plus point-of-use carbon |
| "אני רוצה הגנה על מכונת הכביסה ודוד השמש" | whole-house scale prevention |

### How customers ask about this

- "אני גר בשכירות, יש משהו בלי להתקין מתחת לכיור?"
- "מה עדיף, מערכת לכל הבית או רק למטבח?"
- "תת-כיורי או שולחני, מה יותר טוב?"
- "אני רוצה רק לשתייה, לא לכל הבית"
- "יש לי דירה קטנה, מה נכנס?"

---

## 7. Mini Bars / Water Bars (מיני בר / בר מים / מטהרי מים חם-קר)

**CRITICAL section — this is where retrieval keeps failing.**

**Hebrew terms**: בר מים, מיני בר, מיני-בר, מתקן מים, מתקן מים שולחני, מתקן מים עומד, מטהר מים, בר חם קר, בר מים חם-קר, בר מים שולחני, בר תת-כיורי, בר מים כשר לשבת, בר שבת, בר מים מוגזים, בר סודה, בובל בר

**English terms**: water bar, water dispenser, hot and cold dispenser, countertop dispenser, under-sink water cooler, point-of-use cooler, sparkling water bar, POU water bar, combined RO + dispenser unit

### The vocabulary problem, restated

Israeli customers use `מיני בר` and `בר מים` interchangeably, even though the industry technically means two different size classes:
- `בר מים` = floor-standing full-size dispenser (Tami4 Primo, older Mei Eden towers).
- `מיני בר` = countertop / compact dispenser (Pauza Mini, Noga, Klearbar, Tami4 Edge).

In practice, manufacturers market the same unit as BOTH on their own product pages. Customers write "אני רוצה מיני בר" when they mean a floor-standing Tami4, and "אני רוצה בר מים" when they mean a countertop unit. **The bot MUST treat `מיני בר` and `בר מים` as a single category space and disambiguate by form factor only when the customer gives a hint (`קטן`, `שולחני`, `על השיש`, `עומד`, `גדול`, or a specific model name).**

See `01-hebrew-customer-vocabulary.md` §1 for the full router rule.

### The form factors

#### (a) Countertop hot-cold dispenser (מיני בר שולחני)

Sits on the counter. Dispenses at least hot and cold, sometimes also ambient or sparkling. Internal filters (usually one or two cartridges: sediment + carbon, sometimes with a UV lamp and/or a small RO stage inside premium models). Water feed is either from bottled water, a manual fill tank, or a direct plumbing connection to the cold-water line. Typical examples: Tami4 Edge, Pauza Mini, Noga mini bars, Klearbar mini, Eco Ora.

#### (b) Floor-standing bar (בר מים עומד / פרימו)

Larger, sits on the floor beside the counter or in the corner. Bigger hot and cold tanks, bigger capacity, some models double as sparkling-water dispensers. Tami4 Primo is the household-name example.

#### (c) Under-sink hot-cold systems (בר תת-כיורי)

The heating element, the cooling element and the filter stack all live in the cabinet under the sink. Only a slim designer tap sits on the counter. Highest counter-aesthetic, highest installation complexity, most expensive. Quooker is the premium brand. Tami4-Tap, Electra Bar תת-כיורי and the "מינראל בר" line are Israeli options.

#### (d) Combined RO + bar units

Premium segment where the water bar has a full 4-5 stage RO system built in under the sink or inside the bar body. The customer gets mineral-reduced, taste-optimized water plus hot/cold/sparkling in one appliance. Often marketed as "the ultimate kitchen solution".

#### (e) Sparkling / bubble bars (בר מים מוגזים)

Add a CO2 cylinder (usually SodaStream-compatible) to produce carbonated water on demand. Usually an upgrade on countertop or floor-standing bars. Customers who want this will say "בר מוגזים" / "בובל בר" / "סודה" / "מוגז".

### Shabbat models (דגמי שבת)

Big sub-segment in the Israeli religious market. A "בר שבת" / "דגם שבת" / "בר כשר לשבת" works in a restricted mode on Shabbat and holidays — heating and dispensing logic is re-engineered so no electrical circuit is intentionally "closed" by the user pouring water. Customers almost always add `לשבת` / `שבת` to the query. Zomet Institute certification (`אישור מכון צומת`) is the key signal and matters a lot to religious customers. The bot should treat `לשבת` as a hard filter: if the customer says Shabbat, ONLY surface Shabbat-certified models.

### Typical "stages" inside a water bar

Most mini-bars and water bars include 1-4 internal filter cartridges. Common stack:
1. Sediment + carbon (the standard "one-cartridge" unit).
2. Sometimes an additional micro-filtration or 0.2 µm hollow-fiber stage.
3. Premium models: internal UV lamp for the cold tank.
4. Premium+: a small RO membrane + mineralizer (this is the "combined RO bar").

Filter replacement in water bars is usually **every 6 months**, sometimes annually for lower-usage units. This is the #1 question customers ask in the vocabulary research: "כל כמה זמן מחליפים פילטר בתמי 4?".

### How customers ask about this

- "אני רוצה מיני בר עם מים חמים וקרים"
- "מה ההבדל בין בר מים למיני בר?"
- "יש לכם בר מים לשבת?"
- "אני מחפש בר תת-כיורי שלא יתפוס מקום על השיש"
- "איזה בר מים הכי טוב לשימוש משפחתי?"
- "יש בר מים עם סודה?"
- "פמלי, פרימו או אדג'? מה ההבדל?"
- "המיני בר שלי לא מוציא מים קרים, איך מטפלים?"
- "כמה שלבי סינון יש במיני בר הזה?"
- "אני רוצה משהו שגם אוסמוזה וגם בר חם קר, אפשר?"

---

## 8. Filter Replacement Schedule — Cheat Sheet

**Customers ask this constantly**. These are typical ranges for normal home use; actual intervals depend on water quality, usage volume and specific product instructions. The bot should always add "זה תלוי גם באיכות המים אצלך — אם המים קשים או יש חלודה, צריך להחליף יותר מוקדם".

| Component | Typical interval |
|---|---|
| Sediment filter (PP / pleated) | 3-6 months |
| Activated carbon block (drinking water) | 6-12 months |
| GAC (granular carbon) | 6-12 months |
| Carbon pre-filter inside RO | 6-12 months |
| RO membrane | 2-3 years (up to 4-5 with excellent pre-filtration) |
| Post-carbon polish after RO tank | 6-12 months |
| Mineralizer / remineralization cartridge | 6-12 months |
| Siliphos / polyphosphate beads | 3-6 months (small cartridge), up to 12 months (large whole-house) |
| UV lamp | 12 months (non-negotiable — output fades) |
| UV quartz sleeve cleaning | 12 months |
| Whole-house sediment cartridge | 6-12 months |
| Whole-house scale cartridge (Amiad Sapir / Alpha style) | 6-12 months per manufacturer |
| Ion-exchange resin (salt-based softener) | 8-15 years resin life, but salt refills continuously |
| Pitcher filter (BRITA, Dafi) | 4-6 weeks or per-liter counter |
| Mini-bar / water-bar internal cartridges | 6 months (most brands), annually for low-use households |

**Rule of thumb the bot can offer honestly**: "אם אתה לא זוכר מתי החלפת פילטר — הגיע הזמן."

### How customers ask about this

- "כל כמה זמן צריך להחליף פילטר?"
- "מתי להחליף את הסיליפוס?"
- "כמה זמן מחזיקה ממברנה של אוסמוזה?"
- "הפילטר שלי בן שנתיים, עדיין תקין?"
- "איך אני יודע שהגיע הזמן להחליף?"
- "כמה פעמים בשנה צריך לטפל במערכת?"

---

## 9. Water Quality in Israel — Context

**Hebrew terms**: מים קשים, אבנית, כלור, סידן, מגנזיום, התפלה, מי אקוויפר, מי כנרת, מי ברז, משרד הבריאות, תקן 1505

**English terms**: hard water, chlorine residual, desalination, aquifer water, total dissolved solids (TDS), municipal water supply, magnesium deficiency, IS 1505

### What the bot should know about Israeli tap water

- **Safety**: Israeli tap water is safe to drink by Health Ministry standards. The Ministry tests for 130+ parameters including metals, pesticides, radionuclides and disinfection byproducts. All municipal water has a mandatory residual chlorine of roughly 0.1-0.5 mg/L as a microbiological safeguard.

- **Hardness**: Almost all of Israel is in the "hard" to "very hard" range. This is why scale is the single most common water complaint in the country. Hardness comes from calcium and magnesium dissolved from limestone and dolomite aquifers, plus calcium-rich desalinated water. Calcium content varies widely by city — some Health Ministry surveys have found a range from under 20 mg/L in northern communities to above 120 mg/L in central Israel.

- **Chlorine taste**: Strong residual chlorine is the #2 taste complaint, especially right after the chlorine is topped up at the municipal booster. Carbon filters solve this cheaply.

- **Desalination-era issue — magnesium deficiency**: A significant fraction of Israel's drinking water is now desalinated seawater, which is very low in magnesium. This is a recognized public-health concern (the Health Ministry has studied it and published data). A side-effect: RO systems further strip whatever magnesium is left, which is why the mineralizer / remineralization stage matters in the Israeli market specifically.

- **Things customers worry about that are NOT typically a problem**: Lead in municipal distribution (old brass fittings in individual buildings can add trace amounts, but supply is well within standard). Arsenic (not a known issue in Israeli supply at consumer level). Heavy metals broadly (same).

- **Things that ARE real customer worries**: Scale (אבנית), chlorine taste (טעם כלור), occasional turbidity after pipe work (`עכירות`), roof tank `מיכל גג` hygiene in older buildings, and in very localized cases rust from old internal plumbing (חלודה בצנרת).

- **Regulatory note**: Home drinking-water filters sold in Israel should comply with Israeli Standard **IS 1505** for domestic drinking-water treatment systems. Merital products and most reputable suppliers reference this standard.

### How customers ask about this

- "המים בישראל בטוחים לשתייה?"
- "למה יש לי כל כך הרבה אבנית?"
- "המים מריחים כלור, זה מסוכן?"
- "המים מותפלים באמת טובים לבריאות?"
- "במים שלי יש מגנזיום?"
- "אני רוצה פילטר שיסיר כלור"
- "שמעתי שהמים מתוקים מדי, זה נכון?"
- "יש לי ילדים קטנים, המים מהברז בסדר בשבילם?"

---

## 10. Compatibility — Why Filter X Fits Model Y But Not Z

**Hebrew terms**: תואם, פילטר תואם, מחסנית תואמת, חיבור, הברגה, צינור 1/4 אינץ', חיבור מהיר, כיוון זרימה, מעבר, מתאים ל

**English terms**: compatible, aftermarket filter, OEM filter, quick-connect fitting, John Guest, BSP, NPT, thread size, flow direction arrow, in/out port, O-ring seal

### Why compatibility questions are hard

Customers don't know the mechanical details of their own system. They know "יש לי תמי 4" or "יש לי אוסמוזה ישנה". They write "מתאים ל...?" and expect the bot to figure out the rest. Merital sells a lot of `תואם` ("compatible / aftermarket") cartridges where fit is exactly the business question.

### Compatibility dimensions the bot needs to reason about

1. **Physical form factor of the cartridge body**
   - "10-inch standard" housings fit almost all 10" x 2.5" cartridges regardless of brand.
   - "Big Blue" 10" x 4.5" and 20" x 4.5" are whole-house sizes — don't mix up with drinking-water cartridges.
   - Proprietary sealed cartridges (Tami4, 3M HF-series, Aquaphor K-series) fit ONLY their own heads — these are the top source of "I bought the wrong one" customer complaints.

2. **Thread / connection type**
   - Quick-connect 1/4" (and sometimes 3/8") push-fit fittings (John Guest style) are the dominant standard for RO and under-sink bar plumbing. Tubing in/out.
   - BSP (British Standard Pipe) threads dominate in Israel — not NPT (American). When ordering adapter fittings it matters.
   - "Male" vs "Female" thread direction is often wrong on the first order. The bot should ask if the customer has a picture of the current fitting.

3. **Flow direction**
   - Most cartridges have an arrow showing IN and OUT. Installing backwards either bypasses the media or damages it on first flush.
   - Carbon block cartridges are especially sensitive — installing backwards can release fine carbon dust.

4. **Stage position**
   - A sediment cartridge won't work as a carbon replacement and vice versa. Customers sometimes buy "the cheapest 10-inch filter" and then complain the water tastes worse — they replaced their carbon stage with a sediment one.

5. **Brand-specific keying**
   - Some systems (Tami4, 3M, Aquaphor) use proprietary bayonet or twist-lock keying. A "תואם" (compatible) cartridge has to match that keying exactly — "almost fits" means it leaks.

### What the bot should actually say

When a customer writes "האם פילטר X מתאים למערכת Y?":
1. If the catalog explicitly lists the target system as compatible — say yes and cite the product page.
2. If the catalog does NOT explicitly list it — DO NOT guess. Say something like: "אני לא רוצה לנחש כאן, חבל על הוצאה. אם תוכל לשלוח תמונה של הפילטר הנוכחי או את המספר הדגם של המערכת, אני או נציג אנושי נוודא את ההתאמה."
3. If the customer describes their system but gives no brand — ask: "איזה דגם יש לך? אם אין דגם, אולי תמונה של המערכת או של הפילטר הקיים?"

**Hard rule from the project brief**: the bot must NOT fabricate compatibility claims. If uncertain, escalate.

### How customers ask about this

- "האם פילטר X מתאים לתמי 4 אדג'?"
- "זה עובד עם המערכת שלי?"
- "יש לי אוסמוזה ישנה מלפני 10 שנים, מה הפילטר שמתאים?"
- "איזה פילטר חלופי לתמי 4 פרימו?"
- "שלחתי לכם תמונה של הפילטר, תגידו לי אם זה זה"
- "החיבור הוא 1/4 או 3/8?"
- "הפילטר לא נכנס, קניתי תואם, מה עשיתי לא נכון?"
- "זה עם הברגה או פוש?"
- "יש אפשרות מתאם?"

---

## Appendix — Quick Vocabulary Bridge Table

High-leverage Hebrew → English term mappings that directly help retrieval. See also `01-hebrew-customer-vocabulary.md` for the full catalog.

| Customer Hebrew | English in catalog / brand specs | Bot category |
|---|---|---|
| אוסמוזה הפוכה | reverse osmosis / RO | reverse-osmosis |
| מערכת 5 שלבים | 5-stage system | reverse-osmosis |
| מינרלייזר | mineralizer / remineralization stage | ro-accessory |
| מיכל אגירה | storage tank / bladder tank | ro-accessory |
| מרכך מים | water softener (ion exchange) | softener |
| סיליפוס / סילגארד | siliphos / polyphosphate | anti-scale |
| מונע אבנית מגנטי / אלקטרוני | magnetic / galvanic anti-scale | anti-scale-nomaint |
| פחם פעיל / פחם דחוס | activated carbon / carbon block / CTO | carbon-filter |
| פילטר משקע / פילטר PP | sediment filter / spun PP / pleated | sediment-filter |
| 5 מיקרון / 1 מיקרון | 5 micron / 1 micron | sediment-filter (rating) |
| נורת UV | UV lamp / UV-C | uv-stage |
| בר מים / מיני בר | water bar / water dispenser | water-bar (treat as one) |
| בר תת-כיורי | under-sink water dispenser | water-bar-undersink |
| בר מים לשבת | Shabbat-compliant dispenser | water-bar-shabbat (hard filter) |
| בר מוגזים / בובל בר | sparkling water bar | water-bar-sparkling |
| מסנן דירתי / כניסה לדירה | whole-home / point-of-entry filter | wholehouse |
| פילטר תואם | compatible / aftermarket cartridge | replacement-cart |
| תמי 4 תואם | Tami4-compatible aftermarket | replacement-cart (brand-keyed) |
| מחסנית מינרלים | mineralizer cartridge | ro-accessory |
| מסנן פלואור | fluoride filter | specialty |
| חיבור 1/4 | 1/4" quick-connect | fitting |
| הברגה / מתאם | threaded fitting / adapter | fitting |

---

## Sources

The content above is drawn from a mix of industry technical documentation, Israeli vendor educational pages, Hebrew Wikipedia, Israeli Ministry of Health publications, and the Weizmann Institute's Davidson science communication site. Specific references:

### RO technology and stages
- [Stages of Reverse Osmosis Systems – Fresh Water Systems](https://www.freshwatersystems.com/blogs/blog/stages-of-reverse-osmosis-systems)
- [RO System Stages Explained: 5 vs. 7 – Water Fixers of DFW](https://www.waterfixersdfw.com/water-central/ro-system-stages-explained-5-vs-7)
- [Reverse Osmosis System Buyer's Guide – ESP Water](https://espwaterproducts.com/pages/reverse-osmosis-buyers-guide)
- [GPD in RO Water Filter System – Frizzlife](https://www.frizzlife.com/blogs/guide/gpd-in-ro-water-filter-system-meaning-impact-and-choice)
- [Reverse Osmosis System Sizing Calculator – Water Softener Plus](https://watersoftenerplus.com/pages/reverse-osmosis-sizing-calculator)
- [How to Maintain a Reverse Osmosis System – ESP Water](https://espwaterproducts.com/pages/reverse-osmosis-maintenance)
- [אוסמוזה הפוכה – גורדון מערכות מים](https://gordonsystem.co.il/%D7%90%D7%95%D7%A1%D7%9E%D7%95%D7%96%D7%94-%D7%94%D7%A4%D7%95%D7%9B%D7%94)
- [מהי מערכת אוסמוזה הפוכה לבית – עמיעד](https://www.amiadhomefilters.com/%D7%9E%D7%94%D7%99-%D7%9E%D7%A2%D7%A8%D7%9B%D7%AA-%D7%90%D7%95%D7%A1%D7%9E%D7%95%D7%96%D7%94-%D7%94%D7%A4%D7%95%D7%9B%D7%94-%D7%94%D7%90%D7%9D-%D7%94%D7%99%D7%90-%D7%9E%D7%95%D7%9E%D7%9C%D7%A6%D7%AA/)
- [מה זה אוסמוזה הפוכה – Matrix (מעיינות החיים)](https://www.matrix-usa.co.il/%D7%9E%D7%94%D7%99-%D7%90%D7%A1%D7%9E%D7%95%D7%96%D7%94-%D7%94%D7%A4%D7%95%D7%9B%D7%94/)
- [אוסמוזה הפוכה – ויקיפדיה](https://he.wikipedia.org/wiki/%D7%90%D7%95%D7%A1%D7%9E%D7%95%D7%96%D7%94_%D7%94%D7%A4%D7%95%D7%9B%D7%94)

### Scale prevention and softening
- [Polyphosphate Siliphos Scale Inhibitors: Real-World Performance Data – Best Whole House Water Filters](https://bestwholehousewaterfilters.com/polyphosphate-siliphos-scale-inhibitors/)
- [Siliphos vs Traditional Water Softeners – AquaVow](https://www.aquavow.com/industry-news/siliphos-vs-traditional-water-softeners.html)
- [Template Assisted Crystallization: A Softening Alternative – Pure Water Products](https://www.purewaterproducts.com/articles/template-assisted-crystallization)
- [Watts OneFlow salt-free scale prevention](https://www.watts.com/our-story/brands/oneflow)
- [Evaluation of Alternatives to Domestic Ion Exchange Water Softeners – California Water Boards](https://www.waterboards.ca.gov/water_issues/programs/grants_loans/water_recycling/research/ion_exchange_water_softeners.pdf)
- [IPS KalyxX Active – Swiss Aqua Technologies](https://swiss-aqua.com/kalyxx-active/)
- [IPS KALYXX Galvanic Water Treatment – ITS Todini](https://www.itstodini.it/en/products/limestone-prevention-units/ips-galvanic-water-treatment-kalyxx/)
- [ריכוך מים בשיטת חילוף יונים – Ionex](https://www.ionex.co.il/ion-exchange-softening/)
- [מרכך מים – איך זה עובד – WaterStore](https://waterstore.co.il/%D7%9E%D7%A8%D7%9B%D7%9A-%D7%9E%D7%99%D7%9D/)
- [האם מגנט יכול למנוע היווצרות אבנית – מכון דוידסון / Weizmann](https://davidson.weizmann.ac.il/online/askexpert/technology/%D7%94%D7%90%D7%9D-%D7%9E%D7%92%D7%A0%D7%98-%D7%99%D7%9B%D7%95%D7%9C-%D7%9C%D7%9E%D7%A0%D7%95%D7%A2-%D7%94%D7%99%D7%95%D7%95%D7%A6%D7%A8%D7%95%D7%AA-%D7%90%D7%91%D7%A0%D7%99%D7%AA-%D7%AA%D7%95%D7%9E%D7%A8)
- [מים קשים / ריכוך מים – ויקיפדיה](https://he.wikipedia.org/wiki/%D7%A8%D7%99%D7%9B%D7%95%D7%9A_%D7%9E%D7%99%D7%9D)
- [מניעת אבנית במים – Calcalist](https://www.calcalist.co.il/local/articles/0,7340,L-3614495,00.html)

### Carbon and sediment
- [GAC vs Carbon Block Water Filters – Boshart Support](https://support.boshart.com/granular-activated-carbon-gac-vs.-activated-carbon-block-cb-water-filters)
- [How to Choose CTO vs GAC Carbon Filters – Brother Filtration](https://www.brotherfiltration.com/how-to-pick-cto-gac/)
- [GAC Water Treatment Filter Information – Minnesota Dept. of Health](https://www.health.state.mn.us/communities/environment/hazardous/topics/gac.html)
- [Sediment Filter Micron Ratings Explained – Mid Atlantic Water](https://midatlanticwater.net/blogs/faqs/sediment-filter-micron-ratings)
- [Sediment Filters: Which is Best? – Pure Water Products](https://www.purewaterproducts.com/articles/sediment-filters)
- [How Many Microns Should Your Water Filter Be? – Fresh Water Systems](https://www.freshwatersystems.com/blogs/blog/how-many-microns-should-your-water-filter-be)

### UV
- [How to Maintain Your UV System – Fresh Water Systems](https://www.freshwatersystems.com/blogs/blog/how-to-maintain-your-uv-system)
- [How to Replace a UV Lamp – ESP Water](https://www.espwaterproducts.com/how-to-replace-a-uv-lamp/)
- [UV Water Filter Installation Guide – Nordic Tec](https://nordictec-store.com/blog/post/connection-installation-of-uv-water-filter-at-home-uv-lamp-mounting-and-usage-instructions-nordic-tec)

### System form factors and Israeli vendors
- [Under Sink vs. Countertop Water Filters – Aquasana](https://www.aquasana.com/info/under-sink-vs-countertop-water-filters-pd.html)
- [Whole House vs. Under Sink Water Filters – Aquasana](https://www.aquasana.com/info/whole-house-vs-under-sink-water-filter-pd.html)
- [כיצד לבחור בר מים תת-כיורי – Unito](https://www.unitostore.co.il/blogs/%D7%9B%D7%99%D7%A6%D7%93-%D7%9C%D7%91%D7%97%D7%95%D7%A8-%D7%91%D7%A8-%D7%9E%D7%99%D7%9D-%D7%AA%D7%AA-%D7%9B%D7%99%D7%95%D7%A8%D7%99-1/%D7%9B%D7%99%D7%A6%D7%93-%D7%9C%D7%91%D7%97%D7%95%D7%A8-%D7%91%D7%A8-%D7%9E%D7%99%D7%9D-%D7%AA%D7%AA-%D7%9B%D7%99%D7%95%D7%A8%D7%99)
- [בר מים תת כיורי – מי גל](https://www.galpure.co.il/%D7%91%D7%A8-%D7%9E%D7%99%D7%9D-%D7%AA%D7%AA-%D7%9B%D7%99%D7%95%D7%A8%D7%99-%D7%97%D7%9D-%D7%A7%D7%A8-%D7%A1%D7%95%D7%93%D7%94.html)
- [בר מים מומלץ – poenta comparison guide](https://www.poenta.co.il/article/water-devices-comparison/)
- [merital – בר מים תת כיורי category](https://www.merital.co.il/c/%D7%9E%D7%99%D7%A0%D7%99_%D7%91%D7%A8_%D7%AA%D7%AA_%D7%9B%D7%99%D7%95%D7%A8%D7%99)

### Water quality in Israel
- [Chemical Parameters in Drinking Water – Environment and Health Fund Israel](https://www.ehf.org.il/en/drinking_water)
- [Water Quality Monitoring System – Israel Ministry of Health](https://www.gov.il/en/service/water-quality-monitoring-system)
- [דף מידע – מגנזיום, סידן וקשיות במי שתייה – Israel Ministry of Health](https://www.gov.il/BlobFolder/reports/magnesium-calcium-drinking-water-supply-systems-survey-2023/he/files_publications_units_environmental_health_Magnesium-calcium-drinking-water-info.pdf)
- [Magnesium Deficiency in Tap Water in Israel: The Desalination Era – ScienceDirect](https://www.sciencedirect.com/science/article/abs/pii/S0011916417313401)
- [Tap Water – Clearly Healthy – Efsharibari (Ministry of Health)](https://efsharibari.health.gov.il/en/eat-healthy/healthy-nutrition/beverages/tap-water/)
- [Water Supply and Sanitation in Israel – Wikipedia](https://en.wikipedia.org/wiki/Water_supply_and_sanitation_in_Israel)
- [מצב האבנית בישראל ואיך מתמודדים איתה – סוגרים שבוע](https://sogrimshavua.co.il/%D7%9E%D7%A6%D7%91-%D7%94%D7%90%D7%91%D7%A0%D7%99%D7%AA-%D7%91%D7%99%D7%A9%D7%A8%D7%90%D7%9C/)
- [מים קשים ומים רכים – שטרנ'ס קפה](https://www.sterns.co.il/blogs/technical-articles/water-hardness)

### Replacement schedules
- [Home Water Filter Replacement Schedule – All Filters](https://www.allfilters.com/blog/water-filter-replacement-schedule)
- [How Often to Change Water Filter Cartridges – DelOzone](https://delozone.com/how-often-change-water-filter-cartridges/)
- [The Lifespan of Polyphosphate Silica Phosphorus Crystals – KDF55](https://www.kdf55.com/news/the-lifepan-of-polyphosphate-silica-phosphorus-crystals.html)

### Fittings and compatibility
- [BSP vs NPT – UK Water Filters](https://www.uk-water-filters.co.uk/pages/water-filter-connectors-bsp-vs-npt)
- [How to Determine Pipe Thread Type and Size – Fresh Water Systems](https://www.freshwatersystems.com/blogs/blog/how-to-determine-pipe-thread-type-and-pipe)
- [John Guest Speedfit Fittings – Water Filters Online](https://www.waterfiltersonline.com/parts-department/john-guest-speedfit-fittings.html)
