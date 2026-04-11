// Inspect the Olympic mini bar product directly: what are its tags, and does it
// come back under a more specific query like "Olympic" or "אולימפיק"?
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import { retrieve } from '../lib/rag/retrieve';

(async () => {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from(TABLES.products)
    .select('sku, title, tags, category')
    .eq('sku', 'RATB1RH1X5')
    .single();

  if (error || !data) {
    console.error('Product not found:', error?.message);
    process.exit(1);
  }

  console.log('=== Olympic mini bar product record ===');
  console.log(`SKU:      ${data.sku}`);
  console.log(`Title:    ${data.title}`);
  console.log(`Category: ${data.category}`);
  console.log(`Tags:     ${JSON.stringify(data.tags, null, 2)}`);
  console.log();

  // Try more specific queries
  for (const q of ['אולימפיק', 'מיני בר אולימפיק', 'אני רוצה מיני בר שלם']) {
    console.log(`--- Query: "${q}" ---`);
    const r = await retrieve(q, { topK: 5 });
    console.log(`  tag_filter: ${JSON.stringify(r.tagFilter)}`);
    console.log(`  tokens: [${r.queryTokens.join(', ')}]`);
    for (const p of r.products) {
      const mark = p.sku === 'RATB1RH1X5' ? ' ←' : '';
      console.log(`  [${p.similarity.toFixed(3)}] ${p.sku} ${p.title}${mark}`);
    }
    console.log();
  }

  process.exit(0);
})();
