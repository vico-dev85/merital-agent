import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import type { CapabilityResult } from '../lib/capabilities/types';

type Turn = { user: string; };
type TestCase = {
  id: string;
  category: string;
  turns: Turn[];
  expected: string;
};

const TESTS: TestCase[] = [
  // === BENCHMARK: Category A — filter only ===
  { id: 'bench-a1', category: 'A: filter_only', turns: [{ user: 'אני צריך רק פילטר לתמי 4 בלי מנורה' }], expected: 'filter_only slot, grounded price, no UV drift' },
  { id: 'bench-a2', category: 'A: filter_only', turns: [{ user: 'לא צריך סט שנתי, רק החלפה של הפילטר עצמו' }], expected: 'filter_only, not annual set' },
  { id: 'bench-a3', category: 'A: filter_only', turns: [{ user: 'יש לי תמי 4 ואני רוצה בלי UV, רק מסנן' }], expected: 'filter_only, explicit no-UV' },

  // === BENCHMARK: Category B — full set / with lamp ===
  { id: 'bench-b1', category: 'B: set_with_uv', turns: [{ user: 'אני צריך ערכה מלאה לתמי 4, גם פילטר וגם מנורה' }], expected: 'set_with_uv ~₪399' },
  { id: 'bench-b2', category: 'B: annual_set', turns: [{ user: 'תן לי את הסט השנתי לתמי 4 עם המנורה' }], expected: 'annual_set ~₪575' },
  { id: 'bench-b3', category: 'B: set_with_uv', turns: [{ user: 'מחפש החלפה מלאה לתמי 4 כולל UV' }], expected: 'set_with_uv ~₪399' },

  // === BENCHMARK: Category C — anti-scale ===
  { id: 'bench-c1', category: 'C: anti_scale', turns: [{ user: 'יש לי אבנית בכל הבית, לא למכשיר ספציפי' }], expected: 'Avnitron/Amiad, whole-house, NOT DEMIKAL' },
  { id: 'bench-c2', category: 'C: anti_scale', turns: [{ user: 'אני מחפש פתרון לאבנית בכניסה לבית' }], expected: 'whole-house anti-scale system' },
  { id: 'bench-c3', category: 'C: anti_scale', turns: [{ user: 'צריך משהו שיגן על הצנרת ועל הדוד מאבנית' }], expected: 'Avnitron Plus or Sapir Alpha' },

  // === BENCHMARK: Category D — help/guide ===
  { id: 'bench-d1', category: 'D: help_guide', turns: [{ user: 'איך מחליפים פילטר חלופי לתמי 4? יש מדריך?' }], expected: 'guide link + steps' },
  { id: 'bench-d2', category: 'D: help_guide', turns: [{ user: 'יש לכם וידאו או הסבר להתקנת פילטר לתמי 4?' }], expected: 'guide link or video reference' },

  // === CUSTOMER-STYLE: Test 1 — vague Tami4, no model ===
  { id: 'cust-1', category: 'Customer: vague Tami4',
    turns: [
      { user: 'היי צריך להחליף משהו בתמי 4' },
      { user: 'לא זוכר בדיוק מה' },
      { user: 'מה בדרך כלל צריך?' },
    ],
    expected: 'clarification or 2 clear lanes, no reckless generic fallback' },

  // === CUSTOMER-STYLE: Test 2 — unsure about lamp ===
  { id: 'cust-2', category: 'Customer: lamp uncertainty',
    turns: [
      { user: 'אני לא בטוח אם צריך גם מנורה' },
      { user: 'איך אני יודע אם צריך גם את זה או רק פילטר?' },
    ],
    expected: 'practical decision rule, helpful decision support' },

  // === CUSTOMER-STYLE: Test 3 — cheap on old Tami4 ===
  { id: 'cust-3', category: 'Customer: cheap old Tami4',
    turns: [
      { user: 'יש לי תמי 4 ישן כזה' },
      { user: 'תן לי משהו זול וטוב' },
      { user: 'לא צריך להגזים במחיר' },
    ],
    expected: 'low-price option without unsafe recommendation, practical tradeoff explanation' },

  // === CUSTOMER-STYLE: Test 4A — already replaced lamp ===
  { id: 'cust-4a', category: 'Customer: partial replacement',
    turns: [
      { user: 'החלפתי כבר מנורה' },
      { user: 'אני צריך רק את מה שנשאר' },
    ],
    expected: 'filter_only slot, no drift into full kit' },

  // === CUSTOMER-STYLE: Test 4B — already replaced filter ===
  { id: 'cust-4b', category: 'Customer: partial replacement',
    turns: [
      { user: 'החלפתי פילטר לא מזמן' },
      { user: 'צריך רק מנורה עכשיו' },
    ],
    expected: 'uv_lamp slot, no drift into full kit' },

  // === CUSTOMER-STYLE: Test 5 — whole-house scale with budget ===
  { id: 'cust-5', category: 'Customer: scale + budget',
    turns: [
      { user: 'יש לי אבנית בכל הבית' },
      { user: 'צריך משהו סטנדרטי לא יקר מדי' },
      { user: 'זה לכניסה לבית, לא למטבח' },
    ],
    expected: 'whole-house Avnitron/Amiad, budget-aware, no under-sink drift' },
];

