import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { loadProductKnowledge } from '../lib/agents/tenants/merital/product-knowledge-loader';

const families = loadProductKnowledge();

for (const fid of ['tami4_primo', 'tami4_generic', 'tami4_family', 'tami4_edge', 'tami4_bubblebar']) {
  const fam = families.get(fid);
  if (!fam) { console.log(`${fid}: NOT FOUND`); continue; }

  console.log(`\n=== ${fid} (${fam.family_name_he}) — ${fam.products.length} products ===`);
  console.log(`Hero: ${fam.hero_product.sku} — ${fam.hero_product.title} — ₪${fam.hero_product.price_ils} [${fam.hero_product.item_type}]`);
  console.log(`Guides: ${fam.guides.length}`);

  const byType = new Map<string, typeof fam.products>();
  for (const p of fam.products) {
    const list = byType.get(p.item_type) ?? [];
    list.push(p);
    byType.set(p.item_type, list);
  }

  for (const [type, items] of byType) {
    console.log(`\n  [${type}] — ${items.length} products:`);
    for (const p of items.slice(0, 4)) {
      console.log(`    ${p.sku.padEnd(16)} ₪${String(p.price_ils ?? '?').padEnd(6)} ${p.title.slice(0, 70)}`);
    }
    if (items.length > 4) console.log(`    ... and ${items.length - 4} more`);
  }
}

// Also check overlap — how many products appear in multiple families
const skuToFamilies = new Map<string, string[]>();
for (const [fid, fam] of families) {
  if (!fid.startsWith('tami4')) continue;
  for (const p of fam.products) {
    const list = skuToFamilies.get(p.sku) ?? [];
    list.push(fid);
    skuToFamilies.set(p.sku, list);
  }
}
const multiFamily = [...skuToFamilies.entries()].filter(([, fams]) => fams.length > 1);
console.log(`\n=== Products in MULTIPLE Tami4 families: ${multiFamily.length} ===`);
multiFamily.slice(0, 10).forEach(([sku, fams]) => console.log(`  ${sku}: ${fams.join(', ')}`));
