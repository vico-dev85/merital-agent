# Product Relationships & Catalog Insights

Generated from 472 scraped JSON files under `webapp/scraped-site/products/`.

## Overview

- **Total products analyzed:** 472
- **Products with at least one compatibility phrase extracted:** 307 (65%)
- **Products where no brand family was detected:** 125 (26%)
- **Thin descriptions (<200 chars):** 61

### Role distribution (inferred from title + breadcrumbs)

- `main_unit`: 86
- `replacement_part`: 105
- `unknown`: 164
- `accessory`: 117

### Installation complexity (explicit in description)

- `unknown`: 386
- `diy_friendly`: 78
- `technician_recommended`: 8

> Only **78 products (~16%)** have explicit DIY-friendly language; **8 products** explicitly require a technician. The remaining 386 say nothing about installation, which is itself a finding — the agent cannot confidently answer install questions for most SKUs without defaulting to 'ask the store' or citing the install policy page.

## Top 15 product families by catalog size

Measured as number of products the heuristic assigned to each brand/model family.

| Family | # products | Notes |
|---|---|---|
| `rop_domo` | 110 | ROP DOMO (אוסמוזה) |
| `tami4_generic` | 89 | תמי 4 (כללי) |
| `noga` | 52 | נוגה (Noga Water) |
| `aquaphor` | 46 | Aquaphor |
| `microfilter` | 44 | Microfilter (M9) |
| `tami4_primo` | 42 | תמי 4 פרימו |
| `omnipure` | 38 | Omnipure |
| `amiad_sapir` | 23 | עמיעד ספיר |
| `tami4_bubblebar` | 23 | תמי 4 באבל בר |
| `amiad_generic` | 22 | עמיעד (כללי) |
| `tami4_family` | 20 | תמי 4 פמלי |
| `tami4_edge` | 17 | תמי 4 אדג' |
| `brita` | 8 | BRITA (קנקני סינון) |
| `hamat` | 8 | חמת |
| `klearbar` | 6 | קליר בר (Klearbar) |

> The long tail of **Tami4** (primo+family+bubblebar+edge+generic = 191 product rows) shows the catalog is built around Tami4 compatibility. Any improvement to Tami4 family disambiguation has outsized impact.

## Top 5 actionable findings

### 1. Tami4 compatibility is fragmented across 5 sub-families with heavy overlap

- `tami4_primo`: 42 products, `tami4_family`: 20, `tami4_bubblebar`: 23, `tami4_edge`: 17, `tami4_generic`: 89
- Many SKUs appear in 2-3 of these (e.g. filter sets marketed as 'פרימו / פמלי / באבל בר'). The agent needs the **union view** (flat compatibility index in `product-relationships.yaml`) or it will show only one family and miss the others.
- Disambiguation question the agent should learn: *'סט שנתי מלא (פילטר + UV), רק פילטר להחלפה, או ברז / חלק חלופי?'*

### 2. ROP DOMO is 110 rows — the biggest single family, but mostly replacement parts

- 110 products under ROP DOMO, heavily skewed to replacement filter sets (yearly, bi-annual, individual stages) and membranes. Only a few are actual full systems.
- The agent currently cannot answer 'I own ROP DOMO 500, which replacement set do I need?' without the family block we just generated — `vocabulary.yaml` alone doesn't surface the replacement SKUs.

### 3. A large 'unknown family' bucket (125 products, 26%) — likely hardware/accessories not branded

- 125 products have no detectable brand. Many are generic fittings, taps, small inline filters, quick-connect adapters, universal cartridges.
- These are hard for the agent to recommend contextually (*'which accessory fits my bar?'*) because the description doesn't name a system. This is a **data quality gap**, not a bot problem.
- Action: consider manually labelling the top 20 'unknown family' best-sellers with a target system, or ask the store to add compatibility tags in the admin.

### 4. 307 products (65%) contain an explicit compatibility phrase, but only ~40% cleanly resolve to a known family

- The regex pass found phrases like 'תואם תמי 4', 'מתאים לפמלי/פרימו', 'ל־Morion' in 307 descriptions.
- Of those, 182 cleanly map to a known family ID. The rest say things like 'תואם לכל מערכות 10 אינץ׳' — *category-level* compatibility, not device-level.
- Recommendation: add a `generic_10_inch_sump` virtual family for those, so the agent can answer 'any standard 10-inch housing' questions with confidence.

### 5. Very few products document whether installation needs a technician