async function runTest(test: TestCase): Promise<string[]> {
  const chatId = `master-${test.id}-${Date.now()}`;
  const lines: string[] = [];
  lines.push(`### ${test.id} — ${test.category}`);
  lines.push(`**Expected**: ${test.expected}\n`);

  for (let i = 0; i < test.turns.length; i++) {
    const turn = test.turns[i];
    try {
      const ctx = await loadConversation(chatId, 'demo');
      const result = await route(turn.user, ctx);
      await saveConversationTurn(ctx, turn.user, result);

      const text = result.action === 'silent' ? '(silent)' : (result.action === 'answer' ? result.text : `[${result.action}] ${result.text}`);
      const products = result.action === 'answer' && result.products
        ? result.products.map((p: any) => p.sku).join(', ') : '';
      const trace = (result.action !== 'silent' ? result.metadata?.agent_trace : null) as any;
      const tools = trace?.steps
        ?.filter((s: any) => s.kind === 'tool_call')
        ?.map((s: any) => `${s.name}${s.result?.ok ? '✓' : '✗'}`)
        ?.join(' → ') ?? '';
      const meta = result.action !== 'silent' ? result.metadata : undefined;
      const stockCorrected = meta?.stock_claim_corrected ? ' [STOCK CORRECTED]' : '';
      const policyBlocked = meta?.policy_ungrounded_flagged ? ' [WARRANTY BLOCKED]' : '';

      lines.push(`**Turn ${i + 1}**: \`${turn.user}\``);
      lines.push(`**Tools**: ${tools || '(none)'}`);
      lines.push(`**Products**: ${products || '(none)'}${stockCorrected}${policyBlocked}`);
      lines.push(`**Bot**: ${text.slice(0, 400)}\n`);
    } catch (e) {
      lines.push(`**Turn ${i + 1}**: \`${turn.user}\``);
      lines.push(`**ERROR**: ${e instanceof Error ? e.message : String(e)}\n`);
    }
  }
  lines.push('---\n');
  return lines;
}

async function main() {
  console.log('=== Running Master Test Plan ===\n');
  const allLines: string[] = ['# Master Test Plan Results\n', `Generated: ${new Date().toISOString()}\n`];

  for (const test of TESTS) {
    console.log(`[TEST] ${test.id}: ${test.category}`);
    const result = await runTest(test);
    allLines.push(...result);
  }

  const outPath = path.join(process.cwd(), 'test-reports', `master-test-${Date.now()}.md`);
  fs.writeFileSync(outPath, allLines.join('\n'));
  console.log(`\n✅ Done. Report: ${outPath}`);
}

main().catch(console.error);
