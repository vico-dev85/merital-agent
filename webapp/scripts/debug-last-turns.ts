// Pull the last N messages + their metadata from merital_messages so we can
// see exactly what the router did on a specific user turn.
// Usage: npx tsx scripts/debug-last-turns.ts [n]

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

const n = parseInt(process.argv[2] || '10', 10);

(async () => {
  const supabase = createServiceClient();

  // Latest 2*n rows so we see pairs (incoming + outgoing_bot)
  const { data, error } = await supabase
    .from(TABLES.messages)
    .select('id, conversation_id, direction, content, metadata, created_at')
    .order('created_at', { ascending: false })
    .limit(n * 2);

  if (error) {
    console.error('Query failed:', error.message);
    process.exit(1);
  }

  if (!data || data.length === 0) {
    console.log('(no messages yet)');
    process.exit(0);
  }

  // Reverse to chronological
  const sorted = [...data].reverse();

  for (const row of sorted) {
    const ts = new Date(row.created_at).toLocaleString('he-IL');
    const dir = row.direction.padEnd(13);
    console.log(`[${ts}] conv=${row.conversation_id} ${dir} ${row.content}`);
    if (row.metadata && Object.keys(row.metadata).length > 0) {
      console.log(`    metadata: ${JSON.stringify(row.metadata)}`);
    }
  }

  // Also check mini bar coverage in the products table
  console.log('\n=== Mini bar products in merital_products ===');
  const { data: products, error: prodErr } = await supabase
    .from(TABLES.products)
    .select('sku, title, retail_price, stock')
    .ilike('title', '%מיני בר%')
    .limit(40);

  if (prodErr) {
    console.error('Product query failed:', prodErr.message);
  } else {
    console.log(`Found ${products?.length ?? 0} mini bar products:`);
    for (const p of products || []) {
      console.log(`  ${p.sku}: ${p.title} (₪${p.retail_price})`);
    }
  }

  process.exit(0);
})();
