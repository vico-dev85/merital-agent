import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { loadProductKnowledge } from '../lib/agents/tenants/merital/product-knowledge-loader';

const f = loadProductKnowledge();
for (const fid of ['olympic', 'klearbar', 'amiad_sapir', 'amiad_generic', 'kalyxx', 'rop_domo']) {
  const fam = f.get(fid)!;
  console.log(`\n${fid}: ${fam.recommendation_menu.length} slots`);
  fam.recommendation_menu.forEach(s =>
    console.log(`  [${s.slot}] ₪${s.default_product.price_ils} — ${s.default_product.title.slice(0, 60)}`)
  );
}