- 82% of products say **nothing** about installation. Only 8 products explicitly require a technician.
- This is risky: the agent will confidently recommend a pricey ROP DOMO system without warning the customer about plumbing work. Install advisory should come from a **separate knowledge file** (`domain.md` already has some of this), not from per-product description mining.

## Products with NO compatibility info (sample of 20)

These are replacement/accessory items the agent will struggle to recommend — the description never says what system they fit.

| SKU | Title (truncated) |
|---|---|
| `3Z1671ZH7A` | 2 סטים של מסננים למיני בר קומפקט - מסננים למיני בר קומפקט |
| `37FR248` | M9 - מסנן החלפה חום - Microfilter - MicroFilter |
| `VPJM42QNWJ` | Aquaphor Morion RO-101S + ברז משולב ללא חור בשיש |
| `1LHEF2PHYB` | K3 פילטר להחלפה ל Aquaphor RO-70S - מסננים לאוסמוזה הפוכה |
| `HRCCHRPPHI` | סט החלפה למערכת 3 Noga TX - Noga Water | מריטל טיהור מים |
| `8UPEXG4CFG` | ערכת החלפה למערכת פיורלי Purely Big - Purely |
| `39PLL1JBAR` | מיכל אגירה לאוסמוזה קטן 3.2 גלון/12 ליטר RO-122 |
| `avizar14` | מיכל אגירה לאוסמוזה הפוכה - 4.4 גלון / 18 ליטר RO-132 |
| `TDS` | מודד מוליכות TDS - מחברים ואביזרים להתקנה |
| `8P6C714N46` | בית מסנן 10 |
| `XPCSAMNC1Q` | בית פיה לתמי 4 פמילי ופמילי טאצ - חלקי חילוף לתמי4 |
| `O9P2XFG6YB` | ברז הזנה |
| `NW5101` | ברז הזנה מפצל |
| `UNC30PNWZG` | ברז הזנה מפצל |
| `NW5102` | ברז הזנה מפצל |
| `SQC2CP0OL4` | ברז חשמלי למיני בר קומפקט - חלקי חילוף למיני בר |
| `34R04WWZ6Q` | ברז מים לתמי4 תת כיורי - חלקי חילוף לתמי4 |
| `Y502377V34` | גומיה הברגה בית סנן (בכניסה לבית או מתחת לכיור) |
| `GC2AQM6O61` | גומיה  אטם הדראולי ספיר עמיעד - בתוך המסנן |
| `J6JA12W30I` | גומיה למסנן ספיר עמיעד  - הברגה O-RING | מריטל טיהור מים |

...and 58 more.

## Products that straddle 3+ families

These are correctly multi-compatible (e.g. a filter set explicitly listed as 'fits Primo + Family + Bubble Bar'). They will appear under multiple family blocks in the YAML.

| SKU | Title | Families |
|---|---|---|
| `2LH4UZG7BF` | אוסמוזה הפוכה  Aquaphor RO-101S + עמיעד קומפקט | aquaphor, amiad_sapir, amiad_generic |
| `E79HC5L8KO` | ברז חשמלי יחיד לתמי 4 (פמלי / פרימו) - חלקי חילוף לתמי4 | tami4_primo, tami4_family, tami4_generic |
| `J2TQKWM1ED` | ברז חשמלי כפול לתמי 4 (פמלי / פרימו) - חלקי חילוף לתמי4 | tami4_primo, tami4_family, tami4_generic |
| `WYNQR6JYV0` | ברז מים חם / קר להחלפה בתמי 4 אדג Edge - חלקי חילוף לתמי4 | tami4_primo, tami4_bubblebar, tami4_edge, tami4_generic |
| `C729H2F5HI` | זוג מסנים FPB התואם פרימו / פמלי / באבל - פילטרים לתמי4 | tami4_primo, tami4_family, tami4_bubblebar, tami4_edge, tami4_generic |
| `KUVMVTBLVV` | מאוורר למתקן תמי 4 פרימו / פמלי - חלקי חילוף לתמי4 | tami4_primo, tami4_family, tami4_generic |
| `17GE0HOVY6` | מחבר זווית סילקון 8/8 למיכל מים חמים - חלקי חילוף לתמי4 | tami4_primo, tami4_bubblebar, tami4_generic |
| `J7B4SXA386` | מיכל מים חמים – תמי 4 (1800W) - חלקי חילוף לתמי4 | tami4_primo, tami4_family, tami4_generic |
| `NRNKJDXEBK` | מנורת UV לתמי4 Edge - פילטרים לתמי4 | מריטל טיהור מים | tami4_primo, tami4_bubblebar, tami4_edge, tami4_generic, rop_domo |
| `LK3OOZ2CSA` | מנורת UV מקורית לתמי4 פמילי / פרימו / באבל-בר / Edge | tami4_primo, tami4_bubblebar, tami4_edge, tami4_generic |
| `AX78A1ZMSP` | מנורת UV תואמת לתמי4 פמילי / פרימו / באבל-בר | tami4_primo, tami4_bubblebar, tami4_generic |
| `HQPGOODXZJ` | מנורת UV תואמת מיני בר תמי4 - פילטרים לתמי4 | tami4_primo, tami4_family, tami4_generic |
| `FPB` | מסנן FPB התואם פרימו / פמלי / באבל - פילטרים לתמי4 | tami4_primo, tami4_family, tami4_bubblebar, tami4_edge, tami4_generic |
| `FDHMVP4RA5` | מסנן פילטר פנימי תואם תמי 4 - פילטרים לתמי4 | tami4_primo, tami4_bubblebar, tami4_edge, tami4_generic |
| `tami4wo1` | מעקף וערכת החלפה תואם תמי4 עם תו תקן - פילטרים לתמי4 | tami4_primo, tami4_family, tami4_generic, microfilter |

