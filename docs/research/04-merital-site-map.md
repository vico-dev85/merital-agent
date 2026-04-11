# merital.co.il Site Map & Non-Product Content

**Research date**: 2026-04-11
**Method**: Direct WebFetch of sitemap and key non-product pages.

---

## ⚠️ Critical finding: Algolia coverage gap

The sitemap reveals **products on the live site that are NOT in the Algolia index** we've been using as our catalog source. Examples found in the sitemap:

- `/p/אוסמוזה_חשמלית_ROP_DOMO_500` — the exact product that caused Phase 3 retrieval confusion. It exists on the live site.
- `/p/מרכך_מים_IPS_KalyxX_Active` — **KalyxX IS sold on the site**, despite Algolia search returning zero KalyxX products
- `/p/מרכך_מים_KalyxX_BLUE_LINE` — another KalyxX product

**Implication**: our 486-product DB is incomplete. Some products exist on the live site but aren't in Algolia. For v1 this is acceptable (the bot will escalate on missing items), but it's worth mentioning to the cousin that his Algolia index isn't covering the full catalog. A supplementary sitemap-based scrape could close the gap in a future phase.

---

## Homepage summary

**Brand positioning**: "מוקד שרות" (service center) — merital emphasizes customer support and reliability over price.

**Tagline**: quality water that's "clean, healthy, and tasty" for Israeli households.

**Differentiator**: positions as a *small personal team* rather than a large impersonal company. Quote: *"not just a large company with automatic service, but a small team that knows your name, remembers the system we installed for you, and is always available to help."*

**Main nav categories**:
- טיהור מים (water purification)
- אוסמוזה הפוכה (reverse osmosis)
- מניעת אבנית (scale prevention)
- בר מים (water dispensers) — with countertop/under-sink subcategories
- פילטרים (filters) — 13+ brands including KalyxX, Aquaphor, Noga Water, BRITA, Omnipure
- ברזים ואביזרים (faucets and accessories)

**Trust signals**: multiple payment methods (CC, Google Pay, Apple Pay, Bit, PayBox), customer reviews, FAQ, WhatsApp integration.

**Languages available**: Hebrew (primary), Russian (Pусский) as alt.

---

## About the business

- **Name**: Merital / מריטל
- **Founded**: 1999 (25 years in business as of 2026-04-11)
- **Owner / chief technician**: Jacob / Yaakov / יעקב — actively does installations himself, has 25 years of field experience
- **Positioning**: personal service, long-term water quality partnership, available into evening hours
- **Service territory**: nationwide (Beersheba → Haifa), focus on central Israel

---

## Category tree (from sitemap /c/* URLs)

Around 80+ category URLs exist. Key categories observed:
- `/c/אוסמוזה-הפוכה` — reverse osmosis systems
- `/c/טיהור-מים` — water purification (umbrella)
- `/c/מניעת-אבנית` — scale prevention
- `/c/מיני-בר-מים` — **the formal category is "mini bar water"** (important for our vocab research — the catalog uses "מיני בר מים", customers often just say "מיני בר")
- `/c/פילטרים` — filters (umbrella)
- `/c/מסננים-לאוסמוזה-הפוכה` — RO replacement filters
- `/c/סינון-תת-כיורי` — undersink filtration
- `/c/Aquaphor` — brand category
- `/c/Everpure` — brand category
- `/c/Noga_Water` — brand category

Category naming convention: `/c/hebrew-name-with-hyphens` OR `/c/BrandName` for brand pages.

---

## Info pages (all `/page/*` URLs worth knowing about)

### Business / policies
- `/page/אודותינו` — About Us
- `/page/צרו_קשר` — Contact
- `/page/warranty` — Warranty
- `/page/משלוחים` — Shipping
- `/page/תקנון` — Terms of Service
- `/page/Ru` — Russian language landing
- `/page/אמון-הציבור` — "Public trust" page (probably certifications / guarantees)

