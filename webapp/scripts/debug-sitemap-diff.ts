// Compare merital.co.il sitemap product URLs against our merital_products table.
// Identifies the Algolia coverage gap (products on the live site that aren't in our DB).
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import * as fs from 'node:fs';
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

const SITEMAP_PATH = 'test-reports/merital-sitemap.xml';

// Decode the percent-encoded Hebrew slugs to readable form for display.
function decodeSlug(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

(async () => {
  const xml = fs.readFileSync(SITEMAP_PATH, 'utf-8');

  // Extract all <loc>...</loc> values
  const locRe = /<loc>([^<]+)<\/loc>/g;
  const allUrls: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = locRe.exec(xml))) {
    allUrls.push(m[1]);
  }

  console.log(`Sitemap total <loc> entries: ${allUrls.length}`);

  // Group by URL prefix
  const byType: Record<string, string[]> = { product: [], category: [], page: [], other: [] };
  for (const url of allUrls) {
    if (url.includes('/p/')) byType.product.push(url);
    else if (url.includes('/c/')) byType.category.push(url);
    else if (url.includes('/page/')) byType.page.push(url);
    else byType.other.push(url);
  }
  console.log(`  product (/p/):  ${byType.product.length}`);
  console.log(`  category (/c/): ${byType.category.length}`);
  console.log(`  page (/page/):  ${byType.page.length}`);
  console.log(`  other:          ${byType.other.length}`);

  // Extract product slugs (the part after /p/)
  const sitemapSlugs = new Set<string>();
  for (const url of byType.product) {
    const match = url.match(/\/p\/([^?#]+)/);
    if (match) {
      const slug = decodeSlug(match[1]);
      sitemapSlugs.add(slug);
    }
  }
  console.log(`\nUnique product slugs from sitemap: ${sitemapSlugs.size}`);

  // Get all permalink_url values from our DB (active AND inactive)
  const supabase = createServiceClient();
  const { data: dbProducts, error } = await supabase
    .from(TABLES.products)
    .select('sku, title, permalink_url, is_active');
  if (error) {
    console.error(error.message);
    process.exit(1);
  }

  const dbSlugs = new Set<string>();
  const slugToSku = new Map<string, { sku: string; title: string; is_active: boolean }>();
  for (const p of dbProducts || []) {
    if (p.permalink_url) {
      // The permalink_url stored in DB might or might not be encoded — normalize
      const decoded = decodeSlug(p.permalink_url);
      dbSlugs.add(decoded);
      slugToSku.set(decoded, { sku: p.sku, title: p.title, is_active: p.is_active });
    }
  }
  console.log(`Unique product slugs in DB:        ${dbSlugs.size}`);

  // Set diff
  const inSitemapNotInDb: string[] = [];
  for (const slug of sitemapSlugs) {
    if (!dbSlugs.has(slug)) {
      inSitemapNotInDb.push(slug);
    }
  }

  const inDbNotInSitemap: string[] = [];
  for (const slug of dbSlugs) {
    if (!sitemapSlugs.has(slug)) {
      inDbNotInSitemap.push(slug);
    }
  }

  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`GAP ANALYSIS`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`On live site BUT not in our DB: ${inSitemapNotInDb.length}`);
  console.log(`In our DB BUT not on live site: ${inDbNotInSitemap.length}`);

  console.log(`\n━━━ Sample of sitemap-only products (first 30) ━━━`);
  for (const slug of inSitemapNotInDb.slice(0, 30)) {
    console.log(`  ${slug}`);
  }
  if (inSitemapNotInDb.length > 30) {
    console.log(`  ... and ${inSitemapNotInDb.length - 30} more`);
  }

  console.log(`\n━━━ Sample of DB-only products (first 20) ━━━`);
  for (const slug of inDbNotInSitemap.slice(0, 20)) {
    const info = slugToSku.get(slug);
    const tag = info?.is_active ? '[active]  ' : '[inactive]';
    console.log(`  ${tag} ${info?.sku ?? '?'}: ${slug}`);
  }
  if (inDbNotInSitemap.length > 20) {
    console.log(`  ... and ${inDbNotInSitemap.length - 20} more`);
  }

  // Save the full diff to a file for follow-up
  const diffOutput = {
    timestamp: new Date().toISOString(),
    counts: {
      sitemap_total_urls: allUrls.length,
      sitemap_products: byType.product.length,
      sitemap_unique_slugs: sitemapSlugs.size,
      db_products: dbSlugs.size,
      sitemap_only: inSitemapNotInDb.length,
      db_only: inDbNotInSitemap.length,
    },
    sitemap_only_slugs: inSitemapNotInDb,
    db_only_slugs: inDbNotInSitemap.slice(0, 100),
  };
  const outPath = 'test-reports/sitemap-diff.json';
  fs.mkdirSync('test-reports', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(diffOutput, null, 2));
  console.log(`\nFull diff saved to ${outPath}`);

  process.exit(0);
})();
