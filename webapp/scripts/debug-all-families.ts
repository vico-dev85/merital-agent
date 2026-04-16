import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { loadProductKnowledge } from '../lib/agents/tenants/merital/product-knowledge-loader';

const families = loadProductKnowledge();

for (const [fid, fam] of families) {
  if (fid.startsWith('tami4')) continue;
  const mainUnits = fam.products.filter(p => p.item_type === 'other' || !['filter_only','uv_lamp','annual_set','set_with_uv','bypass','faucet','filter','seal'].includes(p.item_type));
  const withPrice = fam.products.filter(p => p.price_ils && p.price_ils > 0).sort((a,b) => (a.price_ils??0) - (b.price_ils??0));
  console.log(`\n=== ${fid} (${fam.family_name_he}) — ${fam.products.length} products, menu: ${fam.recommendation_menu.length} slots ===`);
  console.log(`  Hero: ${fam.hero_product.sku} ₪${fam.hero_product.price_ils} — ${fam.hero_product.title}`);
  console.log(`  Price range: ₪${withPrice[0]?.price_ils ?? '?'} — ₪${withPrice[withPrice.length-1]?.price_ils ?? '?'}`);
  console.log(`  Products by type:`);
  const byType = new Map<string, number>();
  for (const p of fam.products) { byType.set(p.item_type, (byType.get(p.item_type)??0)+1); }
  for (const [t,c] of byType) console.log(`    ${t}: ${c}`);
  if (withPrice.length > 0) {
    console.log(`  Top 5 by price:`);
    withPrice.slice(0, 5).forEach(p => console.log(`    ${p.sku.padEnd(16)} ₪${String(p.price_ils).padEnd(6)} [${p.item_type}] ${p.title.slice(0,60)}`));
  }
}
