// Test harness for the RAG pipeline.
// Usage: npx tsx scripts/test-rag.ts
//
// Runs a list of Hebrew queries through entity extraction → retrieval → LLM decide,
// printing what happened at each step. Use this to validate quality before building the UI.

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { retrieve } from '../lib/rag/retrieve';
import { decide } from '../lib/rag/decide';
import type { BotDecision } from '../lib/rag/types';

const TEST_QUERIES: string[] = [
  'יש לכם אוסמוזה הפוכה?',
  'מה הדגמים של תמי 4?',
  'אני צריך פילטר לתמי 4 פמילי',
  'מחיר של ROP DOMO 500',
  'איפה ההזמנה שלי?',
  'אני צריך פילטר',
  'רוצה לדבר עם בן אדם',
  'מערכת אוסמוזה לבית',
  'מה ההבדל בין קומפקט למיני ספיר?',
  'יש מסנן לעמיעד?',
];

function renderDecision(d: BotDecision): string {
  if (d.action === 'answer') {
    return `ACTION: answer
  reply_hebrew: ${d.reply_hebrew}
  product_skus: [${d.product_skus.join(', ')}]`;
  }
  if (d.action === 'clarify') {
    return `ACTION: clarify
  question_hebrew: ${d.question_hebrew}`;
  }
  return `ACTION: escalate
  reason: ${d.reason}
  message_hebrew: ${d.message_hebrew}`;
}

(async () => {
  let success = 0;
  let failed = 0;
  const started = Date.now();

  for (const query of TEST_QUERIES) {
    console.log('═'.repeat(75));
    console.log(`QUERY: ${query}`);
    console.log('─'.repeat(75));

    try {
      const retrieval = await retrieve(query);
      console.log(`ENTITIES:  ${JSON.stringify(retrieval.entities.tags)}`);
      console.log(`TAG FILTER: ${JSON.stringify(retrieval.tagFilter)}`);
      console.log(`TOKENS:    [${retrieval.queryTokens.join(', ')}]`);
      console.log(`RETRIEVED ${retrieval.products.length} products:`);
      for (const p of retrieval.products) {
        console.log(`  [${p.similarity.toFixed(3)}] ${p.title}  (${p.sku})`);
      }
      console.log();

      const decision = await decide({
        message: query,
        history: [],
        products: retrieval.products,
      });

      console.log(renderDecision(decision));
      success++;
    } catch (err) {
      console.error('ERROR:', err instanceof Error ? err.message : err);
      failed++;
    }
    console.log();
  }

  console.log('═'.repeat(75));
  console.log(
    `Done. ${success} succeeded, ${failed} failed, total time: ${((Date.now() - started) / 1000).toFixed(1)}s`
  );
  process.exit(failed > 0 ? 1 : 0);
})();
