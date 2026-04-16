import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

async function runFlow(name: string, turns: string[]) {
  const chatId = `policy-test-${name}-${Date.now()}`;
  console.log(`\n=== ${name} ===`);
  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx);
    await saveConversationTurn(ctx, msg, result);
    const text = result.action !== 'silent' ? result.text : '(silent)';
    const meta = result.action !== 'silent' ? result.metadata : {};
    const handler = (meta as any)?.handler;
    const intent = (meta as any)?.intent;
    console.log(`\n👤 ${msg}`);
    console.log(`🤖 ${text.slice(0, 300)}`);
    if (handler) console.log(`🧭 handler=${handler}, intent=${intent}`);
  }
}

async function main() {
  await runFlow('Warranty Question', [
    'אם אני מתקין לבד האחריות נשמרת?',
  ]);
  await runFlow('Shipping Question', [
    'יש משלוח חינם?',
  ]);
  await runFlow('Returns Question', [
    'אפשר להחזיר מוצר אם לא אהבתי אותו?',
  ]);
  await runFlow('Store Hours', [
    'מתי אתם פתוחים?',
  ]);
  console.log('\n\nDone.');
}
main().catch(console.error);
