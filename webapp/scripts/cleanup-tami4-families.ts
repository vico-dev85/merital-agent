/**
 * Tami4 family cleanup — applies strict membership rules to reduce
 * overlap and sharpen family boundaries.
 *
 * Rules:
 * 1. Edge-only products → only tami4_edge + tami4_generic
 * 2. Generic "תמי 4" products → only tami4_generic
 * 3. Cross-compatible (lists models) → keep in listed models + generic
 * 4. Model-specific parts → only that model + generic
 */

import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const KNOWLEDGE_DIR = path.join(process.cwd(), 'lib', 'agents', 'tenants', 'merital', 'knowledge');
const INPUT = path.join(KNOWLEDGE_DIR, 'product-relationships.yaml');
const OUTPUT = path.join(KNOWLEDGE_DIR, 'product-relationships.yaml');

type RawItem = { sku: string; title: string; distinguishing?: string; role?: string; install?: string };
type RawFamily = {
  family_id: string;
  family_name_he?: string;
  total_products_in_catalog?: number;
  main_units?: RawItem[];
  replacement_parts?: RawItem[];
  accessories?: RawItem[];
  disambiguation_question?: string;
};
type RawYaml = { families?: RawFamily[]; compatibility_claims?: Record<string, any> };

const raw = yaml.load(fs.readFileSync(INPUT, 'utf-8')) as RawYaml;

const MODEL_FAMILIES = ['tami4_primo', 'tami4_family', 'tami4_bubblebar', 'tami4_edge'];

function detectAllowedFamilies(item: RawItem): Set<string> {
  const title = item.title.toLowerCase();
  const allowed = new Set<string>();

  // Always allowed in generic
  allowed.add('tami4_generic');

  const mentionsPrimo = /פרימו|primo/i.test(title);
  const mentionsFamily = /פמלי|פמילי|family/i.test(title);
  const mentionsBubble = /באבל|bubble/i.test(title);
  const mentionsEdge = /edge|אדג/i.test(title);
  const isGenericTami4 = /תמי\s*4/i.test(title) && !mentionsPrimo && !mentionsFamily && !mentionsBubble && !mentionsEdge;

  // Edge-specific: only edge + generic
  if (mentionsEdge && !mentionsPrimo && !mentionsFamily && !mentionsBubble) {
    allowed.add('tami4_edge');
    return allowed;
  }

  // Cross-compatible: listed models + generic
  if (mentionsPrimo) allowed.add('tami4_primo');
  if (mentionsFamily) allowed.add('tami4_family');
  if (mentionsBubble) allowed.add('tami4_bubblebar');
  if (mentionsEdge) allowed.add('tami4_edge');

  // If product lists specific models, it goes in those families
  if (allowed.size > 1) return allowed;

  // Generic "תמי 4" without model → only generic
  if (isGenericTami4) return allowed;

  // If no model detected at all, only generic
  return allowed;
}

let removedCount = 0;
let keptSharedCount = 0;

for (const family of raw.families ?? []) {
  if (!family.family_id.startsWith('tami4') || family.family_id === 'tami4_generic') continue;

  for (const listName of ['replacement_parts', 'accessories', 'main_units'] as const) {
    const items = family[listName];
    if (!items) continue;

    const cleaned = items.filter(item => {
      const allowed = detectAllowedFamilies(item);
      if (allowed.has(family.family_id)) {
        if (allowed.size > 2) keptSharedCount++;
        return true;
      }
      removedCount++;
      return false;
    });

    (family as any)[listName] = cleaned;
  }

  // Update count
  const all = [...(family.replacement_parts ?? []), ...(family.accessories ?? []), ...(family.main_units ?? [])];
  family.total_products_in_catalog = all.length;
}

// Write back
const output = yaml.dump(raw, { lineWidth: 200, noRefs: true });
fs.writeFileSync(OUTPUT, output, 'utf-8');

console.log(`\n=== CLEANUP COMPLETE ===`);
console.log(`Removed ${removedCount} wrong/unnecessary family memberships`);
console.log(`Kept ${keptSharedCount} intentionally shared products`);

// Verify new counts
const cleaned = yaml.load(fs.readFileSync(OUTPUT, 'utf-8')) as RawYaml;
const tami4 = (cleaned.families ?? []).filter(f => f.family_id.startsWith('tami4'));

// Recount overlap
const skuMap = new Map<string, string[]>();
for (const f of tami4) {
  const all = [...(f.replacement_parts ?? []), ...(f.accessories ?? []), ...(f.main_units ?? [])];
  for (const p of all) {
    const fams = skuMap.get(p.sku) ?? [];
    fams.push(f.family_id);
    skuMap.set(p.sku, fams);
  }
}
const newShared = [...skuMap.values()].filter(f => f.length > 1).length;
const newUnique = [...skuMap.values()].filter(f => f.length === 1).length;

console.log(`\nBEFORE: 38 shared / 41 unique`);
console.log(`AFTER:  ${newShared} shared / ${newUnique} unique`);
console.log(`\nFamily sizes:`);
for (const f of tami4) {
  const all = [...(f.replacement_parts ?? []), ...(f.accessories ?? []), ...(f.main_units ?? [])];
  console.log(`  ${f.family_id}: ${all.length} products`);
}
