// Catalog ingest entry point.
// Usage:
//   npx tsx scripts/ingest.ts                  (idempotent — only changed products)
//   npx tsx scripts/ingest.ts --force-reembed  (re-embed everything — use when switching model)
//
// Pulls all active products from merital.co.il's Algolia index, transforms them
// (strips HTML, parses tags, drops CostPrice), generates one-line Hebrew summaries
// via gpt-4o-mini, embeds with Cohere embed-v4, and upserts to Supabase.

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { runIngest } from '../lib/ingest/run';

(async () => {
  try {
    const forceReembed = process.argv.includes('--force-reembed');
    console.log(`=== Merital catalog ingest ${forceReembed ? '(FORCE REEMBED)' : ''} ===\n`);
    const stats = await runIngest({ forceReembed });
    console.log('\n=== Done ===');
    console.log(JSON.stringify(stats, null, 2));
    process.exit(0);
  } catch (err) {
    console.error('\n=== Ingest FAILED ===');
    console.error(err);
    process.exit(1);
  }
})();
