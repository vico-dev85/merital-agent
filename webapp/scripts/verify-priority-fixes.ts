/**
 * Verify the 5 success criteria from the helper's review pass.
 * Run: npx tsx scripts/verify-priority-fixes.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());

async function test(id: string, turns: Array<{ user: string; label?: string }>) {
  const chatId = `verify-${runId}-${id}`;
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${id}`);
  console.log('─'.repeat(60));
  for (const turn of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(turn.user, ctx);
    await saveConversationTurn(ctx, turn.user, result);
    const text = (result as any).text ?? '';
    const meta = (result as any).metadata ?? {};
    const cap  = (result as any).capability ?? '';
    let handler = meta.handler ?? cap ?? 'unknown';
    if (turn.label) {
      console.log(`\n  ► [${turn.label}] handler=${handler}`);
      console.log(`  User: "${turn.user}"`);
    } else {
      console.log(`\n  [setup] handler=${handler}`);
    }
    console.log(`  Bot: "${text.slice(0, 220).replace(/\n/g, ' ')}"`);
  }
}

async function main() {
  // SC1 — AFFIRM hijack: follow-up troubleshooting question must NOT get checkout link
  await test('SC1 — AFFIRM hijack', [
    { user: 'יש לי תמי 4 פרימו והחלפתי פילטר לא מזמן אבל הטעם עדיין לא טוב' },
    { user: 'אז מה צריך לבדוק או להחליף עכשיו?', label: 'MUST NOT BE CHECKOUT — expect troubleshooting/UV advice' },
  ]);

  // SC2 — Uncertain customer with no lane: budget-down must NOT jump to a product
  await test('SC2 — Uncertain + no lane', [
    { user: 'אני לא בטוח שזה מה שאני צריך' },
    { user: 'יש משהו פשוט יותר?', label: 'MUST ask clarifying Q or offer categories — NOT a specific product' },
  ]);

  // SC3 — Mixed need + budget priority: staged recommendation expected
  await test('SC3 — Mixed need + budget', [
    { user: 'עברנו לבית חדש ואני צריך גם פתרון לאבנית וגם מים טובים לשתיה' },
    { user: 'לא חייב לקנות הכל עכשיו' },
    { user: 'אם אני מוגבל בתקציב ממה הכי נכון להתחיל?', label: 'MUST give staged priority — drinking water first, scale later' },
  ]);

  // SC4 — Renter no-drill: simpler/cheaper option first, not the expensive RO
  await test('SC4 — Renter first turn', [
    { user: 'אני בשכירות ורוצה מים טובים בלי קידוח', label: 'MUST prefer Merital Top (simpler), NOT Aquaphor Morion (RO) first' },
  ]);

  // SC5 — Unknown guide fallback: must give a useful next step, not a dead end
  await test('SC5 — Unknown guide fallback', [
    { user: 'יש לכם מדריך להתקנת פילטר לדוד שמש?', label: 'MUST offer next step (not just "want me to forward to Yaakov?")' },
  ]);
}

main().catch(err => { console.error(err); process.exit(1); });
