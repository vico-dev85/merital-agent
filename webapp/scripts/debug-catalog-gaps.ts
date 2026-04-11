// Investigate two suspected data/retrieval gaps from the test run:
// 1. KalyxX products — do we have any? What are their titles/tags?
// 2. RO system units (not accessories) — why are accessories winning the "יש לכם אוסמוזה?" query?
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

(async () => {
  const supabase = createServiceClient();

  console.log('=== 1. KalyxX products (any case) ===');
  for (const pattern of ['%KalyxX%', '%kalyxx%', '%קליקס%', '%ips%']) {
    const { data } = await supabase
      .from(TABLES.products)
      .select('sku, title, category, tags, retail_price')
      .eq('is_active', true)
      .ilike('title', pattern)
      .limit(20);
    console.log(`  Pattern ${pattern}: ${data?.length ?? 0} hits`);
    for (const p of data || []) {
      console.log(`    ${p.sku}: ${p.title} (${p.category}, ₪${p.retail_price})`);
      if (p.tags && Object.keys(p.tags).length > 0) {
        console.log(`      tags: ${JSON.stringify(p.tags)}`);
      }
    }
  }

  console.log('\n=== 2. RO full systems (title starts with "אוסמוזה") ===');
  const { data: roStart } = await supabase
    .from(TABLES.products)
    .select('sku, title, category, tags, retail_price')
    .eq('is_active', true)
    .ilike('title', 'אוסמוזה%')
    .limit(20);
  console.log(`  ${roStart?.length ?? 0} hits:`);
  for (const p of roStart || []) {
    const hasTagsStr = p.tags && Object.keys(p.tags).length > 0 ? 'HAS_TAGS' : 'EMPTY_TAGS';
    console.log(`    [${hasTagsStr}] ${p.sku}: ${p.title} (₪${p.retail_price})`);
  }

  console.log('\n=== 2b. All products with "אוסמוזה" somewhere in title ===');
  const { data: allRo } = await supabase
    .from(TABLES.products)
    .select('sku, title, retail_price')
    .eq('is_active', true)
    .ilike('title', '%אוסמוזה%')
    .limit(50);
  console.log(`  ${allRo?.length ?? 0} hits total`);

  console.log('\n=== 3. All active products in category "בר מים" (where mini bars live) ===');
  const { data: miniBarCat } = await supabase
    .from(TABLES.products)
    .select('sku, title, tags, retail_price')
    .eq('is_active', true)
    .eq('category', 'בר מים')
    .limit(20);
  console.log(`  ${miniBarCat?.length ?? 0} hits:`);
  for (const p of miniBarCat || []) {
    const hasTagsStr = p.tags && Object.keys(p.tags).length > 0 ? 'HAS_TAGS' : 'EMPTY_TAGS';
    console.log(`    [${hasTagsStr}] ${p.sku}: ${p.title} (₪${p.retail_price})`);
  }

  process.exit(0);
})();
