# Category Analysis Insights — merital.co.il

Generated: 2026-04-11
Source: `webapp/scraped-site/categories/*.json` (96 files)
Output: `webapp/lib/agents/tenants/merital/knowledge/site-categories.yaml`

## Summary stats

| Metric | Value |
|---|---|
| Total category pages scraped | 96 |
| Categories with meaningful Hebrew description | 40 / 96 (42%) |
| Categories with empty `description_text` | 56 / 96 (58%) |
| Categories with zero products | 6 / 96 |
| Sum of `product_count` across all categories | 1,912 (product_count mentions, heavy duplication — the real catalog is ~530 unique products per Algolia) |
| Average products per category | 19.9 |
| Hierarchy depth found in scraped data | **1 (flat)** — see finding #1 below |

## Product type distribution (inferred from names + top products)

| product_type_hint | Count |
|---|---|
| `replacement_part` | 58 |
| `mixed` | 20 |
| `main_unit` | 17 |
| `service` | 1 |
| `accessory` | 0 (folded into `replacement_part` by the heuristic) |

**Takeaway**: the site is dominated by replacement-part SKUs — the agent will spend most of its time helping customers find compatible filters/cartridges, not selling new systems. Prompt tuning should reflect this.

## Finding 1 (MOST IMPORTANT): the scraper did not capture a real hierarchy

Every scraped category page contains **the same 30-link megamenu** as `subcategory_links` (82 of 96 files share an identical set, and the remaining 14 differ only by whether a brand excludes itself from its own link list).

**Implication**: true parent/child relationships cannot be reconstructed from this scrape. The site is effectively **flat** — there are 30 "canonical" top-level categories (the megamenu) plus ~66 additional tag-style category pages that exist in the DB but are not nav-exposed. The YAML's `hierarchy` section is therefore a **thematic grouping we invented** (9 themes), not a mirror of the site's own taxonomy.

**Follow-up for the cousin**: confirm whether the site stores any real parent/child relationship in the CashCow backend. If yes, we need a separate data pull. If no, the current 9-theme grouping in `site-categories.yaml` is the right abstraction.

## Finding 2: massive duplication / legacy URLs

At least **11 of the 96 categories are duplicates or near-duplicates** of other categories. Worth flagging to the cousin for cleanup:

Exact or near-exact product-list duplicates:

| Category A | Category B | Overlap |
|---|---|---|
| `/c/Microfilter_0SDDA_U9L24` "MicroFilter" | `/c/microfilter_water` "Microfilter" | Jaccard 1.00 — same brand, two URLs |
| `/c/מסננים לעמיעד מניעת אבנית_B0RCP` | `/c/סט_החלפה_עמיעד_65X9R` | Jaccard 1.00, 11/11 products |
| `/c/אוסמוזה_חשמלית` "ROP DOMO 500" | `/c/סט_אוסמוזה_הפוכה_4_שלבים` | Jaccard 1.00, 4/4 — the scraper surfaced the same set |
| `/c/חלקים_למערכות_עמיעד` | `/c/עמיעד_פתרונות_אבנית` | Jaccard 0.89, 16/18 |

Name-level near-duplicates (same concept, different URL):

- `אוסמוזה הפוכה` vs `קטגוריה אוסמוזה הפוכה` — classic "admin accidentally created two"
- `פילטרים` vs `פילטרים ומסננים`
- `סינון תת כיורי` (slug `סינון_תת_כיורי`) vs `סינון תת כיורי` (slug `מערכת_תת_כיורית`)
- `מערכות טיהור מים` vs `מערכות טיהור מים ואוסמוזה`
- `פילטר אבנית בכניסה לבית` vs `מסננים לאבניתון בכניסה לבית`
- `Microfilter` (two URLs, above)
- Several `NogaWater*` pages (`Noga_Water`, `Noga-TX`, `NogaWaterFilters`, `NogaWaterQuickTX`) — 4 separate pages for the same brand
- Four separate "סט פילטרים למערכת N שלבים" pages that look like they should be subcategories of one "RO stage kits" parent

**Recommendation**: the agent should treat these as synonyms — the `keywords_synonyms` field in the YAML handles this, but the cousin should be told about the cleanup opportunity. If he consolidates on his side, we re-scrape.

## Finding 3: the category tag count is much larger than the product catalog

We have 96 category pages for what Algolia says is ~530 products. That's roughly one category per 5.5 products — a lot of taxonomic overhead. Many low-count categories (2–7 products) are effectively "tags" created for a single landing page or ad campaign:

- `סט פילטרים למערכת 3 שלבים` (2 products)
- `פתרונות טיהור מים לאקווריום` (2)
- `מערכת מבית עמיעד` (2)
- `סט פילטרים למערכת 3+2 שלבים` (2)

Most of these have *rich descriptions* (700–900 chars) but only 2–4 products — suggesting they exist as SEO landing pages, not nav categories. The agent should probably NOT link customers here unless the question is extremely specific.

