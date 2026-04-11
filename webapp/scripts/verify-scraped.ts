// Verify which products got newly inserted with raw_data.source = 'sitemap_scrape'.
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import { retrieve } from '../lib/rag/retrieve';

(async () => {
  const supabase = createServiceClient();

  // List the scraped products
  const { data: scraped, error } = await supabase
    .from(TABLES.products)
    .select('sku, title, retail_price, category, permalink_url, raw_data')
    .eq('raw_data->>source', 'sitemap_scrape');

  if (error) {
    console.error(error.message);
    process.exit(1);
  }

  console.log(`=== Newly scraped products: ${scraped?.length ?? 0} ===\n`);
  for (const p of scraped || []) {
    console.log(`  [${p.sku}] ${p.title}  ₪${p.retail_price ?? '?'}`);
    console.log(`    category: ${p.category ?? '—'}`);
    console.log(`    permalink: ${p.permalink_url}`);
    console.log();
  }

  // Test retrieval for the famous ones
  console.log('\n=== Retrieval test: "ROP DOMO 500" ===');
  const r1 = await retrieve('ROP DOMO 500', { topK: 5 });
  for (const p of r1.products) {
    const mark = p.sku === 'LW066GTE9R' ? ' ←' : '';
    console.log(`  [${p.similarity.toFixed(3)}] ${p.sku}: ${p.title}${mark}`);
  }

  console.log('\n=== Retrieval test: "מרכך מים KalyxX" ===');
  const r2 = await retrieve('מרכך מים KalyxX', { topK: 5 });
  for (const p of r2.products) {
    const mark = p.title.includes('KalyxX') ? ' ←' : '';
    console.log(`  [${p.similarity.toFixed(3)}] ${p.sku}: ${p.title}${mark}`);
  }

  process.exit(0);
})();
