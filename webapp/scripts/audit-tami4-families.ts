import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const KNOWLEDGE_DIR = path.join(process.cwd(), 'lib', 'agents', 'tenants', 'merital', 'knowledge');

type RawItem = { sku: string; title: string; distinguishing?: string; role?: string; install?: string };
type RawFamily = {
  family_id: string;
  family_name_he?: string;
  replacement_parts?: RawItem[];
  accessories?: RawItem[];
  main_units?: RawItem[];
};
type RawYaml = { families?: RawFamily[]; compatibility_claims?: Record<string, { compatible_with?: string[] }> };

const raw = yaml.load(
  fs.readFileSync(path.join(KNOWLEDGE_DIR, 'product-relationships.yaml'), 'utf-8')
) as RawYaml;

const tami4Families = (raw.families ?? []).filter(f => f.family_id.startsWith('tami4'));

console.log('=== TAMI4 FAMILY AUDIT ===\n');

// 1. List all families
for (const f of tami4Families) {
  const all = [...(f.replacement_parts ?? []), ...(f.accessories ?? []), ...(f.main_units ?? [])];
  console.log(`${f.family_id} (${f.family_name_he}): ${all.length} products`);
}

// 2. Build SKU → families map
const skuToFamilies = new Map<string, { families: string[]; title: string; distinguishing: string }>();
for (const f of tami4Families) {
  const all = [...(f.replacement_parts ?? []), ...(f.accessories ?? []), ...(f.main_units ?? [])];
  for (const p of all) {
    const entry = skuToFamilies.get(p.sku) ?? { families: [], title: p.title, distinguishing: p.distinguishing ?? '' };
    entry.families.push(f.family_id);
    skuToFamilies.set(p.sku, entry);
  }
}

// 3. Find shared products
const shared = [...skuToFamilies.entries()].filter(([, v]) => v.families.length > 1);
const unique = [...skuToFamilies.entries()].filter(([, v]) => v.families.length === 1);

console.log(`\nTotal unique SKUs across Tami4: ${skuToFamilies.size}`);
console.log(`Shared across 2+ families: ${shared.length}`);
console.log(`Unique to one family: ${unique.length}`);

// 4. Shared products detail
console.log('\n=== SHARED PRODUCTS (in 2+ families) ===\n');
const byShareCount = shared.sort((a, b) => b[1].families.length - a[1].families.length);
for (const [sku, info] of byShareCount) {
  console.log(`${sku.padEnd(16)} [${info.families.length} families] ${info.families.join(', ')}`);
  console.log(`  ${info.title.slice(0, 80)}`);
  if (info.distinguishing) console.log(`  → ${info.distinguishing.slice(0, 80)}`);

  // Check if title says specific model
  const titleLower = info.title.toLowerCase();
  const isEdgeSpecific = /edge/i.test(titleLower) && !/פרימו|פמלי|באבל/i.test(titleLower);
  const isPrimoFamilyBubble = /פרימו|פמלי|באבל/i.test(titleLower);
  const isGenericTami4 = /תמי\s*4/i.test(titleLower) && !isEdgeSpecific && !isPrimoFamilyBubble;

  if (isEdgeSpecific) console.log(`  ⚠ EDGE-SPECIFIC — should only be in tami4_edge`);
  if (isPrimoFamilyBubble && !isEdgeSpecific) console.log(`  ✓ Primo/Family/Bubble — shared OK`);
  if (isGenericTami4) console.log(`  ? GENERIC — maybe only tami4_generic`);
  console.log();
}

// 5. Unique products per family
console.log('=== UNIQUE PRODUCTS (only in one family) ===\n');
for (const f of tami4Families) {
  const uniqueInFamily = unique.filter(([, v]) => v.families[0] === f.family_id);
  console.log(`${f.family_id}: ${uniqueInFamily.length} unique products`);
  for (const [sku, info] of uniqueInFamily.slice(0, 5)) {
    console.log(`  ${sku.padEnd(16)} ${info.title.slice(0, 70)}`);
  }
  if (uniqueInFamily.length > 5) console.log(`  ... and ${uniqueInFamily.length - 5} more`);
  console.log();
}

// 6. Check compatibility_claims for tami4 products
console.log('=== COMPATIBILITY CLAIMS ===\n');
const claims = raw.compatibility_claims ?? {};
let tami4Claims = 0;
for (const [sku, claim] of Object.entries(claims)) {
  if (claim.compatible_with?.some(f => f.startsWith('tami4'))) {
    tami4Claims++;
  }
}
console.log(`Total Tami4 compatibility claims: ${tami4Claims}`);

// 7. Edge-specific products in non-Edge families (wrong assignments)
console.log('\n=== POTENTIAL WRONG ASSIGNMENTS ===\n');
for (const [sku, info] of skuToFamilies) {
  const titleLower = info.title.toLowerCase();
  if (/edge/i.test(titleLower) && !/פרימו|פמלי|באבל/i.test(titleLower)) {
    const nonEdgeFamilies = info.families.filter(f => f !== 'tami4_edge' && f !== 'tami4_generic');
    if (nonEdgeFamilies.length > 0) {
      console.log(`⚠ ${sku}: Edge-only product in non-Edge families: ${nonEdgeFamilies.join(', ')}`);
      console.log(`  ${info.title}`);
    }
  }
}

// 8. Products in tami4_generic that are also in model-specific families
console.log('\n=== tami4_generic OVERLAP WITH MODEL-SPECIFIC ===\n');
const genericSkus = new Set(
  [...(tami4Families.find(f => f.family_id === 'tami4_generic')?.replacement_parts ?? []),
   ...(tami4Families.find(f => f.family_id === 'tami4_generic')?.accessories ?? [])].map(p => p.sku)
);
let genericOverlap = 0;
for (const [sku, info] of skuToFamilies) {
  if (info.families.includes('tami4_generic') && info.families.length > 1) {
    genericOverlap++;
  }
}
console.log(`Products in tami4_generic AND at least one model-specific family: ${genericOverlap}`);
console.log(`Products ONLY in tami4_generic: ${[...skuToFamilies.entries()].filter(([, v]) => v.families.length === 1 && v.families[0] === 'tami4_generic').length}`);