### Educational content (GOLD for the bot — use as knowledge base)
- `/page/אוסמוזה_הפוכה_-_מידע_נוסף` — RO additional info (content is on a sub-page; mostly navigation)
- `/page/איך_למנוע_אבנית` — How to prevent scale
- `/page/טיהור_מים_למה_זה_חשוב` — Why water filtration matters
- `/page/למה_צריך_לשתות_מים` — Why you need to drink water
- `/page/מריטל_-_טיהור_מים_-_טיהור_פילטר_מים_-_סוגי_מערכות` — Types of water filtration systems
- `/page/המדריך_לקניית_מתקני_מים_בישיתיים` — Home water system buying guide
- `/page/מדריך-החלפת-פילטרים-למערכת-מים-תחת-כיוריות` — Undersink filter replacement guide
- `/page/תקלות-טיהור-מים` — Water filtration troubleshooting
- `/page/שרותי_מעבדה_ותיקוניים` — Lab & repair services
- `/page/בלוג` — Blog

### Transactional pages
- `/page/warranty`, `/page/Orders`, `/page/Payment`, `/page/CancelOrder`, `/page/BIT`, `/page/Feedback`, `/page/feedback2`, `/page/תקנון`, `/page/עמוד_ראשי`

### Note: deep educational content lives elsewhere
The on-site pages often REFERENCE educational content that actually lives at `https://crm.merital.co.il/guides/` — this is the cousin's own CRM product, and the DIY guides are hosted there. The main storefront pages are more marketing/navigation than deep content.

---

## Contact

| Channel | Value |
|---|---|
| Main phone | **072-2358877** |
| WhatsApp (business) | **055-9661561** |
| Email | (available on contact page, not extracted) |
| Warehouse address | **ספיר 38, פתח תקווה** (Sapir 38, Petach Tikva) |
| Warehouse note | Self-pickup by appointment only — contact Yaakov at **054-4515652** |

### Business hours

| Day | Phone hours | WhatsApp chat |
|---|---|---|
| Sunday–Thursday | until 20:00 | 09:00–18:00 |
| Friday | 09:00–14:00 | — |
| Saturday | closed | closed |

Note: the **055-9661561** WhatsApp number is the same one we saw in the site widget at the start of the project. This is what we'd plug into GreenAPI for production.

---

## Shipping & delivery policy (verbatim key points)

| Method | Cost | Free threshold | Delivery time |
|---|---|---|---|
| UPS locker (pickup point) | ₪25 | Free >₪249 | 2–5 business days |
| Courier | ₪39 | ₪25 >₪249 | 3–5 business days |
| Self-pickup (Petach Tikva or Kfar Saba) | Free | n/a | By appointment |

**Uncollected package penalty**: items held max 48 hours at pickup points; additional **₪25** charge if unclaimed and returned.

**Business days**: Sunday–Thursday only (excludes holidays and holiday eves). Sabbath/holiday service unavailable.

**Tracking**: customers receive tracking links via the courier system.

**Installation**: professional technician installation available as paid add-on, coordinated post-purchase.

---

## Warranty policy (verbatim key points)

- **Systems**: **12 months** warranty from date of receipt or authorized installation
- **Filters and bulbs**: **3 months** warranty only (shorter because consumables)
- **Installation by unauthorized technician → no warranty** (important rule to share with customers)
- **Repairs/replacements do NOT extend the original warranty period**
- **Warranty claim process**: customer registers with full name, phone, email, invoice number, purchase date → warranty certificate sent via email
- **Return shipping cost on warranty**: not explicitly specified in the excerpt I fetched

**For the bot**: when a customer mentions a warranty question, the key facts are: *12 months on systems, 3 months on filters, MUST be installed by an authorized technician, customer needs their invoice number.*

---

## Returns / cancellation policy

- Cancellation allowed per Israeli consumer protection law
- Dedicated cancellation form at `/page/ביטול_עסקה`
- Refund mechanism: credit back to original payment method ("זיכוי כספי לאמצעי התשלום")
- Only one coupon per transaction; promo codes can't be combined
- Product images are disclaimed as for illustration only — customer can cancel if there's significant discrepancy between image and received product

---

## Troubleshooting knowledge base (from `/page/תקלות-טיהור-מים`)

