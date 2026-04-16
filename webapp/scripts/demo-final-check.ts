import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

function fmt(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '*$1*')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1:\n$2')
    .replace(/\[\[PRODUCT:[^\]]+\]\]/g, '')
    .replace(/^#{1,3}\s+.*/gm, '')
    .replace(/[\u0600-\u06FF\u0750-\u077F]+[^.!?\n]*/g, '')
    .replace(/^(?:שמע|תשמע|תראה|אחי|גבר)[,!.\s]*/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function runFlow(name: string, turns: string[]) {
  const chatId = `final-${name}-${Date.now()}`;
  console.log(`\n${'='.repeat(50)}`);
  console.log(`FLOW: ${name}`);
  console.log('='.repeat(50));

  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx);
    await saveConversationTurn(ctx, msg, result);

    const text = result.action === 'silent' ? '(silent)' : fmt(result.text);
    const products = result.action === 'answer' && result.products
      ? result.products.map((p: any) => `${p.sku} (${p.title.slice(0, 40)})`).join('\n    ') : '(none)';
    const meta = result.action !== 'silent' ? result.metadata : {};
    const blocked = (meta as any)?.tami4_compat_blocked;

    console.log(`\n👤 USER: ${msg}`);
    console.log(`🤖 BOT:\n${text}`);
    console.log(`📦 PRODUCTS:\n    ${products}`);
    if (blocked && blocked.length > 0) console.log(`🚫 BLOCKED: ${blocked.join(', ')}`);
  }
}

async function main() {
  await runFlow('Flow-A-Tami4-FilterOnly', [
    'יש לי תמי 4, צריך להחליף פילטרים',
    'יש משהו יותר זול בלי מנורה?',
  ]);

  await runFlow('Flow-B-Scale-Budget', [
    'יש לי אבנית בכל הבית, מה עושים?',
    'משהו סטנדרטי, לא יקר מדי',
  ]);

  console.log('\n\nDone.');
}
main().catch(console.error);
