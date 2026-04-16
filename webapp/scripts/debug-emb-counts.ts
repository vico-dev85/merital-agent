import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';

async function main() {
  const sb = createServiceClient();

  const { count: embCount } = await sb
    .from('merital_product_embeddings')
    .select('product_sku', { count: 'exact', head: true });
  console.log('Total embeddings rows:', embCount);

  const { count: mainEmb } = await sb
    .from('merital_products')
    .select('sku', { count: 'exact', head: true })
    .eq('is_active', true)
    .eq('product_type', 'main_unit');
  console.log('Active main_unit products:', mainEmb);

  const { data: mainUnits } = await sb
    .from('merital_products')
    .select('sku, title')
    .eq('is_active', true)
    .eq('product_type', 'main_unit');

  const skus = (mainUnits ?? []).map((p) => p.sku);
  const { data: embs } = await sb
    .from('merital_product_embeddings')
    .select('product_sku')
    .in('product_sku', skus);
  const embSet = new Set((embs ?? []).map((e) => e.product_sku));
  const missing = skus.filter((s) => !embSet.has(s));
  console.log('main_unit with embeddings:', skus.length - missing.length);
  console.log('main_unit MISSING embeddings:', missing.length);
  if (missing.length > 0) {
    const titleBySku = new Map((mainUnits ?? []).map((p) => [p.sku, p.title]));
    missing.slice(0, 20).forEach((s) => console.log(`  ${s} — ${titleBySku.get(s)}`));
  }
}
main().catch(console.error);
