/**
 * Focused tests for Pass C — retest the exact scenarios the helper flagged.
 *
 * Run: npx tsx scripts/verify-pass-c.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());

function hasMarkdown(text: string): { pass: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (/^[-•]\s/m.test(text)) reasons.push('bullet point (- or •)');
  if (/^\d+\.\s/m.test(text)) reasons.push('numbered list');
  if (/\*\*[^*]+\*\*/.test(text)) reasons.push('bold **text**');
  if (/^#+\s/m.test(text)) reasons.push('markdown header');
  return { pass: reasons.length === 0, reasons };
}

async function test(
  id: string,
  turns: Array<{ user: string; label?: string; check?: string }>
) {
  const chatId = `pass-c-${runId}-${id}`;
  console.log(`\n${'═'.repeat(65)}`);
  console.log(`  ${id}`);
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
      console.log(`    handler: ${handler}`);
      console.log(`    User: "${turn.user}"`);
    } else {
      console.log(`\n  [setup] handler=${handler} — "${turn.user.slice(0, 70)}"`);
    }
    const display = text.slice(0, 300).replace(/\n/g, ' | ');
    console.log(`    Bot:  "${display}"`);

    if (turn.check === 'no-uv-lamp') {
      const uvLampJump = /UV|מנורה\s*(?:חדשה|להחליף|ל?תמי)|אולטרה\s*וולט/i.test(text) &&
        /₪\d|merital\.co\.il\/p\//i.test(text);
      const isPolicy = handler.includes('policy') || handler === 'product_new';
      console.log(`    ✅ UV-lamp-jump check: ${uvLampJump ? '❌ FAIL — UV lamp product link found' : 'no UV lamp jump (good)'}`);
      console.log(`    ✅ Handler gives guidance: ${isPolicy ? 'YES (policy path used)' : 'check response manually'}`);
    }
    if (turn.check === 'no-product-jump') {
      const jumped = /₪\s?\d{2,5}|merital\.co\.il\/p\//i.test(text);
      console.log(`    ✅ No-product-jump: ${jumped ? '❌ FAIL — price/link in response' : '✅ PASS — no product jump'}`);
    }
    if (turn.check === 'no-markdown') {
      const { pass, reasons } = hasMarkdown(text);
      console.log(`    ✅ Markdown check: ${pass ? '✅ PASS' : `❌ FAIL — ${reasons.join(', ')}`}`);
    }
    if (turn.check === 'uses-context') {
      const hasWaterContext = /טיהור|סינון|מים|אבנית|פילטר|מסנן/i.test(text);
      console.log(`    ✅ Context retention: ${hasWaterContext ? '✅ relevant answer' : '❌ answer seems off-context'}`);
    }
  }
}

async function main() {
  // ─── T1: Direct taste-after-filter (exact helper test message) ────────────
  await test('T1 — Direct taste-after-filter (helper\'s exact message)', [
    {
      user: 'יש לי תמי 4 פרימו והחלפתי פילטר אבל הטעם עדיין לא טוב',
      label: 'MUST give troubleshooting — NOT recommend UV lamp',
      check: 'no-uv-lamp',
    },
  ]);

  // ─── T2: Uncertain customer — S2 from previous pass ──────────────────────
  await test('T2 — Uncertain customer (S2)', [
    { user: 'אני לא בטוח שזה מה שאני צריך' },
    {
      user: 'יש משהו פשוט יותר?',
      label: 'MUST ask clarifying question — NOT jump to a product',
      check: 'no-product-jump',
    },
  ]);

  // ─── T3: Policy returns formatting ───────────────────────────────────────
  await test('T3 — Returns policy (numbered-list regression)', [
    {
      user: 'מה מדיניות ההחזרות שלכם?',
      label: 'MUST be plain prose — no numbered list, no bullets, no bold',
      check: 'no-markdown',
    },
  ]);

  // ─── T4: Long chat + context anchoring ───────────────────────────────────
  // RO system confirmed early; then 7 turns later ask "which one was it again?"
  await test('T4 — Long conversation context retention (RO established early)', [
    { user: 'שלום, אני מחפש מערכת אוסמוזה לבית' },
    { user: 'כן, יש לנו בית רגיל ואפשר להתקין מתחת לכיור' },
    { user: 'מה ההבדל בין האופציות?' },
    { user: 'מה האחריות על המוצרים?' },
    { user: 'כמה זמן לוקח המשלוח?' },
    { user: 'אוקיי ואיך אני יודע מה לקנות?' },
    {
      user: 'בסוף, איזה מערכת מתאימה לבית שלנו?',
      label: 'MUST recommend RO system — not revert to generic clarifying question',
      check: 'uses-context',
    },
  ]);

  // ─── T5: Guide meta-question after guide URL ─────────────────────────────
  await test('T5 — Guide meta-question: "can I do it myself?"', [
    { user: 'יש מדריך להחלפת פילטר לתמי 4?' },
    {
      user: 'אפשר לעשות את זה לבד?',
      label: 'MUST classify as guide intent — NOT product_followup',
      check: 'no-product-jump',
    },
  ]);

  // ─── T6: Direct "הטעם עדיין לא טוב" variant with no Tami4 context ────────
  // (Should NOT trigger isTami4TasteAfterFilter — no Tami4 in context)
  await test('T6 — Taste complaint without Tami4 context (should NOT over-route)', [
    {
      user: 'המים אצלנו לא טעימים, הטעם עדיין לא טוב',
      label: 'MUST route to product recommendation — NOT troubleshooting (no Tami4)',
      check: 'uses-context',
    },
  ]);
}

main().catch(err => { console.error(err); process.exit(1); });
