/**
 * Targeted test for C03 basket total + C19 Tami4 units-not-sold fix.
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());

async function runCase(id: string, turns: string[]) {
  const chatId = `tst-${runId}-${id}`;
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${id}`);
  console.log('─'.repeat(60));
  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx) as any;
    await saveConversationTurn(ctx, msg, result);
    const bot = (result.text || result.message || '').replace(/\n/g, ' | ');
    const handler = result.metadata?.handler || '?';
    console.log(`C: ${msg}`);
    console.log(`B: ${bot.slice(0, 140)}`);
    console.log(`H: [${handler}]`);
    console.log('');
  }
}

async function main() {
  await runCase('C03 — basket total', [
    'שלום, בית פרטי, יש לנו הרבה אבנית בצנרת ובדוד',
    'בנוסף לאבנית המים גם לא טעימים לשתייה',
    'יש מוצר אחד שפותר את שתי הבעיות?',
    'אוקיי אז כמה מוצרים צריך?',
    'כמה יעלה הכל?',
  ]);

  await runCase('C19 — Tami4 units not sold', [
    'מה ההבדל בין תמי 4 פרימו לפמילי?',
    'ואיזה כדאי לקנות?',
    'זה לבית עם 4 נפשות',
  ]);
}

main().catch(console.error);
