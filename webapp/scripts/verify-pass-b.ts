/**
 * Focused post-change checks for Pass B (3 changes).
 *
 * Scenario 1: Tami4 taste-after-filter follow-up
 * Scenario 2: Uncertain / hesitant customer — "יש משהו פשוט יותר?"
 * Scenario 3: Shipping / pickup policy — check for WhatsApp plain format
 * Scenario 4: Long messy conversation ending with kettle / coffee follow-up
 *
 * Run: npx tsx scripts/verify-pass-b.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());

async function test(
  id: string,
  turns: Array<{ user: string; label?: string; check?: string }>
) {
  const chatId = `pass-b-${runId}-${id}`;
  console.log(`\n${'═'.repeat(65)}`);
  console.log(`  SCENARIO: ${id}`);
  console.log('═'.repeat(65));

  for (const turn of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(turn.user, ctx);
    await saveConversationTurn(ctx, turn.user, result);
    const text = (result as { text?: string }).text ?? '';
    const meta = (result as { metadata?: Record<string, unknown> }).metadata ?? {};
    const handler = String(meta.handler ?? (result as { capability?: string }).capability ?? 'unknown');

    if (turn.label) {
      console.log(`\n  ► [${turn.label}]`);
      console.log(`  handler=${handler}`);
      console.log(`  User: "${turn.user}"`);
    } else {
      console.log(`\n  [setup] handler=${handler} — "${turn.user.slice(0, 60)}"`);
    }
    console.log(`  Bot: "${text.slice(0, 300).replace(/\n/g, ' | ')}"`);

    if (turn.check) {
      const lower = text.toLowerCase();
      // Simple format checks
      const hasBullets = /^[•\-\*] /m.test(text);
      const hasNumberedList = /^\d+\. /m.test(text);
      const hasMarkdownHeader = /^#+\s/m.test(text) || /\*\*[^*]+\*\*/.test(text);
      if (turn.check === 'no-markdown') {
        const pass = !hasBullets && !hasNumberedList && !hasMarkdownHeader;
        console.log(`  ✅ FORMAT CHECK (no markdown): ${pass ? 'PASS' : '❌ FAIL — markdown detected'}`);
        if (hasBullets) console.log('     → contains bullet points');
        if (hasNumberedList) console.log('     → contains numbered list');
        if (hasMarkdownHeader) console.log('     → contains headers/bold');
      }
      if (turn.check === 'no-product-rec') {
        // Should NOT jump to a product recommendation — expect clarification or guidance
        const jumpedToProduct = /(?:merital\.co\.il\/p\/|₪\d+|ב-₪)/i.test(text);
        console.log(`  ✅ NO-PRODUCT-REC CHECK: ${!jumpedToProduct ? 'PASS' : '❌ FAIL — product/price found in response'}`);
      }
      if (turn.check === 'troubleshooting-not-uv') {
        // Should give troubleshooting guidance, NOT jump to UV lamp recommendation
        const uvLampRecommend = /UV|מנורה\s*(?:חדשה|להחליף)|אולטרה\s*וולט/i.test(text) &&
          /₪|merital\.co\.il\/p\//i.test(text);
        const hasTroubleshooting = /(?:פלוש|ניקוי|שטיפה|בדיקה|כמה\s*ימים|להמתין|ייתכן|אולי|בדרך\s*כלל|לרוב|תת-תת|תת-תת)/i.test(text) ||
          /(?:לאחר\s*החלפה|אחרי\s*החלפה|בדרך\s*כלל|פעמים\s*שהמים|ימים\s*ראשונים)/i.test(text) ||
          handler.includes('policy');
        console.log(`  ✅ TROUBLESHOOT-NOT-UV CHECK:`);
        console.log(`     UV lamp rec: ${uvLampRecommend ? '❌ YES (bad)' : 'no (good)'}`);
        console.log(`     Troubleshooting/policy path: ${hasTroubleshooting ? '✅ YES' : 'unclear (check handler above)'}`);
        console.log(`     Handler is policy: ${handler.includes('policy') ? '✅ YES' : 'no'}`);
      }
    }
  }
}

async function main() {
  // ─── Scenario 1: Tami4 taste-after-filter ────────────────────────────────
  // Customer replaced filter, taste still bad. Must NOT recommend UV lamp.
  // Must route to troubleshooting guidance.
  await test('S1 — Tami4 taste-after-filter', [
    {
      user: 'יש לי תמי 4 פרימו, החלפתי את הפילטר לפני שבוע אבל הטעם של המים עדיין לא טוב',
      label: 'MUST give troubleshooting guidance — NOT recommend buying UV lamp',
      check: 'troubleshooting-not-uv',
    },
  ]);

  // Also test when "filter replaced" + taste complaint are split across turns
  await test('S1b — taste complaint in follow-up after filter mention', [
    { user: 'יש לי תמי 4, החלפתי פילטר' },
    {
      user: 'המים עדיין לא טעימים — מה הבעיה?',
      label: 'MUST give troubleshooting — NOT UV lamp',
      check: 'troubleshooting-not-uv',
    },
  ]);

  // ─── Scenario 2: Uncertain/hesitant customer ─────────────────────────────
  // "יש משהו פשוט יותר?" with no established lane.
  // Must NOT jump to a specific product recommendation.
  await test('S2 — Uncertain hesitant customer', [
    { user: 'אני לא בטוח שזה מה שאני צריך' },
    {
      user: 'יש משהו פשוט יותר?',
      label: 'MUST ask clarifying question or offer categories — NOT a specific product',
      check: 'no-product-rec',
    },
  ]);

  // ─── Scenario 3: Shipping / pickup policy formatting ─────────────────────
  // Policy answers must NOT use markdown bullets, headers, or numbered lists.
  await test('S3 — Shipping policy formatting', [
    {
      user: 'מה זמני המשלוח שלכם ויש נקודות איסוף?',
      label: 'MUST be plain WhatsApp-style prose — no bullets, no headers, no numbered list',
      check: 'no-markdown',
    },
  ]);

  // Also test a return policy question
  await test('S3b — Returns policy formatting', [
    {
      user: 'מה מדיניות ההחזרות? אם לא מתאים לי יש אפשרות להחזיר?',
      label: 'MUST be plain conversational text — no markdown formatting',
      check: 'no-markdown',
    },
  ]);

  // ─── Scenario 4: Long messy conversation → kettle/coffee follow-up ────────
  // After a long conversation about drinking water + scale,
  // a follow-up about kettle must NOT trigger washing machine / dishwasher logic.
  await test('S4 — Long conversation + kettle/coffee follow-up', [
    { user: 'שלום, אני מחפש פתרון כללי למים בבית' },
    { user: 'יש לנו קשיות מים גבוהה ואבנית מכל מיני מקומות' },
    { user: 'גם הקומקום מתלכלך מהר מאוד' },
    { user: 'ובאמת אנחנו גם שותים הרבה קפה' },
    {
      user: 'אז מה יעזור הכי הרבה לקומקום ולקפה?',
      label: 'MUST address kettle/coffee use-case — NOT recommend washing-machine/dishwasher product',
      check: 'no-product-rec',
    },
  ]);
}

main().catch(err => { console.error(err); process.exit(1); });
