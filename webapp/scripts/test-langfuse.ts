import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { initLangfuse, flushLangfuse } from '../lib/telemetry/langfuse-init';
initLangfuse();

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

async function main() {
  const chatId = `langfuse-test-${Date.now()}`;
  console.log(`\n[test] Sending test message with chatId: ${chatId}`);

  const ctx = await loadConversation(chatId, 'demo');
  const result = await route('יש לי תמי 4, צריך להחליף פילטרים', ctx);
  await saveConversationTurn(ctx, 'יש לי תמי 4, צריך להחליף פילטרים', result);

  if (result.action !== 'silent') {
    console.log(`\n[test] Bot reply: ${result.text.slice(0, 200)}`);
  }

  console.log('\n[test] Flushing traces to Langfuse...');
  await flushLangfuse();
  console.log('[test] Done. Check https://cloud.langfuse.com → Traces');
  process.exit(0);
}
main().catch(async (e) => {
  console.error(e);
  await flushLangfuse();
  process.exit(1);
});
