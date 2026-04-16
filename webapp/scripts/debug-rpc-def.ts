import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';

async function main() {
  const sb = createServiceClient();
  const { data, error } = await sb.rpc('exec_sql', {
    q: `SELECT pg_get_functiondef(oid)::text AS def FROM pg_proc WHERE proname = 'merital_search_products';`,
  });
  if (error) {
    console.log('no exec_sql rpc, trying pg_proc via postgrest...');
    // Postgrest won't expose pg_catalog. Alternative: run a test query that should error.
    const probe = await sb.rpc('merital_search_products', {
      query_embedding: Array(1536).fill(0),
      top_k: 5,
      product_type_filter: 'accessory',
    });
    console.log('accessory probe:', probe.data?.length, 'rows', probe.error ?? '');
    const probe2 = await sb.rpc('merital_search_products', {
      query_embedding: Array(1536).fill(0),
      top_k: 5,
      product_type_filter: 'replacement_part',
    });
    console.log('replacement_part probe:', probe2.data?.length, 'rows', probe2.error ?? '');
    return;
  }
  console.log((data as any)[0]?.def);
}
main().catch(console.error);
