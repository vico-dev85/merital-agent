import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

(async () => {
  const supabase = createServiceClient();

  // Check what LW066GTE9R actually IS
  const { data: d1 } = await supabase
    .from(TABLES.products)
    .select('sku, title, sell_price, retail_price, category')
    .eq('sku', 'LW066GTE9R')
    .maybeSingle();
  console.log('LW066GTE9R →', d1);

  // Find anything with "אולימפי" in title
  const { data: d2 } = await supabase
    .from(TABLES.products)
    .select('sku, title, sell_price, category')
    .ilike('title', '%אולימפי%')
    .eq('is_active', true)
    .limit(10);
  console.log('\nProducts with "אולימפי":');
  for (const r of d2 ?? []) console.log('  ', r.sku, '|', r.title, '| ₪' + r.sell_price);

  // Find products matching Olympic EN
  const { data: d3 } = await supabase
    .from(TABLES.products)
    .select('sku, title, sell_price, category')
    .ilike('title', '%olympic%')
    .eq('is_active', true)
    .limit(10);
  console.log('\nProducts with "olympic":');
  for (const r of d3 ?? []) console.log('  ', r.sku, '|', r.title, '| ₪' + r.sell_price);

  // Find mini bars broadly
  const { data: d4 } = await supabase
    .from(TABLES.products)
    .select('sku, title, sell_price, category, product_type')
    .or('title.ilike.%מיני בר%,title.ilike.%מיניбар%,category.ilike.%בר מים%')
    .eq('is_active', true)
    .eq('product_type', 'main_unit')
    .limit(15);
  console.log('\nMini bar main units:');
  for (const r of d4 ?? []) console.log('  ', r.sku, '|', r.title, '| ₪' + r.sell_price);
  process.exit(0);
})();
