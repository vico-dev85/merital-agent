import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { embedSingleQuery } from '../lib/cohere/embed';

async function main() {
  const sb = createServiceClient();

  // Drop the IVFFlat index — with 497 rows, exact scan is <50ms
  console.log('Dropping IVFFlat index...');
  const { error: dropErr } = await sb.rpc('exec_sql', {
    q: 'DROP INDEX IF EXISTS merital_product_embeddings_vec_idx;',
  });
  if (dropErr) {
    console.log('exec_sql not available. Run this SQL in Supabase dashboard:');
    console.log('  DROP INDEX IF EXISTS merital_product_embeddings_vec_idx;');
    console.log('\nAttempting workaround: set probes high via session...');
  } else {
    console.log('Index dropped successfully.');
  }

  // Verify: search with main_unit filter should return 25 now
  console.log('\nVerifying...');
  const emb = await embedSingleQuery('מערכת נגד אבנית בכניסה לבית');
  const { data, error } = await sb.rpc('merital_search_products', {
    query_embedding: emb,
    top_k: 25,
    product_type_filter: 'main_unit',
  });
  if (error) {
    console.error('RPC error:', error);
    return;
  }
  const rows = (data ?? []) as any[];
  console.log(`Got ${rows.length} main_unit rows (should be 25)`);
  rows.slice(0, 10).forEach((r: any, i: number) =>
    console.log(`  ${i + 1}. ${r.sku} sim=${r.similarity?.toFixed(3)} — ${r.title}`)
  );
}
main().catch(console.error);