## Categories with empty descriptions (49 categories that have products but no description text)

The cousin should fill descriptions for the high-value ones. Sorted by product_count:

**Highest priority (20+ products, empty description):**

1. `כל ערכות ההחלפה` (48)
2. `MicroFilter` `/Microfilter_0SDDA_U9L24` (47)
3. `חלקי חילוף לתמי4` (47)
4. `ערכות החלפה` (46)
5. `מחברים ואביזרים להתקנה` (45)
6. `מסננים למיני בר` (41)
7. `NogaWaterQuickTX` (40)
8. `פילטר קו` (37)
9. `מערכות טיהור מים ואוסמוזה` (36)
10. `חלקים למערכות עמיעד` (31)
11. `NogaWaterFilters` (31)
12. `פילטרים למכונות קפה` (28)
13. `מסננים לאבניתון בכניסה לבית` (25)
14. `פילטר אבנית בכניסה לבית` (25)
15. `מסננים למיקרופילטר M9` (24)
16. `אביזרים לאוסמוזה הפוכה` (23)
17. `מערכות טיהור מים` (23)
18. `מסנן חיצוני למיני בר` (22)
19. `חידוש תמי4` (22)
20. `מסננים לעמיעד מניעת אבנית` (21)

**Medium priority (10–19 products, empty description):** `מניעת אבנית אחרי השעון מים` (19), `מסננים למיקרופילטר U1` (16), `סינון מתחת לכיור` (15), `מערכות טיהור מים תוצרת ארה"ב` (15), `טיהור מים עם תקן ישראלי` (14), `קטגוריה אוסמוזה הפוכה` (13), `QUICK7000 | Q7` (12), `שונות` (12), `מסננים לעמיעד ספיר מיני קומפקט` (11), `פילטרים למקרר` (10).

56 categories in total have empty `description_text`. The full list is in the YAML (grep for `description_he` absence).

## Zero-product categories (6 total — ignore or rename)

1. `Aqualink` — brand page but catches no products despite being in the master nav. Likely a routing/slug mismatch on the site.
2. `Wordpress` — system page, not a real category.
3. `ברזים ואביזרים` `/c/אביזרים_וחלפים_למטהרי_מים_ותמי4` — the master-nav link points here, but it's empty; the real "accessories" content lives at `/c/אביזרים_וחלקי_חילוף` (48 products). **Menu is broken.**
4. `מבצעי נובמבר` — Black Friday promo page, currently empty (scraped post-season).
5. `מותגים` — brands umbrella, empty.
6. `פילטרים ל Aqualink` — ghost page.

**Recommendation**: the agent should NEVER link to these 6. The YAML's `when_to_recommend` fields already warn against them ("לא להשתמש בהפניה ישירה").

## Top 10 categories by product count (canonical reference)

| # | Products | Name (Hebrew) | URL |
|---|---|---|---|
| 1 | 48 | חלפים - הכל | /c/אביזרים_וחלקי_חילוף |
| 2 | 48 | כל ערכות ההחלפה | /c/כל_ערכות_ההחלפה |
| 3 | 48 | פילטרים לתמי4 | /c/מיני-בר-ותמי4 |
| 4 | 47 | MicroFilter | /c/Microfilter_0SDDA_U9L24 |
| 5 | 47 | חלקי חילוף לתמי4 | /c/חלקי_חילוף_לתמי4 |
| 6 | 47 | מסננים למיני בר תמי4 | /c/פילטר_לתמי_4 |
| 7 | 46 | מסננים למניעת אבנית | /c/מניעת_אבניתע_ערכות_החלפה |
| 8 | 46 | ערכות החלפה | /c/ערכות_החלפה |
| 9 | 45 | מחברים ואביזרים להתקנה | /c/מחברים_ואביזרים_להתקנה |
| 10 | 45 | Microfilter | /c/microfilter_water |

**Observation**: 3 of the top 10 (`חלפים - הכל`, `כל ערכות ההחלפה`, `ערכות החלפה`) are generic "all replacement parts" buckets — likely CashCow auto-generated. They're high volume but low signal for RAG. The agent should prefer the more specific categories at rank 3–6 (תמי4-specific) when the customer's question matches.

## Recommendations for prompt injection

The `site-categories.yaml` is ~360KB of text, way too large to inject in full. Instead, inject a **compact category map** in the system prompt — one line per canonical category with: Hebrew name, URL, and a 5-word English hint. Use the full YAML only via a tool call (`lookup_category(name_he)`).

**Priority categories the agent MUST know by heart (inject these in the system prompt):**