This is a direct knowledge base the bot can use to help customers self-diagnose before escalating.

### Emergency: water leak from RO or under-sink system
1. Close the small water inlet valve (blue or chrome colored) below the sink
2. Shut the valve on the storage tank head
3. Open the dispensing tap briefly to release trapped pressure

### Emergency: water leak from mini bar
1. Close the water supply valve
2. Unplug immediately (dry hands)

### Symptom: cloudy / milky white water
- **Cause**: tiny air bubbles trapped in new filters — this is **normal**
- **Test**: fill a glass and wait ~1 minute; if water clears from bottom to top, it's air
- **Resolution**: air dissipates within days of normal use (no action needed)

### Symptom: unpleasant taste or odor
- **Cause**: saturated carbon filter OR bacterial buildup in storage tank
- **Resolution**: replace filter set. For RO systems, sanitize tank every 2 years.

### Symptom: weak RO flow / no water from tap
- **First check**: is the storage tank full? Pressure-related diagnosis.
- (Fuller diagnostic content lives at crm.merital.co.il/guides/)

---

## Scale prevention positioning

Merital's scale prevention category is anchored by:
- **עמיעד פתרונות אבנית** (Amiad scale solutions) — featured as a prominent brand
- **פילטר אבנית בכניסה לבית** — whole-house entry-point scale filter as main nav item
- Installation via technician offered as part of purchase flow

The bot should recognize that customers mentioning "אבנית" (scale) are often in-market for Amiad-branded products or whole-house entry filters.

---

## Blog / guide content

There's a `/page/בלוג` entry in the sitemap, suggesting a blog exists. However, the deep DIY guides and educational content are primarily at **`https://crm.merital.co.il/guides/`** — which is a separate subdomain (likely the cousin's own CRM product). Worth noting but not part of our scope.

---

## Noteworthy observations

1. **Search is powered by Algolia** — confirmed from homepage analysis. The Algolia creds we extracted drive the same search the site visitors use.

2. **Algolia doesn't cover the whole catalog** — the sitemap has products that don't appear in our Algolia dump. The cousin may not realize this.

3. **The cousin's tone is warm and personal** — "small team that knows your name" — this should inform the bot's voice. The current bot tone is close to right but could be slightly warmer.

4. **25 years in business** is a significant trust signal — the bot can mention "מריטל פועלת מעל 25 שנה" when appropriate for building customer confidence, especially on warranty/reliability questions.

5. **The WhatsApp hours (09:00–18:00 Sun–Thu)** define when the bot should be most confident about *quick* human escalation. Outside these hours, the escalation message should say "he'll respond in the morning" or similar.

6. **Pickup warehouse in Petach Tikva** — relevant for self-pickup flow if a customer asks.

7. **Separate domains**: the main storefront is merital.co.il, the guides/knowledge base is crm.merital.co.il/guides/. Good to know for future "I need installation instructions" escalations.

8. **Russian language option** exists but is probably low-traffic. The bot should handle Russian messages if encountered (minor — defer to v2).

---

## Actionable items for Phase 6 (based on this research)

1. **Inject shop facts into the system prompt** — owner name (Yaakov), years in business (25+), warranty terms (12 months systems / 3 months filters), shipping thresholds (free >₪249), pickup location (Petach Tikva), WhatsApp hours. These let the bot answer policy questions directly without escalating every time.

2. **Add a `policyQA` capability** (the v1.1 item) — scrape the info pages once, embed them as a separate knowledge corpus in pgvector, and add a router step that catches policy questions (warranty/shipping/returns/hours/location) before productQA.

3. **Build a "shop facts" constants file** — static Hebrew/English facts about merital that the bot can always reference without retrieval. E.g., `lib/shop-facts.ts` with warranty terms, shipping thresholds, hours, etc.

4. **Flag to cousin**: Algolia index is missing products (ROP DOMO 500, KalyxX line, others). Worth mentioning in the first conversation — not as criticism, just as "hey FYI your search index might have some gaps."

5. **Use the troubleshooting content** as a knowledge base for product support questions. "My RO is leaking" → bot guides through the emergency procedure before escalating to Yaakov.