## Top 20 new vocabulary terms mined from descriptions (filtered for quality)

Category-worthy phrases that appear in many product descriptions and are not already in `vocabulary.yaml`. Instructional text like "the new filter", "the system has not been used" was filtered out. Full list in `webapp/lib/agents/tenants/merital/knowledge/vocabulary-additions.yaml`.

| Phrase | Count | Suggested canonical | Category |
|---|---|---|---|
| טיהור מים | 57 | מערכת טיהור מים | main_unit |
| סינון מים | 49 | מערכת סינון מים | water_purifier |
| סינון כלור | 42 | מסנן פחם פעיל | carbon_filter |
| מערכת אוסמוזה הפוכה | 34 | מערכת אוסמוזה הפוכה | ro_system |
| סט פילטרים | 33 | סט פילטרים תואם | replacement_cart |
| טיהור תת כיורי | 32 | מערכת תת כיורית | undersink |
| קידוח בשיש | 31 | התקנה הדורשת קידוח | install_note |
| תת כיורית | 30 | מערכת תת כיורית | undersink |
| מסנן משקעים | 26 | מסנן משקעים | sediment_filter |
| מערכת טיהור תת כיורית | 24 | מערכת תת כיורית | undersink |
| מערכת טיהור מים | 23 | מערכת טיהור מים | main_unit |
| מערכת טיהור וסינון | 19 | מערכת טיהור מים | main_unit |
| מסנן פוליפרופילן | 14 | מסנן משקעים | sediment_filter |
| מסנן קו | 13 | מסנן קו | inline_filter |
| סינון פחם | 12 | מסנן פחם פעיל | carbon_filter |
| מסנן מקדים | 11 | מסנן משקעים | sediment_filter |
| סינון ראשוני | 10 | מסנן משקעים | sediment_filter |
| מגש טפטוף | 9 | מגש טפטוף | accessory |
| פחם דחוס | 8 | מסנן פחם בלוק | carbon_filter |
| מסנן חלקיקים | 8 | מסנן משקעים | sediment_filter |

## Estimated retrieval-quality impact

- **Biggest win:** explicit family grouping for Tami4 sub-models. Currently the agent sees 191 individual Tami4 rows and no structure — it often surfaces the wrong replacement set for the wrong model. The new `product-relationships.yaml` gives the agent a deterministic answer to 'which filter for my Primo?' without relying on vector similarity.
- **Second win:** 307 extracted compatibility phrases become ground-truth 'does X fit Y?' answers the agent can quote. Previously the agent had to infer this from vector-retrieved chunks that often omitted the key phrase.
- **Low-cost win:** 20+ new vocabulary aliases lift BRITA/Aquaphor/Noga brand normalization, which should reduce 'no results' cases on queries that use Hebrew alt-spellings or shorthand.
- **Unresolved gap:** ~125 products have no detectable family — the agent still can't recommend these contextually. This is a catalog-labelling problem, not a bot problem; flag for the store owner.

## Next steps for integration

1. Human-review `product-relationships.yaml` — especially the `disambiguation_question` for each family. They're conservative suggestions; some families need the store's actual voice.
2. Merge `vocabulary-additions.yaml` into `vocabulary.yaml` after dedup + manual edit pass.
3. Expose the flat `compatibility_claims` map as a tool to the agent (e.g. `check_compatibility(sku, target_system)`) so it can answer 'does this fit X?' deterministically.
4. Flag the 125 no-family products to the store owner as a labelling request.
