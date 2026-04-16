import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

async function main() {
  const sb = createServiceClient();

  // Get all distinct tag keys and values
  const { data } = await sb
    .from(TABLES.products)
    .select('sku, title, tags, category')
    .eq('is_active', true)
    .not('tags', 'eq', '{}')
    .limit(50);

  const tagKeyValues = new Map<string, Set<string>>();
  for (const row of data ?? []) {
    const tags = row.tags as Record<string, string[]> | null;
    if (!tags) continue;
    for (const [key, values] of Object.entries(tags)) {
      const set = tagKeyValues.get(key) ?? new Set();
      for (const v of values) set.add(v);
      tagKeyValues.set(key, set);
    }
  }

  console.log('=== TAG KEYS AND VALUES ===\n');
  for (const [key, values] of tagKeyValues) {
    console.log(`"${key}": [${[...values].slice(0, 15).join(', ')}]${values.size > 15 ? ` ... (${values.size} total)` : ''}`);
  }

  // Check specific families — what tags do their products have?
  console.log('\n=== TAGS FOR TAMI4 PRODUCTS ===');
  const { data: tami4 } = await sb
    .from(TABLES.products)
    .select('sku, title, tags')
    .eq('is_active', true)
    .ilike('title', '%תמי 4%')
    .not('tags', 'eq', '{}')
    .limit(10);
  for (const p of tami4 ?? []) {
    console.log(`  ${(p.sku as string).padEnd(16)} tags=${JSON.stringify(p.tags)} — ${(p.title as string).slice(0, 50)}`);
  }

  console.log('\n=== TAGS FOR AMIAD/AVNITRON PRODUCTS ===');
  const { data: amiad } = await sb
    .from(TABLES.products)
    .select('sku, title, tags')
    .eq('is_active', true)
    .or('title.ilike.%עמיעד%,title.ilike.%אבניתון%')
    .not('tags', 'eq', '{}')
    .limit(10);
  for (const p of amiad ?? []) {
    console.log(`  ${(p.sku as string).padEnd(16)} tags=${JSON.stringify(p.tags)} — ${(p.title as string).slice(0, 50)}`);
  }

  // Count products with תואם tag
  const { data: compat } = await sb
    .from(TABLES.products)
    .select('sku', { count: 'exact', head: true })
    .eq('is_active', true)
    .not('tags', 'eq', '{}');
  console.log(`\nProducts with non-empty tags: ${compat?.length ?? 'count not available'}`);

  const { count } = await sb
    .from(TABLES.products)
    .select('sku', { count: 'exact', head: true })
    .eq('is_active', true);
  console.log(`Total active products: ${count}`);
}
main().catch(console.error);
