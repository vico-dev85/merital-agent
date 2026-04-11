# Site Research: merital.co.il

This file documents everything we learned about the customer's site by inspecting it directly via WebFetch. Conducted 2026-04-10. Re-verify before building if more than a few weeks have passed.

## URL and platform

- **URL**: https://www.merital.co.il/
- **Platform**: **CashCow** (Israeli e-commerce SaaS)
- **Store ID**: `7108` (visible in the page's JavaScript variables)
- **Detection signals**: class names like `cc-page-type-*`, JS variables like `cc_page_info`, API endpoints `/tab/`, `/user/`
- **Known platform aliases**: קאש קאו

## What CashCow is

- Israeli SaaS platform for online stores
- Founded as a small/midsize business solution
- Integrates with Wix, WordPress, PayPal
- Target user: non-technical store owners
- **No public API found** in our research. The platform's API surface seems to be storefront-only, not partner-integration. **MUST CONFIRM WITH THE CUSTOMER** whether webhooks, exports, or admin-side automation exist.

## Niche

**Water filtration / purification** — narrow, technical, B2C with some B2B.

Categories observed:
- אוסמוזה הפוכה (reverse osmosis)
- טיהור מים (water purification)
- מניעת אבנית (scale prevention)
- מיני בר מים (mini water bar)
- פילטרים (filters) — with 13+ subcategories by brand and system type
- ברזים ואביזרים (faucets and accessories)

## Languages

- **Primary**: Hebrew
- **Secondary**: English brand names (Noga, KalyxX, DOMO, GrindMaster)
- **Alt option**: Russian (visible in navigation — small subset of pages)

The bot must handle Hebrew naturally. Russian support is probably v2 or never.

## Catalog size

- **~270 URLs** in the sitemap (mix of products, categories, info pages)
- **Estimated 100-200 actual products** (excluding categories and static pages)
- **Confirm exact count** when we get catalog access

## URL structure

| Path pattern | What | Example |
|---|---|---|
| `/p/[hebrew-name]` | Individual product | `/p/אוסמוזה_חשמלית_ROP_DOMO_500` |
| `/c/[hebrew-name]` | Category page | `/c/אוסמוזה-הפוכה` |
| `/page/[hebrew-name]` | Info / blog page | `/page/אודותינו` |

URLs use URL-encoded Hebrew characters. Underscores in product paths, hyphens in category paths.

## Sitemap

- **URL**: `https://www.merital.co.il/crowlers/sitemap` (note the typo: "crowlers" not "crawlers")
- Standard XML sitemap, listing all products, categories, and info pages
- Listed in `robots.txt`

## robots.txt

- Blocks specific bots: MJ12bot, Libwww-perl, Amazonbot
- Does NOT block general crawlers
- Sitemap declared at the path above

## Product page structure (from sample)

Sample product: **ROP DOMO 500 reverse osmosis** (`/p/אוסמוזה_חשמלית_ROP_DOMO_500`)

| Field | Present? | Notes |
|---|---|---|
| Hebrew title | Yes | "אוסמוזה חשמלית ROP DOMO 500" |
| Price | Yes | ₪1,549.00 displayed |
| Description | Yes | Medium length |
| **Structured tech specs** | **NO** | No labeled "specifications" / "compatibility" sections |
| **JSON-LD Product schema** | **NO** | Not in HTML head |
| **Schema.org microdata** | **NO** | Not present |
| Stock / availability | In JS, not rendered HTML | Available via inventory-checking JS calls |
| Add-to-cart button | Yes | `button.add.showcheckout` class |
| Product SKU | Yes | Example: `LW066GTE9R` (separate from URL slug) |
| FAQ accordion | Yes | Topics: shipping, installation, user guides, cancellation |
| Image | Yes | Standard product images |

**Critical takeaway**: there's no structured tech-spec data on product pages. The bot will only know what the description text contains. For water filtration questions like "which filter for my undersink?" the bot needs more than what the public HTML offers.

This is **the make-or-break factor** for bot quality. Mitigations:
1. **Best**: Customer enriches descriptions with structured specs before launch
2. **OK**: Customer provides a supplementary CSV or doc with compatibility info that we add to embeddings
3. **Mediocre**: Bot answers with "we have these models, here's a link, please contact for compatibility" — useful but not magic

## Existing on-site features

### Algolia search

- **Search bar uses Algolia** (hosted search service) — modal-based, fast
- This is interesting because **Algolia stays in sync with the catalog automatically** (CashCow pushes updates)
- If we can get the cousin's Algolia App ID + search-only API key (often exposed in client JS), we can pull the entire product index in 1 API call
- Algolia could also be our **ongoing sync mechanism** — poll periodically, diff against our stored copy, re-embed only changes
- **Risks of depending on Algolia**: it's his Algolia account, his API keys, his plan. If he changes anything we break. Document it.

### Existing WhatsApp widget

- **There's already a WhatsApp chat button on the site**, phone number `055-966-1561`
- This is his current contact channel — confirms he treats WhatsApp as primary
- This is also the number that the bot will probably plug into via GreenAPI

## What we DON'T know

- **Exact product count** (sitemap says ~270 entries but mix of types)
- **Whether CashCow admin offers CSV export** — must ask customer
- **Whether CashCow has webhooks for product changes** — must ask customer
- **Whether the cousin has Algolia admin access** (vs read-only public keys)
- **Quality of product descriptions across the catalog** (sample of 1 isn't enough)
- **Stock awareness depth** — some categories may be drop-shipped
- **B2B vs B2C mix** — some products look like industrial equipment

## Three paths to get the catalog into our system

Ranked by quality:

1. **CSV export from CashCow admin** — Cleanest, complete data, but requires customer to do the export. Best path if available.
2. **Algolia API pull** — Fast, automatic sync via piggybacking on his existing search, but requires Algolia keys.
3. **Sitemap-driven scrape** — Crawl `/crowlers/sitemap`, fetch each product page, parse title/price/description/SKU. Slowest, brittle to layout changes, last resort.

**Decision pending answers from customer.**

## Sample product URLs (first 10 from sitemap)

These are decoded from URL-encoded Hebrew:

1. סט שלושה מסננים למערכת M11
2. אוסמוזה חשמלית ROP DOMO 500
3. מיכל אגירה לאוסמוזה
4. מסנן קרמי
5. מרכך מים IPS KalyxX Active
6. מרכך מים KalyxX BLUE LINE
7. טוחן אשפה 1.25 כס GrindMaster
8. סט החלפה 3 סננים Noga TRF
9. סנן מיקרוני NOGA Water
10. ממברנה 50 GPD

## Re-verification

This research was done by WebFetch on 2026-04-10. Before building, re-verify:
- Site is still up and structure unchanged
- Sitemap path still works
- Algolia keys (if used) still valid
- Catalog size hasn't drastically changed
