import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { loadProductKnowledge } from '../lib/agents/tenants/merital/product-knowledge-loader';

const fams = loadProductKnowledge();
console.log('=== GUIDE MAPPING PER FAMILY ===\n');
for (const [fid, fam] of fams) {
  if (fam.guides.length > 0) {
    console.log(`${fid}: ${fam.guides.length} guides`);
    fam.guides.forEach(g => console.log(`  ${g.id} — ${g.title_he.slice(0, 60)} → ${g.source_url.slice(0, 60)}`));
  } else {
    console.log(`${fid}: NO GUIDES ❌`);
  }
}
