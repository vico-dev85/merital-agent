// Verify which version of merital_search_products is currently deployed.
// Calls the RPC directly with a known tag filter + high top_k and checks whether
// Olympic mini bar (sku RATB1RH1X5, empty tags) is in the results.
// If yes → soft filter is live. If no → the old hard filter is still deployed.
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { getOpenAI } from '../lib/openai/client';

(async () => {
  const supabase = createServiceClient();

  // Embed a mini bar query
  const embed = await getOpenAI().embeddings.create({
    model: 'text-embedding-3-small',
    input: 'מיני בר אולימפיק',
  });
  const vec = embed.data[0].embedding;

  // Call RPC with an aggressive tag filter that the Olympic unit does NOT satisfy
  // (Olympic has empty tags). If the new soft filter is live, Olympic still appears.
  // If the old hard filter is still there, Olympic will be absent.
  const { data, error } = await supabase.rpc('merital_search_products', {
    query_embedding: vec,
    query_tokens: ['מיני בר', 'אולימפיק'],
    tag_filter: { 'תואם': ['מיני בר'] },
    top_k: 50,
  });

  if (error) {
    console.error('RPC ERROR:', error.message);
    process.exit(1);
  }

  console.log(`Returned ${data.length} products for query "מיני בר אולימפיק" with tag_filter={"תואם":["מיני בר"]}, top_k=50`);
  console.log();

  let foundOlympic = false;
  for (let i = 0; i < data.length; i++) {
    const p = data[i];
    const mark = p.sku === 'RATB1RH1X5' ? ' ← OLYMPIC (empty tags)' : '';
    if (p.sku === 'RATB1RH1X5') foundOlympic = true;
    console.log(`  [${(i + 1).toString().padStart(2)}] ${p.similarity.toFixed(3)}  ${p.sku}  ${p.title}${mark}`);
  }

  console.log();
  if (foundOlympic) {
    console.log('✓ SOFT FILTER IS LIVE — Olympic (with empty tags) appears in results despite tag_filter.');
  } else {
    console.log('✗ HARD FILTER STILL IN EFFECT — Olympic is excluded because its tags don\'t match.');
    console.log('  Re-apply supabase/search_function.sql in the Supabase SQL Editor.');
  }

  process.exit(0);
})();
