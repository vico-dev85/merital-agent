// Direct retrieval probe — calls retrieve() with a query and prints the full ranked list
// with similarity scores, so we can see exactly what the SQL function is returning.
// Usage: npx tsx scripts/debug-retrieval.ts "your query"

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { retrieve } from '../lib/rag/retrieve';

const query = process.argv.slice(2).join(' ') || 'מיני בר';

(async () => {
  console.log(`QUERY: "${query}"`);
  console.log();

  const result = await retrieve(query, { topK: 10 });

  console.log(`ENTITIES:    ${JSON.stringify(result.entities.tags)}`);
  console.log(`TAG FILTER:  ${JSON.stringify(result.tagFilter)}`);
  console.log(`TOKENS:      [${result.queryTokens.join(', ')}]`);
  console.log();
  console.log(`RETRIEVED ${result.products.length} products (top 10):`);
  for (const p of result.products) {
    console.log(`  [${p.similarity.toFixed(3)}] ${p.sku}  ${p.title}`);
  }

  process.exit(0);
})();
