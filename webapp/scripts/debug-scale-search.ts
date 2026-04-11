// Debug: does Amiad/KalyxX/Siliphos exist in catalog? What's the top-10 for "ריכוך מים"?
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import { embedSingleQuery } from '../lib/cohere/embed';
import { rerankCohere } from '../lib/cohere/rerank';

(async () => {
  const supabase = createServiceClient();

  console.log('=== Catalog presence check ===\n');
  for (const brand of ['Amiad', 'KalyxX', 'Siliphos', 'אביניתון', 'Kalyx', 'קליקס']) {
    const { data, error } = await supabase
      .from(TABLES.products)
      .select('sku, title, category, product_type')
      .or(`title.ilike.%${brand}%,category.ilike.%${brand}%`)
      .eq('is_active', true)
      .limit(5);
    console.log(`\n"${brand}": ${data?.length ?? 0} hits`);
    for (const row of data ?? []) {
      console.log(`  - ${row.sku} | ${row.title} | type=${row.product_type}`);
    }
    if (error) console.error(`  ERR: ${error.message}`);
  }

  console.log('\n\n=== Top 25 pgvector candidates for "מערכת נגד אבנית" (what search_products would do) ===\n');
  const queries = [
    'ריכוך מים',
    'מערכת נגד אבנית',
    'Amiad KalyxX מערכת נגד אבנית',
    'אבנית',
  ];
  for (const q of queries) {
    console.log(`\n--- query: "${q}" ---`);
    const emb = await embedSingleQuery(q);
    const { data, error } = await supabase.rpc('merital_search_products', {
      query_embedding: emb,
      top_k: 10,
      product_type_filter: null,
    });
    if (error) {
      console.error(`  ERR: ${error.message}`);
      continue;
    }
    for (const row of (data as Array<{ sku: string; title: string; category: string; similarity: number }>) ?? []) {
      console.log(`  ${row.similarity.toFixed(3)} | ${row.sku} | ${row.title} | ${row.category ?? ''}`);
    }

    // Now rerank
    const rerankInputs = (data as Array<{ sku: string; title: string; short_description: string | null; one_line_he: string | null }>).map((c) => ({
      id: c.sku,
      text: `${c.title}. ${c.one_line_he ?? c.short_description ?? ''}`.trim(),
    }));
    const reranked = await rerankCohere(q, rerankInputs, 5);
    console.log(`  → rerank top 5:`);
    for (const r of reranked) {
      const row = (data as Array<{ sku: string; title: string }>).find((d) => d.sku === r.id);
      console.log(`    ${r.score.toFixed(3)} | ${row?.sku} | ${row?.title}`);
    }
  }

  process.exit(0);
})();
