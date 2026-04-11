// Check if the KLEAR BAR mini bar exists in our DB and in the Algolia upstream.
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

(async () => {
  const supabase = createServiceClient();

  for (const pattern of ['%KLEAR%', '%klear%', '%קליר%', '%klearbar%']) {
    const { data, error } = await supabase
      .from(TABLES.products)
      .select('sku, title, is_active, permalink_url')
      .ilike('title', pattern)
      .limit(20);

    console.log(`\nPattern ${pattern}:`);
    if (error) {
      console.log(`  ERROR: ${error.message}`);
    } else if (!data || data.length === 0) {
      console.log('  (no matches)');
    } else {
      for (const row of data) {
        console.log(`  [${row.is_active ? 'active' : 'INACTIVE'}] ${row.sku}: ${row.title}`);
        if (row.permalink_url) console.log(`    URL: ${row.permalink_url}`);
      }
    }
  }

  // Also search by permalink_url in case the title is different
  const { data: byPermalink } = await supabase
    .from(TABLES.products)
    .select('sku, title, is_active, permalink_url')
    .ilike('permalink_url', '%klear%');

  console.log('\nBy permalink_url %klear%:');
  for (const row of byPermalink || []) {
    console.log(`  [${row.is_active ? 'active' : 'INACTIVE'}] ${row.sku}: ${row.title}`);
  }

  process.exit(0);
})();
