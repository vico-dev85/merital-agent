import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';

async function main() {
  const sb = createServiceClient();
  const skus = [
    'O0BRQNZFRU','C729H2F5HI','37TM400','Z3IY86D2SW','YWP36KEBA7',
    'QULITC6H6P','AX78A1ZMSP','LK3OOZ2CSA','NRNKJDXEBK','tami4wo1',
    'tami4wo2','E79HC5L8KO','J2TQKWM1ED','FPB','VYWZE7SLK9'
  ];
  const { data, error } = await sb
    .from('merital_products')
    .select('sku,title,sell_price,retail_price,is_active')
    .in('sku', skus);
  if (error) { console.error(error); process.exit(1); }
  const found = new Set((data ?? []).map((r: any) => r.sku));
  console.log('FOUND:');
  for (const r of data ?? []) {
    const price = (r as any).sell_price || (r as any).retail_price;
    console.log(`  ${(r as any).sku.padEnd(15)} ₪${String(price).padEnd(6)} active=${(r as any).is_active}  ${(r as any).title}`);
  }
  console.log('MISSING:');
  for (const sku of skus) if (!found.has(sku)) console.log(`  ${sku}`);
}
main();
