import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

async function runFlow(name: string, turns: string[]) {
  const chatId = `product-new-test-${name}-${Date.now()}`;
  console.log(`\n${'='.repeat(55)}`);
  console.log(`FLOW: ${name}`);
  console.log('='.repeat(55));
  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx);
    await saveConversationTurn(ctx, msg, result);
    const text = result.action !== 'silent' ? result.text : '(silent)';
    const meta = result.action !== 'silent' ? result.metadata : {};
    const handler = (meta as any)?.handler;
    const intent = (meta as any)?.intent;
    const decision = (meta as any)?.decision;
    const products = result.action === 'answer' && result.products
      ? result.products.map((p: any) => p.sku).join(', ') : '(none)';
    console.log(`\n👤 ${msg}`);
    console.log(`🤖 ${text.slice(0, 400)}`);
    console.log(`📦 products: ${products}`);
    console.log(`🧭 handler=${handler ?? 'old'} intent=${intent ?? '?'}`);
    if (decision) {
      console.log(`📊 decision: use=${decision.use_case} constraint=${decision.install_constraint} budget=${decision.budget_tier} conf=${decision.confidence}`);
    }
  }
}

async function main() {
  await runFlow('Better water at home', [
    'אני רוצה מים יותר טעימים בבית',
  ]);

  await runFlow('Mini bar', [
    'אני מחפש מיני בר',
  ]);

  await runFlow('Simple budget', [
    'משהו פשוט וזול לטיהור מים',
  ]);

  await runFlow('Renter no-drill', [
    'אני בדירה שכורה ולא יכול לקדוח, יש פתרון?',
  ]);

  await runFlow('Whole house scale', [
    'יש לי אבנית בכל הבית, מה עושים?',
  ]);

  await runFlow('Vague question', [
    'יש לי בעיה עם המים',
  ]);

  await runFlow('Explicit RO', [
    'אני רוצה מערכת אוסמוזה הפוכה',
  ]);

  await runFlow('No installation at all', [
    'אני לא רוצה להתקין כלום, יש אפשרות?',
  ]);

  console.log('\n\nDone.');
}
main().catch(console.error);
