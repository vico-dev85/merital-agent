/**
 * Smoke test for the RAG fallback handler.
 * These queries deliberately don't fit any known use_case so the
 * decision map returns 'fallback' and RAG kicks in.
 *
 * Run: npx tsx scripts/test-rag-fallback.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { runProductNewHandler } from '../lib/agents/core/handlers/product-new-handler';
import { getTenantConfig } from '../lib/agents/core/tenant-registry';

const config = getTenantConfig('merital');
const chatId = 'test-rag-fallback';

const QUERIES = [
  'יש לכם משהו לקולר ב-250 שקל בערך?',
  'אני מחפש מכשיר לחדר כביסה',
  'מה אתם ממליצים על מים לתינוק?',
  'יש לי מכונת קפה ורוצה מים יותר טובים בשבילה',
];

async function main() {
  for (const message of QUERIES) {
    console.log('\n' + '─'.repeat(60));
    console.log(`Q: ${message}`);
    const result = await runProductNewHandler({
      message,
      history: [],
      config,
      chatId,
      customerName: null,
    });
    console.log(`SKUs: ${result.productSkus?.join(', ') ?? '(none)'}`);
    console.log(`Handler: ${result.recommendation?.action ?? '?'}`);
    console.log(`\nA: ${result.text}`);
  }
  console.log('\n' + '─'.repeat(60));
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
