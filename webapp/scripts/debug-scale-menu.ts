import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { loadProductKnowledge } from '../lib/agents/tenants/merital/product-knowledge-loader';

const fams = loadProductKnowledge();
for (const fid of ['amiad_generic', 'amiad_sapir']) {
  const f = fams.get(fid)!;
  console.log(`\n${fid}: ${f.recommendation_menu.length} slots`);
  f.recommendation_menu.forEach(s =>
    console.log(`  [${s.slot}] ₪${s.default_product.price_ils} — ${s.default_product.title.slice(0, 60)}`)
  );
  console.log(`  hero: ${f.hero_product.sku} ₪${f.hero_product.price_ils} — ${f.hero_product.title.slice(0, 50)}`);
}
