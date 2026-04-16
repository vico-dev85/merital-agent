import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { embedSingleQuery } from '../lib/cohere/embed';

async function main() {
  const sb = createServiceClient();
  const emb = await embedSingleQuery('מערכת נגד אבנית בכניסה לבית');

  // Call with OLD function params (query_tokens + tag_filter)
  console.log('--- OLD params (query_tokens=[אבנית, מערכת, בית], tag_filter={}, top_k=25, main_unit) ---');
  const r1 = await sb.rpc('merital_search_products', {
    query_embedding: emb,
    query_tokens: ['אבנית', 'מערכת', 'בית'],
    tag_filter: {},
    top_k: 25,
    product_type_filter: 'main_unit',
  });
  if (r1.error) {
    console.error('Error:', r1.error);
  } else {
    const rows = r1.data as any[];
    console.log('got', rows.length, 'rows');
    rows.forEach((r: any, i: number) =>
      console.log(`  ${i + 1}. ${r.sku} sim=${r.similarity?.toFixed(3)} — ${r.title}`)
    );
  }

  // Also test without filter to see full results
  console.log('\n--- OLD params with tokens, no type filter ---');
  const r2 = await sb.rpc('merital_search_products', {
    query_embedding: emb,
    query_tokens: ['אבנית', 'מערכת', 'בית'],
    tag_filter: {},
    top_k: 15,
    product_type_filter: null,
  });
  if (r2.error) console.error('Error:', r2.error);
  else {
    const rows = r2.data as any[];
    console.log('got', rows.length, 'rows');
    rows.slice(0, 10).forEach((r: any, i: number) =>
      console.log(`  ${i + 1}. ${r.sku} type=${r.product_type} sim=${r.similarity?.toFixed(3)} — ${r.title}`)
    );
  }
}
main().catch(console.error);
