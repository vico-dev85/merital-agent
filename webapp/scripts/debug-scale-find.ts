import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

async function main() {
  const sb = createServiceClient();

  const keywords = ['אבניתון', 'ספיר', 'Sapir', 'Amiad', 'Avnitron', 'אבנית'];
  for (const kw of keywords) {
    const { data, error } = await sb
      .from(TABLES.products)
      .select('sku, title, product_type, category, is_active')
      .ilike('title', `%${kw}%`)
      .limit(10);
    console.log(`\n=== Title contains "${kw}" ===`);
    if (error) console.error(error);
    else if (!data || data.length === 0) console.log('  (none)');
    else data.forEach((r) => console.log(`  ${r.sku} | type=${r.product_type} | active=${r.is_active} | ${r.title}`));
  }

  console.log('\n=== Scale-related categories ===');
  const { data: cats } = await sb
    .from(TABLES.products)
    .select('sku, title, product_type, category')
    .or('category.ilike.%אבנית%,category.ilike.%ריכוך%')
    .eq('is_active', true)
    .limit(20);
  cats?.forEach((r) => console.log(`  ${r.sku} | type=${r.product_type} | cat=${r.category} | ${r.title}`));
}

main().catch(console.error);
