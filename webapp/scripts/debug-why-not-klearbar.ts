import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import { embedSingleQuery } from '../lib/cohere/embed';
import { rerankCohere } from '../lib/cohere/rerank';
import { loadProductKnowledge } from '../lib/agents/tenants/merital/product-knowledge-loader';

async function main() {
  const sb = createServiceClient();

  // 1. Check if the product exists in DB
  console.log('=== 1. DB LOOKUP ===');
  const { data: product } = await sb
    .from(TABLES.products)
    .select('sku, title, product_type, category, sell_price, retail_price, stock, one_line_he, permalink_url, is_active')
    .or('permalink_url.eq.klearbar,permalink_url.ilike.%klearbar%')
    .limit(5);

  if (!product || product.length === 0) {
    // Try by title
    const { data: byTitle } = await sb
      .from(TABLES.products)
      .select('sku, title, product_type, category, sell_price, retail_price, stock, permalink_url, is_active')
      .ilike('title', '%klearbar%')
      .limit(5);
    console.log('By permalink: NOT FOUND');
    console.log('By title:', byTitle?.length ?? 0, 'results');
    byTitle?.forEach(p => console.log(`  ${p.sku} | ${p.title} | type=${p.product_type} | price=${p.sell_price||p.retail_price} | active=${p.is_active} | cat=${p.category}`));
  } else {
    product.forEach(p => console.log(`  ${p.sku} | ${p.title} | type=${p.product_type} | price=${p.sell_price||p.retail_price} | active=${p.is_active} | cat=${p.category} | stock=${p.stock}`));
  }

  // Also search for Panamera which IS the klearbar product
  console.log('\n=== 2. ALL MINI BAR / WATER BAR main_units ===');
  const { data: bars } = await sb
    .from(TABLES.products)
    .select('sku, title, product_type, category, sell_price, retail_price, stock, permalink_url')
    .eq('is_active', true)
    .eq('product_type', 'main_unit')
    .or('category.ilike.%בר מים%,category.ilike.%מיני בר%,title.ilike.%בר מים%,title.ilike.%mini bar%,title.ilike.%klearbar%,title.ilike.%אולימפ%')
    .order('retail_price', { ascending: false });
  console.log(`Found ${bars?.length ?? 0} water bar main_units:`);
  bars?.forEach(p => {
    const price = p.sell_price || p.retail_price;
    console.log(`  ${p.sku.padEnd(16)} ₪${String(price ?? '?').padEnd(6)} type=${p.product_type?.padEnd(12)} cat=${p.category?.padEnd(20)} ${p.title}`);
  });

  // 3. Check if it has an embedding
  console.log('\n=== 3. EMBEDDING CHECK ===');
  const skusToCheck = (bars ?? []).map(p => p.sku);
  const { data: embs } = await sb
    .from('merital_product_embeddings')
    .select('product_sku')
    .in('product_sku', skusToCheck);
  const embSet = new Set((embs ?? []).map(e => e.product_sku));
  for (const p of bars ?? []) {
    console.log(`  ${p.sku.padEnd(16)} embedding=${embSet.has(p.sku) ? 'YES' : 'NO'}`);
  }

  // 4. Check what search returns for "מיני בר"
  console.log('\n=== 4. VECTOR SEARCH: "מיני בר" ===');
  const emb = await embedSingleQuery('מיני בר');
  const { data: searchResults } = await sb.rpc('merital_search_products', {
    query_embedding: emb,
    top_k: 10,
    product_type_filter: 'main_unit',
  });
  (searchResults ?? []).forEach((r: any, i: number) => {
    console.log(`  ${i+1}. ${r.sku.padEnd(16)} sim=${r.similarity.toFixed(3)} ${r.title}`);
  });

  // 5. Rerank
  console.log('\n=== 5. RERANK TOP 5 ===');
  const inputs = (searchResults ?? []).map((c: any) => ({
    id: c.sku,
    text: `${c.title}. ${c.one_line_he ?? c.short_description ?? ''}`.trim(),
  }));
  const reranked = await rerankCohere('מיני בר', inputs, 5);
  const bySku = new Map((searchResults ?? []).map((r: any) => [r.sku, r]));
  reranked.forEach((r, i) => {
    const row = bySku.get(r.id) as any;
    console.log(`  ${i+1}. ${r.id.padEnd(16)} rerank=${r.score.toFixed(3)} ${row?.title}`);
  });

  // 6. Check product_catalog in prompt
  console.log('\n=== 6. PRODUCT CATALOG CHECK ===');
  const families = loadProductKnowledge();
  const klearbar = families.get('klearbar');
  const olympic = families.get('olympic');
  console.log('klearbar family:', klearbar ? `${klearbar.products.length} products, hero=${klearbar.hero_product.sku}` : 'NOT FOUND');
  console.log('olympic family:', olympic ? `${olympic.products.length} products, hero=${olympic.hero_product.sku}` : 'NOT FOUND');

  // 7. Check the product_catalog section in prompt template for mini bar default
  console.log('\n=== 7. PROMPT DEFAULT ===');
  console.log('The product_catalog table says: "מיני בר → Olympic RATB1RH1X5 ₪1,199"');
  console.log('Klearbar Panamera (SKU Panamera) is listed as "פרימיום → Panamera ₪1,690"');
  console.log('So the bot always defaults to Olympic because the catalog says it\'s the default.');
}

main().catch(console.error);
