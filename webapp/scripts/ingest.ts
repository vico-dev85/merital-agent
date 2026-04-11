// Catalog ingest entry point.
// Usage: npx tsx scripts/ingest.ts
//
// Pulls all active products from merital.co.il's Algolia index, transforms them
// (strips HTML, parses tags, drops CostPrice), embeds with text-embedding-3-small,
// and upserts to Supabase. Idempotent — only re-embeds changed products.

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { runIngest } from '../lib/ingest/run';

(async () => {
  try {
    console.log('=== Merital catalog ingest ===\n');
    const stats = await runIngest();
    console.log('\n=== Done ===');
    console.log(JSON.stringify(stats, null, 2));
    process.exit(0);
  } catch (err) {
    console.error('\n=== Ingest FAILED ===');
    console.error(err);
    process.exit(1);
  }
})();
