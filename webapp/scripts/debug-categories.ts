import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

async function main() {
  const sb = createServiceClient();
  const { data } = await sb
    .from(TABLES.products)
    .select('category, product_type')
    .eq('is_active', true);

  const cats = new Map<string, { count: number; types: Set<string> }>();
  for (const r of data ?? []) {
    const entry = cats.get(r.category) ?? { count: 0, types: new Set() };
    entry.count++;
    if (r.product_type) entry.types.add(r.product_type);
    cats.set(r.category, entry);
  }

  const sorted = [...cats.entries()].sort((a, b) => b[1].count - a[1].count);
  console.log('=== CATEGORY DISTRIBUTION ===\n');
  sorted.forEach(([cat, { count, types }]) =>
    console.log(`${String(count).padStart(4)} [${[...types].join('/')}] ${cat}`)
  );
}
main().catch(console.error);
