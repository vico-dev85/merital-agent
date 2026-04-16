import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { loadProductKnowledge } from '../lib/agents/tenants/merital/product-knowledge-loader';

const families = loadProductKnowledge();
const fam = families.get('tami4_primo')!;

console.log(`=== ${fam.family_id} — Recommendation Menu ===\n`);
console.log(`Hero: ${fam.hero_product.sku} — ${fam.hero_product.title} — ₪${fam.hero_product.price_ils}\n`);

for (const slot of fam.recommendation_menu) {
  console.log(`[${slot.slot}] ${slot.label_he}`);
  console.log(`  When: ${slot.when_to_choose}`);
  console.log(`  Default: ${slot.default_product.sku} — ₪${slot.default_product.price_ils} — ${slot.default_product.title}`);
  if (slot.alternatives.length > 0) {
    console.log(`  Alternatives: ${slot.alternatives.map(a => `${a.sku} ₪${a.price_ils}`).join(', ')}`);
  }
  console.log();
}

console.log(`Guides: ${fam.guides.length}`);
fam.guides.forEach(g => console.log(`  - ${g.title_he} (${g.source_url})`));
