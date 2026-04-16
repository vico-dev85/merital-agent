/**
 * Re-embed all active products using rich text from Supabase.
 *
 * Why this script instead of `ingest.ts --force-reembed`:
 *   - The ingest script re-fetches from Algolia, which has thin product descriptions
 *     for some SKUs. The DB already has the best available text (description_plain,
 *     one_line_he, tags) from previous enrichment passes.
 *   - This script reads directly from Supabase and builds the richest possible
 *     embedding text from what's already stored there.
 *
 * Embedding text per product (in priority order):
 *   title + one_line_he + short_description + description_plain[:600] + category + tags
 *
 * Run: npx tsx scripts/reembed-products.ts
 *      npx tsx scripts/reembed-products.ts --dry-run   (show sample texts, no writes)
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { embedCohere } from '../lib/cohere/embed';
import { createServiceClient } from '../lib/supabase/server';
import { stripHtml } from '../lib/ingest/transform';

const BATCH_SIZE = 40;
const DESC_CHARS = 600;   // max chars from description_plain to include
const DRY_RUN = process.argv.includes('--dry-run');

type ProductRow = {
  sku: string;
  title: string;
  one_line_he: string | null;
  short_description: string | null;
  description_plain: string | null;
  category: string | null;
  more_categories: string[] | null;
  tags: Record<string, string[]> | null;
  product_type: string | null;
};

function buildRichText(p: ProductRow): string {
  const parts: string[] = [p.title];

  if (p.one_line_he) parts.push(p.one_line_he);
  if (p.short_description) parts.push(stripHtml(p.short_description));
  if (p.description_plain) {
    const desc = p.description_plain.slice(0, DESC_CHARS);
    parts.push(desc);
  }
  if (p.category) parts.push(`קטגוריה: ${p.category}`);
  if (p.more_categories && p.more_categories.length > 0) {
    parts.push(`קטגוריות נוספות: ${p.more_categories.join(', ')}`);
  }
  if (p.product_type) parts.push(`סוג: ${p.product_type}`);
  if (p.tags && Object.keys(p.tags).length > 0) {
    const tagLines: string[] = [];
    for (const [key, values] of Object.entries(p.tags)) {
      tagLines.push(`${key}: ${(values as string[]).join(', ')}`);
    }
    parts.push(tagLines.join(' | '));
  }

  return parts.join('\n').slice(0, 8000);
}

async function main() {
  const sb = createServiceClient();

  // Fetch all active products
  const { data: products, error } = await sb
    .from('merital_products')
    .select('sku, title, one_line_he, short_description, description_plain, category, more_categories, tags, product_type')
    .eq('is_active', true);

  if (error) throw new Error(`Failed to fetch products: ${error.message}`);
  const rows = (products ?? []) as ProductRow[];
  console.log(`\n→ ${rows.length} active products loaded from Supabase`);

  // Build embedding texts
  const items = rows.map(p => ({ sku: p.sku, text: buildRichText(p) }));

  // Stats
  const withDesc = rows.filter(p => p.description_plain && p.description_plain.length > 0).length;
  const withOneLine = rows.filter(p => p.one_line_he && p.one_line_he.length > 0).length;
  const avgLen = Math.round(items.reduce((a, b) => a + b.text.length, 0) / items.length);
  console.log(`  with description_plain: ${withDesc}/${rows.length}`);
  console.log(`  with one_line_he:       ${withOneLine}/${rows.length}`);
  console.log(`  avg embedding text len: ${avgLen} chars`);

  if (DRY_RUN) {
    console.log('\n── SAMPLE TEXTS (--dry-run, no writes) ──');
    for (const item of items.slice(0, 5)) {
      console.log(`\n  SKU: ${item.sku}`);
      console.log(`  Text (${item.text.length} chars):\n    ${item.text.slice(0, 300).replace(/\n/g, '\n    ')}`);
    }
    console.log('\nDry run done. Remove --dry-run to write embeddings.');
    return;
  }

  // Embed in batches and upsert
  let done = 0;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    const vectors = await embedCohere(batch.map(b => b.text), 'search_document');

    const upsertRows = batch.map((b, j) => ({
      product_sku: b.sku,
      embedding: vectors[j],
      embedded_text: b.text,
      model: 'embed-v4.0',
    }));

    const { error: upsertErr } = await sb
      .from('merital_product_embeddings')
      .upsert(upsertRows, { onConflict: 'product_sku' });

    if (upsertErr) throw new Error(`Upsert failed at batch ${i}: ${upsertErr.message}`);
    done += batch.length;
    console.log(`  embedded ${done}/${items.length}`);
  }

  console.log(`\n✓ Re-embedded ${done} products. Run eval-retrieval.ts to measure improvement.\n`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
