import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { embedSingleQuery } from '../lib/cohere/embed';

async function main() {
  const sb = createServiceClient();
  const emb = await embedSingleQuery('מערכת נגד אבנית בכניסה לבית');
  console.log('Embedding dim:', emb.length);

  console.log('\n--- no filter, top_k=30 ---');
  const r1 = await sb.rpc('merital_search_products', {
    query_embedding: emb,
    top_k: 30,
    product_type_filter: null,
  });
  if (r1.error) console.error(r1.error);
  else {
    const rows = r1.data as any[];
    console.log('got', rows.length, 'rows');
    rows.slice(0, 15).forEach((r, i) =>
      console.log(`  ${i + 1}. ${r.sku} type=${r.product_type} sim=${r.similarity.toFixed(3)} — ${r.title}`)
    );
  }

  console.log('\n--- product_type_filter=main_unit, top_k=30 ---');
  const r2 = await sb.rpc('merital_search_products', {
    query_embedding: emb,
    top_k: 30,
    product_type_filter: 'main_unit',
  });
  if (r2.error) console.error(r2.error);
  else {
    const rows = r2.data as any[];
    console.log('got', rows.length, 'rows');
    rows.forEach((r, i) =>
      console.log(`  ${i + 1}. ${r.sku} type=${r.product_type} sim=${r.similarity.toFixed(3)} — ${r.title}`)
    );
  }
}
main().catch(console.error);
