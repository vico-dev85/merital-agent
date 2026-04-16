/**
 * Build product-knowledge.json — a connected knowledge file that enriches each
 * product family with live Supabase prices, installation guides, FAQ items from
 * scraped data, hero product picks, and item-type classification.
 *
 * Usage:
 *   npx tsx scripts/build-product-knowledge.ts
 *
 * Output:
 *   lib/agents/tenants/merital/knowledge/product-knowledge.json
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import {
  loadProductFamilies,
  type ProductFamilyItem,
} from '../lib/agents/tenants/merital/product-families-loader';
import { loadInstallationGuides } from '../lib/agents/tenants/merital/installation-guides-loader';

// ─── Types ──────────────────────────────────────────────────────────────────

type EnrichedProduct = {
  sku: string;
  title: string;
  price_ils: number | null;
  item_type: string;
  youtube_url: string | null;
  stock: number | null;
  distinguishing: string;
};

type HeroProduct = {
  sku: string;
  title: string;
  price_ils: number | null;
  item_type: string;
};

type GuideRef = {
  id: string;
  title_he: string;
  source_url: string;
};

type FaqItem = {
  question: string;
  answer: string;
  source_sku: string;
};

type FamilyKnowledge = {
  family_id: string;
  family_name_he: string;
  hero_product: HeroProduct | null;
  products: EnrichedProduct[];
  guides: GuideRef[];
  faq_items: FaqItem[];
  compatibility_families: string[];
};

// ─── Classify item type (same logic as get-product-family.ts) ───────────────

function classifyItem(item: ProductFamilyItem): string {
  const d = (item.distinguishing ?? '').toLowerCase();
  const t = item.title.toLowerCase();
  if (d.includes('סט שנתי') || t.includes('סט שנתי')) return 'annual_set';
  if (
    (d.includes('uv') || d.includes('נורת') || t.includes('מנורת')) &&
    !d.includes('מסנן fpb')
  )
    return 'uv_lamp';
  if (
    (d.includes('סט') || t.includes('סט')) &&
    (d.includes('uv') || d.includes('נורת') || t.includes('מנורה'))
  )
    return 'set_with_uv';
  if (
    d.includes('מסנן fpb') ||
    t.includes('מסנן fpb') ||
    (d.includes('פחם') && !d.includes('uv'))
  )
    return 'filter_only';
  if (d.includes('מסנן') || t.includes('מסנן') || t.includes('פילטר'))
    return 'filter';
  if (t.includes('ברז')) return 'faucet';
  if (t.includes('מעקף')) return 'bypass';
  if (t.includes('גומי') || t.includes('o-ring')) return 'seal';
  return 'other';
}

// ─── Hero product map ─────────────────────────────────────────────────────

const HERO_OVERRIDES: Record<string, string> = {
  tami4_primo: 'Z3IY86D2SW',
  tami4_generic: 'Z3IY86D2SW',
  tami4_family: 'Z3IY86D2SW',
  tami4_bubblebar: 'QULITC6H6P',
  tami4_edge: 'FRP0DFGIG5',
  rop_domo: 'LW066GTE9R',
  aquaphor: '22VN9ARUUX',
  amiad_sapir: 'sapir-alpha',
  amiad_generic: 'sapir-alpha',
  olympic: 'RATB1RH1X5',
};

// ─── Guide-to-family matching ─────────────────────────────────────────────
// Match a guide to a family if any of the guide's product_families tags
// partially match the family_id.

function guideMatchesFamily(
  guideProductFamilies: string[],
  familyId: string
): boolean {
  for (const tag of guideProductFamilies) {
    // Exact match or substring match in either direction
    if (
      familyId === tag ||
      familyId.includes(tag) ||
      tag.includes(familyId)
    ) {
      return true;
    }
    // Special cases: tami4_* families match "tami4" tag
    if (familyId.startsWith('tami4') && tag === 'tami4') return true;
    if (familyId.startsWith('tami4') && tag === 'mini_bar') return true;
    // amiad families match "amiad" tag
    if (familyId.startsWith('amiad') && tag === 'amiad') return true;
    // noga family matches noga_water tag
    if (familyId === 'noga' && tag === 'noga_water') return true;
    // rop_domo matches "ro" tag
    if (familyId === 'rop_domo' && tag === 'ro') return true;
  }
  return false;
}

// ─── Load scraped FAQ items ─────────────────────────────────────────────────

function loadScrapedFaqItems(): Map<string, FaqItem[]> {
  const faqMap = new Map<string, FaqItem[]>();
  const productsDir = path.join(process.cwd(), 'scraped-site', 'products');

  if (!fs.existsSync(productsDir)) {
    console.log('  No scraped-site/products/ directory found, skipping FAQ.');
    return faqMap;
  }

  const files = fs.readdirSync(productsDir).filter((f) => f.endsWith('.json'));
  for (const file of files) {
    try {
      const data = JSON.parse(
        fs.readFileSync(path.join(productsDir, file), 'utf-8')
      );
      const sku = data?.data?.sku;
      const faqItems = data?.data?.faq_items;
      if (sku && Array.isArray(faqItems) && faqItems.length > 0) {
        faqMap.set(
          sku,
          faqItems.map(
            (item: { question: string; answer: string }) => ({
              question: item.question,
              answer: item.answer,
              source_sku: sku,
            })
          )
        );
      }
    } catch {
      // Skip malformed files
    }
  }

  // Also check test-reports/scrape-result.json
  const scrapeResultPath = path.join(
    process.cwd(),
    'test-reports',
    'scrape-result.json'
  );
  if (fs.existsSync(scrapeResultPath)) {
    try {
      const scrapeData = JSON.parse(
        fs.readFileSync(scrapeResultPath, 'utf-8')
      );
      const items = Array.isArray(scrapeData) ? scrapeData : [];
      for (const item of items) {
        const sku = item?.data?.sku;
        const faqItems = item?.data?.faq_items;
        if (
          sku &&
          Array.isArray(faqItems) &&
          faqItems.length > 0 &&
          !faqMap.has(sku)
        ) {
          faqMap.set(
            sku,
            faqItems.map(
              (fi: { question: string; answer: string }) => ({
                question: fi.question,
                answer: fi.answer,
                source_sku: sku,
              })
            )
          );
        }
      }
    } catch {
      // Skip
    }
  }

  return faqMap;
}

// ─── Main ─────────────────────────────────────────────────────────────────

async function main() {
  console.log('=== Building product-knowledge.json ===\n');

  // 1. Load product families & compatibility claims
  const { families, compatibility_claims } = loadProductFamilies();
  const familyIds = Object.keys(families);
  console.log(`Loaded ${familyIds.length} product families.`);

  // 2. Load installation guides
  const guides = loadInstallationGuides();
  const guideList = Object.values(guides);
  console.log(`Loaded ${guideList.length} installation guides.`);

  // 3. Query Supabase for all active products
  const supabase = createServiceClient();
  const { data: dbProducts, error } = await supabase
    .from(TABLES.products)
    .select(
      'sku, title, sell_price, retail_price, youtube_url, stock, product_type, category'
    )
    .eq('is_active', true);

  if (error) {
    console.error('Supabase query failed:', error.message);
    process.exit(1);
  }

  const products = dbProducts ?? [];
  console.log(`Fetched ${products.length} active products from Supabase.`);

  const youtubeCount = products.filter(
    (p) => p.youtube_url && p.youtube_url.trim().length > 0
  ).length;
  console.log(`Products with youtube_url: ${youtubeCount}`);

  // Build price/data map by SKU
  type DbProduct = {
    sku: string;
    title: string;
    sell_price: number | null;
    retail_price: number | null;
    youtube_url: string | null;
    stock: number | null;
    product_type: string | null;
    category: string | null;
  };
  const dbMap = new Map<string, DbProduct>();
  for (const p of products) {
    dbMap.set(p.sku, p as DbProduct);
  }

  // 4. Load scraped FAQ items
  const faqMap = loadScrapedFaqItems();
  let totalFaqItemsUsed = 0;

  // 5. Build compatibility claims: for each family, collect which OTHER families
  // share compatible products. Uses the compatibility_claims directly — each claim
  // says "SKU X is compatible with [family1, family2]".
  const familyCompat = new Map<string, Set<string>>();
  const familyCompatProducts = new Map<string, Array<{ sku: string; title: string; compatible_with: string[] }>>();
  for (const [sku, claim] of Object.entries(compatibility_claims)) {
    const compatFamilies = claim.compatible_with ?? [];
    if (compatFamilies.length === 0) continue;
    for (const fid of compatFamilies) {
      if (!familyCompat.has(fid)) familyCompat.set(fid, new Set());
      if (!familyCompatProducts.has(fid)) familyCompatProducts.set(fid, []);
      // Add other families this product also fits
      for (const otherFid of compatFamilies) {
        if (otherFid !== fid) familyCompat.get(fid)!.add(otherFid);
      }
      familyCompatProducts.get(fid)!.push({
        sku,
        title: claim.title ?? '',
        compatible_with: compatFamilies,
      });
    }
  }
  console.log(`\nCompatibility: ${[...familyCompat.entries()].filter(([,s]) => s.size > 0).length} families have cross-compat data`);

  // 6. Build output for each family
  const output: FamilyKnowledge[] = [];
  let totalProductsEnriched = 0;
  let totalGuidesLinked = 0;

  for (const familyId of familyIds) {
    const family = families[familyId];
    const allItems = [
      ...family.main_units,
      ...family.replacement_parts,
      ...family.accessories,
    ];

    // Deduplicate by SKU (some items appear in multiple roles)
    const seenSkus = new Set<string>();
    const uniqueItems: ProductFamilyItem[] = [];
    for (const item of allItems) {
      if (!seenSkus.has(item.sku)) {
        seenSkus.add(item.sku);
        uniqueItems.push(item);
      }
    }

    // Enrich products
    const enrichedProducts: EnrichedProduct[] = uniqueItems.map((item) => {
      const db = dbMap.get(item.sku);
      const price = db
        ? db.sell_price || db.retail_price
          ? Number(db.sell_price || db.retail_price)
          : null
        : null;
      return {
        sku: item.sku,
        title: item.title,
        price_ils: price,
        item_type: classifyItem(item),
        youtube_url: db?.youtube_url?.trim() || null,
        stock: db?.stock ?? null,
        distinguishing: item.distinguishing ?? '',
      };
    });
    totalProductsEnriched += enrichedProducts.length;

    // Match installation guides
    const matchedGuides: GuideRef[] = [];
    for (const guide of guideList) {
      if (guideMatchesFamily(guide.product_families, familyId)) {
        matchedGuides.push({
          id: guide.id,
          title_he: guide.title_he,
          source_url: guide.source_url,
        });
      }
    }
    totalGuidesLinked += matchedGuides.length;

    // Collect FAQ items from top products in this family (first 5 with FAQs)
    const familyFaqs: FaqItem[] = [];
    let faqCount = 0;
    for (const item of uniqueItems) {
      if (faqCount >= 5) break;
      const faqs = faqMap.get(item.sku);
      if (faqs && faqs.length > 0) {
        familyFaqs.push(...faqs);
        faqCount++;
      }
    }
    totalFaqItemsUsed += familyFaqs.length;

    // Determine hero product
    let heroProduct: HeroProduct | null = null;
    const heroSku = HERO_OVERRIDES[familyId];
    if (heroSku) {
      // Find it in enriched products or use DB data
      const enriched = enrichedProducts.find((p) => p.sku === heroSku);
      if (enriched) {
        heroProduct = {
          sku: enriched.sku,
          title: enriched.title,
          price_ils: enriched.price_ils,
          item_type: enriched.item_type,
        };
      } else {
        // Hero might not be in this family's items — look in DB
        const db = dbMap.get(heroSku);
        if (db) {
          heroProduct = {
            sku: heroSku,
            title: db.title,
            price_ils: db.sell_price || db.retail_price
              ? Number(db.sell_price || db.retail_price)
              : null,
            item_type: 'other',
          };
        }
      }
    }

    // Fallback hero: pick highest-priced main_unit, or highest-priced replacement_part
    if (!heroProduct) {
      const mainEnriched = family.main_units
        .map((item) => enrichedProducts.find((p) => p.sku === item.sku))
        .filter((p): p is EnrichedProduct => p != null && p.price_ils != null);
      if (mainEnriched.length > 0) {
        mainEnriched.sort((a, b) => (b.price_ils ?? 0) - (a.price_ils ?? 0));
        const best = mainEnriched[0];
        heroProduct = {
          sku: best.sku,
          title: best.title,
          price_ils: best.price_ils,
          item_type: best.item_type,
        };
      } else {
        // Fallback to highest-priced replacement_part
        const partEnriched = family.replacement_parts
          .map((item) => enrichedProducts.find((p) => p.sku === item.sku))
          .filter(
            (p): p is EnrichedProduct => p != null && p.price_ils != null
          );
        if (partEnriched.length > 0) {
          partEnriched.sort(
            (a, b) => (b.price_ils ?? 0) - (a.price_ils ?? 0)
          );
          const best = partEnriched[0];
          heroProduct = {
            sku: best.sku,
            title: best.title,
            price_ils: best.price_ils,
            item_type: best.item_type,
          };
        }
      }
    }

    // Compatibility claims for this family
    const compatClaims = Array.from(familyCompat.get(familyId) ?? []);

    output.push({
      family_id: familyId,
      family_name_he: family.family_name_he,
      hero_product: heroProduct,
      products: enrichedProducts,
      guides: matchedGuides,
      faq_items: familyFaqs,
      compatibility_families: compatClaims,
    });
  }

  // 7. Write output
  const outPath = path.join(
    process.cwd(),
    'lib',
    'agents',
    'tenants',
    'merital',
    'knowledge',
    'product-knowledge.json'
  );
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf-8');

  // 8. Report
  console.log('\n=== Results ===');
  console.log(`Families:             ${output.length}`);
  console.log(`Products enriched:    ${totalProductsEnriched}`);
  console.log(`Guides linked:        ${totalGuidesLinked}`);
  console.log(`FAQ items found:      ${totalFaqItemsUsed}`);
  console.log(`YouTube URLs in DB:   ${youtubeCount}`);
  console.log(
    `Hero products set:    ${output.filter((f) => f.hero_product).length}`
  );
  console.log(`\nOutput written to: ${outPath}`);

  // Per-family summary
  console.log('\n--- Per-family breakdown ---');
  for (const fam of output) {
    const heroInfo = fam.hero_product
      ? `hero=${fam.hero_product.sku}`
      : 'NO HERO';
    console.log(
      `  ${fam.family_id}: ${fam.products.length} products, ${fam.guides.length} guides, ${fam.faq_items.length} faqs, ${fam.compatibility_families.length} compat, ${heroInfo}`
    );
  }
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
