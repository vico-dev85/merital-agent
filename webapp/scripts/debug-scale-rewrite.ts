import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { embedSingleQuery } from '../lib/cohere/embed';
import { rerankCohere } from '../lib/cohere/rerank';

async function main() {
  const rewritten = 'מערכת נגד אבנית בכניסה לבית';
  console.log('Rewritten query:', rewritten);

  const emb = await embedSingleQuery(rewritten);
  const sb = createServiceClient();

  const { data, error } = await sb.rpc('merital_search_products', {
    query_embedding: emb,
    top_k: 25,
    product_type_filter: 'main_unit',
  });
  if (error) {
    console.error('RPC error:', error);
    return;
  }

  const rows = (data ?? []) as Array<{
    sku: string;
    title: string;
    one_line_he: string | null;
    short_description: string | null;
    similarity: number;
  }>;
  console.log(`\nVECTOR TOP 25 (product_type=main_unit) — got ${rows.length} rows:`);
  rows.forEach((r, i) =>
    console.log(`  ${i + 1}. ${r.sku} — ${r.title} [sim=${r.similarity.toFixed(3)}]`)
  );

  const inputs = rows.map((c) => ({
    id: c.sku,
    text: `${c.title}. ${c.one_line_he ?? c.short_description ?? ''}`.trim(),
  }));
  const reranked = await rerankCohere(rewritten, inputs, 5);
  const bySku = new Map(rows.map((r) => [r.sku, r]));
  console.log(`\nRERANKED TOP 5:`);
  reranked.forEach((r, i) => {
    const row = bySku.get(r.id);
    console.log(`  ${i + 1}. ${r.id} — ${row?.title} [rerank=${r.score.toFixed(3)}]`);
  });
}

main().catch(console.error);
