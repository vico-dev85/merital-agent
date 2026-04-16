import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

async function main() {
  const sb = createServiceClient();
  const types = ['main_unit', 'replacement_part', 'accessory', 'service', 'unknown', null];
  for (const t of types) {
    const q = sb.from(TABLES.products).select('sku', { count: 'exact', head: true }).eq('is_active', true);
    const { count } = t === null ? await q.is('product_type', null) : await q.eq('product_type', t as string);
    console.log(`product_type=${t ?? 'NULL'}: ${count}`);
  }

  // Check if avnitondual has embedding
  for (const sku of ['avnitondual', 'ZGEKMEWD23', 'sapir-alpha', 'OXAZIF1AN4', 'N3T7AKHFX5']) {
    const { data: prod } = await sb
      .from(TABLES.products)
      .select('sku, title, product_type, is_active')
      .eq('sku', sku)
      .maybeSingle();
    const { data: emb } = await sb
      .from('merital_product_embeddings')
      .select('product_sku')
      .eq('product_sku', sku)
      .maybeSingle();
    console.log(`${sku}: prod=${!!prod} (type=${prod?.product_type}, active=${prod?.is_active}), emb=${!!emb}`);
  }
}
main().catch(console.error);
