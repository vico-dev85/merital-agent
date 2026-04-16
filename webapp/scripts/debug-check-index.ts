import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';

async function main() {
  const sb = createServiceClient();

  // Check if the index exists by querying pg_indexes
  const { data, error } = await sb
    .from('pg_indexes' as any)
    .select('indexname, indexdef')
    .eq('tablename', 'merital_product_embeddings');

  if (error) {
    console.log('Cannot query pg_indexes directly. Trying alternative...');
    // Try a raw query via a custom RPC or just probe behavior
    // Force sequential scan by using a different operator
    const { data: d2 } = await sb.rpc('merital_search_products', {
      query_embedding: Array(1536).fill(0.001),
      top_k: 5,
      product_type_filter: null,
    });
    console.log('Zero-ish vector, no filter:', (d2 as any[])?.length, 'rows');

    const { data: d3 } = await sb.rpc('merital_search_products', {
      query_embedding: Array(1536).fill(0.001),
      top_k: 50,
      product_type_filter: 'main_unit',
    });
    console.log('Zero-ish vector, main_unit, top_k=50:', (d3 as any[])?.length, 'rows');
    return;
  }

  console.log('Indexes on merital_product_embeddings:');
  (data as any[])?.forEach((r: any) => console.log(`  ${r.indexname}: ${r.indexdef}`));
}
main().catch(console.error);
