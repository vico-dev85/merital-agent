// Search the DB for products explicitly tagged as Tami 4 Family compatible.
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import { retrieve } from '../lib/rag/retrieve';

(async () => {
  const supabase = createServiceClient();

  // Direct SQL query: all active products whose tags contain "דגם תמי4: פמילי"
  const { data: taggedFamily, error } = await supabase
    .from(TABLES.products)
    .select('sku, title, tags, retail_price')
    .eq('is_active', true)
    .contains('tags', { 'דגם תמי4': ['פמילי'] });

  console.log('=== Products tagged {דגם תמי4: פמילי} ===');
  if (error) {
    console.error(error.message);
  } else {
    console.log(`Found ${taggedFamily?.length ?? 0}:`);
    for (const p of taggedFamily || []) {
      console.log(`  ${p.sku}: ${p.title} (₪${p.retail_price})`);
      console.log(`    tags: ${JSON.stringify(p.tags)}`);
    }
  }

  // Title search for "פמילי" (family) or "פמלי" (typo variant)
  console.log('\n=== Products with title containing "פמילי" or "פמלי" ===');
  for (const pattern of ['%פמילי%', '%פמלי%']) {
    const { data } = await supabase
      .from(TABLES.products)
      .select('sku, title, retail_price')
      .eq('is_active', true)
      .ilike('title', pattern)
      .limit(10);
    console.log(`  Pattern ${pattern}:`);
    for (const p of data || []) {
      console.log(`    ${p.sku}: ${p.title} (₪${p.retail_price})`);
    }
  }

  // Run actual retrieval for "אני צריך פילטר תמי 4 פמילי"
  console.log('\n=== Retrieval for "אני צריך פילטר תמי 4 פמילי ביקש" ===');
  const r = await retrieve('אני צריך פילטר תמי 4 פמילי בבקשה', { topK: 10 });
  console.log(`TAG FILTER: ${JSON.stringify(r.tagFilter)}`);
  console.log(`TOKENS: [${r.queryTokens.join(', ')}]`);
  console.log(`Top 10:`);
  for (const p of r.products) {
    console.log(`  [${p.similarity.toFixed(3)}] ${p.sku}: ${p.title}`);
  }

  process.exit(0);
})();
