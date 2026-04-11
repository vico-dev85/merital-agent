import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

(async () => {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLES.products)
    .select('sku, title, product_type')
    .eq('is_active', true);

  if (error) {
    console.error(error.message);
    process.exit(1);
  }

  const dist: Record<string, number> = {};
  let nullCount = 0;
  for (const row of data || []) {
    if (row.product_type === null) nullCount++;
    else dist[row.product_type] = (dist[row.product_type] || 0) + 1;
  }

  console.log('Distribution:');
  for (const [k, v] of Object.entries(dist).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(18)} ${v}`);
  }
  console.log(`  ${'NULL (uncats)'.padEnd(18)} ${nullCount}`);
  console.log(`  total: ${data?.length ?? 0}`);

  // Sample 3 of each type to spot-check quality
  for (const type of ['main_unit', 'replacement_part', 'accessory', 'service', 'unknown']) {
    const samples = (data || []).filter((r) => r.product_type === type).slice(0, 4);
    if (samples.length === 0) continue;
    console.log(`\nSamples of ${type}:`);
    for (const s of samples) {
      console.log(`  - ${s.title}`);
    }
  }

  process.exit(0);
})();
