import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { loadProductFamilies } from '../lib/agents/tenants/merital/product-families-loader';

const data = loadProductFamilies();
console.log('Families available:', Object.keys(data.families).join(', '));
console.log('Total families:', Object.keys(data.families).length);

const fam = data.families['tami4_primo'];
if (fam) {
  console.log('\ntami4_primo:');
  console.log('  replacement_parts:', fam.replacement_parts.length);
  console.log('  main_units:', fam.main_units.length);
  console.log('  First 5 parts:');
  fam.replacement_parts.slice(0, 5).forEach(p =>
    console.log(`    ${p.sku} — ${p.title}`)
  );
  console.log('  disambiguation_question:', fam.disambiguation_question);
} else {
  console.log('\ntami4_primo NOT FOUND');
}

// Check if the model might be passing wrong family_id
const generic = data.families['tami4_generic'];
console.log('\ntami4_generic found:', !!generic);
if (generic) {
  console.log('  replacement_parts:', generic.replacement_parts.length);
}
