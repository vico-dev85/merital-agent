// Investigate the "PAUZA MINI" products in our catalog vs what Agent 2's brand
// research says about Pauza (closed rental ecosystem, no OEM parts).
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

(async () => {
  const supabase = createServiceClient();

  for (const pattern of ['%PAUZA%', '%pauza%', '%פאוזה%', '%Rainbow%', '%rainbow%', '%Mei Eden%', '%מי עדן%']) {
    const { data } = await supabase
      .from(TABLES.products)
      .select('sku, title, category, tags, short_description, description_plain, retail_price, is_active')
      .ilike('title', pattern)
      .limit(20);
    console.log(`\n=== Pattern ${pattern} ===`);
    if (!data || data.length === 0) {
      console.log('  (no matches)');
      continue;
    }
    for (const p of data) {
      const active = p.is_active ? 'active' : 'INACTIVE';
      console.log(`\n  [${active}] ${p.sku}: ${p.title}  (₪${p.retail_price})`);
      console.log(`    category: ${p.category}`);
      if (p.tags && Object.keys(p.tags).length > 0) {
        console.log(`    tags: ${JSON.stringify(p.tags)}`);
      }
      if (p.short_description) {
        console.log(`    short: ${p.short_description.slice(0, 150)}`);
      }
      if (p.description_plain) {
        console.log(`    desc:  ${p.description_plain.slice(0, 250)}`);
      }
    }
  }

  process.exit(0);
})();