1. **Tami 4 umbrella**: `מיני-בר-ותמי4`, `חלקי_חילוף_לתמי4`, `פילטר_לתמי_4`, `ערכת_התקנה_לתמי4`, `חידוש_תמי4`
2. **Reverse Osmosis umbrella**: `אוסמוזה-הפוכה`, `ערכת_החלפה_לאוסמוזה_הפוכה`, `אוסמוזה_חשמלית` (ROP DOMO), `אסמוזה_הפוכה_ללא_חור_בשיש_-_לדירות_שכורות`
3. **Mini Bar umbrella**: `מיני-בר-מים`, `מיני_בר_תת_כיורי`, `מסננים_למיני_בר`, `חלקי_חילוף_למיני_בר`
4. **Limescale umbrella**: `אבניתון`, `מניעת-אבנית`, `עמיעד_פתרונות_אבנית`, `מסננים_בכניסה_לבית__אחרי_השעון`
5. **Coffee/Fridge filters**: `פילטרים_למכונות_קפה`, `פילטרים_למקרר_TR3GW`, `פילטר_קו`
6. **Installation/Service**: `מחברים_ואביזרים_להתקנה`, `ברזים_למערכת_טיהור_מים`, `תיקונים-ותחזוקה`
7. **Brands the customer might ask for by name**: `Aquaphor`, `Noga_Water`, `BRITA`, `Bestmax`, `Everpure`, `Omnipure`, `Sanyo_Aqua_Fresh`, `Microfilter`, `SmartFilter`, `KalyxX`, `Purely`, `PUREAL`, `Demikal`, `Aqualink`, `צלול`

That's ~30 categories, which is exactly the set of the site's canonical megamenu — the cousin's own taxonomy is the right injection target. The other ~66 tag-style categories should be reachable ONLY via tool lookup.

**Injection format suggestion** (Hebrew + slug + one-line when-to-use):

```
- תמי 4 / פילטרים → /c/מיני-בר-ותמי4  (customer asks about Tami 4 filters/cartridges)
- אוסמוזה הפוכה → /c/אוסמוזה-הפוכה  (customer asks about RO systems)
... etc
```

## Surprising findings

1. **`עמוד ראשי` ("Home page") is a category with 6 products** — someone accidentally created a category called "homepage" and attached products to it. The agent should treat this as garbage.

2. **`שונות` ("Miscellaneous") has 12 products including `פילטר MAZE מקורי לתמי4 Edge`** — a real product hidden in a dumping-ground category. The cousin should move those 12 items into the proper Tami 4 subcategories.

3. **`מציאון` ("Deals") contains `טוחן אשפה 1.25 כ"ס GrindMaster`** — a garbage disposal. This is wildly off-catalog for a water filtration store and suggests the store may have a secondary product line the cousin hasn't mentioned. Worth asking about.

4. **`פתרונות טיהור מים לאקווריום` exists but has only 2 products** — there is a real aquarium-segment customer base being underserved. Could be an upsell angle for the cousin.

5. **Five separate `סט פילטרים למערכת N שלבים` pages** (2, 2+1, 3, 3+1, 3+2 stages) — these are all the same concept (RO replacement kits grouped by stage count). They have 2–4 products each but ALL have rich 700–900-char Hebrew descriptions. These are SEO landing pages, not real nav categories. The agent should consolidate them when responding.

6. **NogaWater brand has 4 separate category pages** (`Noga_Water`, `Noga-TX`, `NogaWaterFilters`, `NogaWaterQuickTX`) with overlapping products. This is the single worst duplication in the scrape — the cousin should merge these.

7. **`BRITA` is only 12 products** despite being a major global brand with rich description — suggests Merital imports a narrow subset (PURITY C50/C150/C300 for commercial use). Worth calling out: BRITA customers should be told "we carry the PURITY line for commercial coffee machines, not the consumer jug products."

8. **Top category descriptions frequently contain contact info** (phone, email, WhatsApp number). The agent must strip these out when citing a description back to the customer — otherwise the bot will accidentally advertise a competing channel on every turn.

## Data gaps / blockers

- **No real product data here** — we only have product *titles* and URLs per category. For actual specs, compatibility matrices, and prices, the agent needs the Algolia index (already documented in reference_merital_algolia.md) or the separate `scraped-site/products/` directory if it exists.
- **Description quality is uneven** — some categories have rich 900-char marketing copy, others are empty. The 49 empty ones with 10+ products are the biggest content gap; ask the cousin if he can batch-fill them.
- **URL patterns are inconsistent** — some use `_` as separator (`חלקי_חילוף_לתמי4`), some use `-` (`מיני-בר-מים`), some use spaces (`מסננים לעמיעד מניעת אבנית_B0RCP`). This will make deterministic URL construction hard; the agent must look up URLs from the YAML instead of constructing them.
- **Trailing hash suffixes on some slugs** (`_HD5TZ`, `_65X9R`, `_TR3GW`, `_B0RCP`, `_Q0FQT`, `_YI7XY`, `_ZYRGW`, `_2S66D`, `_8D97B`, `_UG9B9`, `_AQUVP`, `_PDP4V`, `_6W6LT`) — these look like CashCow auto-generated collision suffixes. They're stable (confirmed present across the scrape), so URLs from the YAML will keep working. The `canonical_slug` field strips them for readability.
