/**
 * Backfill description_plain from scraped product JSON files.
 *
 * For each file in scraped-site/products/*.json:
 *   - Extract data.sku and data.description_text
 *   - If scraped description_text is longer than the current DB description_plain,
 *     update the DB row (richer text → better embeddings)
 *
 * Safe to re-run: only updates where scraped text is strictly longer than what's
 * already in DB. Never overwrites with shorter or empty text.
 *
 * Run:
 *   npx tsx scripts/backfill-scraped-descriptions.ts           (live run)
 *   npx tsx scripts/backfill-scraped-descriptions.ts --dry-run (show what would change)
 *
 * After running: execute `npx tsx scripts/reembed-products.ts` to rebuild embeddings.
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { createServiceClient } from '../lib/supabase/server';

const DRY_RUN = process.argv.includes('--dry-run');
const SCRAPED_DIR = path.join(process.cwd(), 'scraped-site', 'products');
const BATCH_SIZE = 50;

type ScrapedProduct = {
  sku: string;
  description_text: string;
};

type ProductRow = {
  sku: string;
  description_plain: string | null;
};

// ── Load and parse scraped files ──────────────────────────────────────────────

function loadScrapedProducts(): ScrapedProduct[] {
  const files = fs.readdirSync(SCRAPED_DIR).filter(f => f.endsWith('.json'));
  const results: ScrapedProduct[] = [];
  let skipped = 0;

  for (const file of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(SCRAPED_DIR, file), 'utf-8'));
      const data = raw.data ?? raw;
      const sku: string = data.sku ?? raw.sku ?? '';
      const description_text: string = data.description_text ?? '';

      if (!sku || !description_text || description_text.length < 50) {
        skipped++;
        continue;
      }

      results.push({ sku, description_text });
    } catch {
      skipped++;
    }
  }

  console.log(`Loaded ${results.length} scraped products (${skipped} files skipped / no usable data)`);
  return results;
}

// ── Fetch current DB descriptions ─────────────────────────────────────────────

async function fetchDbDescriptions(skus: string[]): Promise<Map<string, string | null>> {
  const sb = createServiceClient();
  const map = new Map<string, string | null>();

  // Fetch in chunks to avoid URL length limits
  for (let i = 0; i < skus.length; i += 100) {
    const chunk = skus.slice(i, i + 100);
    const { data, error } = await sb
      .from('merital_products')
      .select('sku, description_plain')
      .in('sku', chunk)
      .eq('is_active', true);

    if (error) throw new Error(`DB fetch error: ${error.message}`);
    for (const row of (data ?? []) as ProductRow[]) {
      map.set(row.sku, row.description_plain);
    }
  }

  return map;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\nBackfill scraped descriptions → merital_products.description_plain`);
  if (DRY_RUN) console.log('Mode: DRY RUN (no writes)\n');
  else console.log('Mode: LIVE (will write to DB)\n');

  const scraped = loadScrapedProducts();
  const skus = scraped.map(s => s.sku);

  console.log('Fetching current DB descriptions...');
  const dbDescriptions = await fetchDbDescriptions(skus);
  console.log(`Found ${dbDescriptions.size} matching products in DB\n`);

  // Determine which products need updating
  const toUpdate: Array<{ sku: string; description_plain: string }> = [];
  let skuNotInDb = 0;
  let scrapedNotRicher = 0;
  let sampleUpdates: string[] = [];

  for (const { sku, description_text } of scraped) {
    if (!dbDescriptions.has(sku)) {
      skuNotInDb++;
      continue;
    }

    const currentDesc = dbDescriptions.get(sku) ?? '';
    const currentLen = currentDesc.length;
    const scrapedLen = description_text.length;

    if (scrapedLen <= currentLen) {
      scrapedNotRicher++;
      continue;
    }

    // Scraped is richer — queue for update
    toUpdate.push({ sku, description_plain: description_text });
    if (sampleUpdates.length < 5) {
      sampleUpdates.push(
        `  SKU: ${sku} | DB: ${currentLen} chars → scraped: ${scrapedLen} chars (+${scrapedLen - currentLen})`,
      );
    }
  }

  console.log(`Results:`);
  console.log(`  Will update:       ${toUpdate.length} products (scraped description is richer)`);
  console.log(`  Scraped not richer: ${scrapedNotRicher} products (DB already has better or equal text)`);
  console.log(`  SKU not in DB:      ${skuNotInDb} products (scraped but not in product catalog)\n`);

  if (sampleUpdates.length > 0) {
    console.log('Sample updates:');
    sampleUpdates.forEach(s => console.log(s));
    console.log('');
  }

  if (toUpdate.length === 0) {
    console.log('Nothing to update. DB descriptions are already as rich as scraped data.');
    return;
  }

  if (DRY_RUN) {
    console.log('Dry run done. Remove --dry-run to apply updates.');
    return;
  }

  // Write updates in batches
  const sb = createServiceClient();
  let done = 0;

  for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
    const batch = toUpdate.slice(i, i + BATCH_SIZE);

    // Upsert per-row (Supabase upsert with partial columns)
    for (const row of batch) {
      const { error } = await sb
        .from('merital_products')
        .update({ description_plain: row.description_plain, updated_at: new Date().toISOString() })
        .eq('sku', row.sku);

      if (error) {
        console.warn(`  Failed to update SKU ${row.sku}: ${error.message}`);
      }
    }

    done += batch.length;
    process.stdout.write(`  Updated ${done}/${toUpdate.length}\r`);
  }

  console.log(`\n✓ Updated ${done} products with richer scraped descriptions.`);
  console.log('\nNext step: run  npx tsx scripts/reembed-products.ts  to rebuild embeddings.\n');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
