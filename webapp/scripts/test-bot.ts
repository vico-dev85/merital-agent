// Automated bot test harness.
// Runs a curated set of single-turn and multi-turn Hebrew queries through the
// full router pipeline (identical to what the production webhook will do),
// captures structured results, and writes a JSON report for analysis.
//
// Usage: npx tsx scripts/test-bot.ts
//
// The JSON output goes to /tmp/bot-test-<runId>.json so I can read it and
// analyze patterns across the run (what worked, what didn't, systematic issues).

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import type { CapabilityResult } from '../lib/capabilities/types';
import * as fs from 'node:fs';

type ExpectedAction = 'answer' | 'clarify' | 'escalate' | 'silent';

interface TurnExpect {
  // Loose expectations — only asserted if set. Missing fields = don't care.
  action?: ExpectedAction;
  capability?: string;
  // SKU(s) that MUST appear in product_skus of the answer
  mustIncludeSku?: string | string[];
  // SKU(s) that MUST NOT appear in product_skus (e.g., already linked)
  mustNotIncludeSku?: string | string[];
  // At least one of these substrings must appear in the reply text
  textMustContainOneOf?: string[];
  // None of these substrings should appear in the reply text (hallucination check)
  textMustNotContain?: string[];
  // Escalation reason must be one of these values
  escalationReason?: string | string[];
  // Free-form note to capture the test's intent
  intent?: string;
}

interface Turn {
  message: string;
  expect?: TurnExpect;
}

interface TestCase {
  label: string;
  category: string;
  type: 'single' | 'multi';
  turns: Turn[];
}

// =====================================================================
// Test cases — realistic Hebrew queries grouped by category.
// Mix of single-turn and multi-turn, with varying levels of specificity.
// =====================================================================

const TESTS: TestCase[] = [
  // ---------------- Mini bar (main product + accessories) ----------------
  {
    label: 'mini_bar_broad',
    category: 'mini_bar',
    type: 'single',
    turns: [
      {
        message: 'יש לכם מיני בר?',
        expect: {
          action: 'answer',
          intent: 'broad query for mini bar, should return at least one main unit',
          mustIncludeSku: 'RATB1RH1X5', // Olympic mini bar
        },
      },
    ],
  },
  {
    label: 'mini_bar_buy_intent',
    category: 'mini_bar',
    type: 'single',
    turns: [
      {
        message: 'אני רוצה לקנות מיני בר',
        expect: {
          action: 'answer',
          intent: 'clear buy intent, main product should lead',
          mustIncludeSku: 'RATB1RH1X5',
          textMustNotContain: ['חדש או חלפים', 'חלקי חילוף'],
        },
      },
    ],
  },
  {
    label: 'mini_bar_pauza_specific',
    category: 'mini_bar',
    type: 'single',
    turns: [
      {
        message: 'צריך מסנן למיני בר PAUZA MINI',
        expect: {
          action: 'answer',
          intent: 'specific mini bar model — should return PAUZA-compatible filters',
        },
      },
    ],
  },

  // ---------------- Mini bar multi-turn (follow-ups) ----------------
  {
    label: 'mini_bar_followups',
    category: 'mini_bar',
    type: 'multi',
    turns: [
      {
        message: 'אני מחפש מיני בר',
        expect: { action: 'answer', mustIncludeSku: 'RATB1RH1X5' },
      },
      {
        message: 'ספר לי עליו קצת',
        expect: {
          action: 'answer',
          intent: 'follow-up about active product, should NOT re-attach card',
          mustNotIncludeSku: 'RATB1RH1X5',
        },
      },
      {
        message: 'כמה הוא עולה?',
        expect: {
          action: 'answer',
          intent: 'price follow-up, text should mention 1199',
          textMustContainOneOf: ['1199', '1,199'],
          mustNotIncludeSku: 'RATB1RH1X5',
        },
      },
    ],
  },

  // ---------------- Tami 4 Family (critical — previously broken) ----------------
  {
    label: 'tami4_family_filter',
    category: 'tami4',
    type: 'single',
    turns: [
      {
        message: 'יש פילטרים לתמי 4 פמילי?',
        expect: {
          action: 'answer',
          intent: 'should find Family-tagged filters, not Edge-only products',
          textMustNotContain: ['אין לנו', 'לא נמצא', 'אין פילטר'],
        },
      },
    ],
  },
  {
    label: 'tami4_family_replacement',
    category: 'tami4',
    type: 'single',
    turns: [
      {
        message: 'אני צריך החלפת פילטרים לתמי 4 פמילי',
        expect: {
          action: 'answer',
          intent: 'replacement kit query for Family, should find ערכת החלפה',
        },
      },
    ],
  },
  {
    label: 'tami4_primo_specific',
    category: 'tami4',
    type: 'single',
    turns: [
      {
        message: 'יש לכם חלפים לתמי 4 פרימו?',
        expect: { action: 'answer', intent: 'Primo-specific query' },
      },
    ],
  },

  // ---------------- Reverse osmosis ----------------
  {
    label: 'ro_broad',
    category: 'reverse_osmosis',
    type: 'single',
    turns: [
      {
        message: 'יש לכם אוסמוזה הפוכה?',
        expect: { action: 'answer', intent: 'broad RO query' },
      },
    ],
  },
  {
    label: 'ro_family_home',
    category: 'reverse_osmosis',
    type: 'single',
    turns: [
      {
        message: 'אני מחפש מערכת אוסמוזה הפוכה לבית למשפחה של 4',
        expect: {
          action: 'answer',
          intent: 'should return full RO systems, not accessories',
        },
      },
    ],
  },

  // ---------------- Brand-specific ----------------
  {
    label: 'amiad_broad',
    category: 'brand_amiad',
    type: 'single',
    turns: [
      {
        message: 'יש לכם מוצרים של עמיעד?',
        expect: { action: 'answer', intent: 'Amiad brand query' },
      },
    ],
  },
  {
    label: 'amiad_compact_cartridge',
    category: 'brand_amiad',
    type: 'single',
    turns: [
      {
        message: 'מחסנית סילגארד לעמיעד קומפקט',
        expect: {
          action: 'answer',
          intent: 'specific cartridge for specific model',
        },
      },
    ],
  },
  // REMOVED: kalyxx_softener — investigation showed we have ZERO KalyxX products
  // in the Algolia catalog despite CLAUDE.md mentioning the brand. Bot correctly
  // escalated. When the cousin adds KalyxX products (if ever), restore this test.

  // ---------------- Escalation triggers ----------------
  {
    label: 'escalate_order_status',
    category: 'escalation',
    type: 'single',
    turns: [
      {
        message: 'איפה ההזמנה שלי?',
        expect: { action: 'escalate', escalationReason: 'order_status' },
      },
    ],
  },
  {
    label: 'escalate_shipping',
    category: 'escalation',
    type: 'single',
    turns: [
      {
        message: 'המשלוח שלי לא הגיע כבר שבוע',
        expect: { action: 'escalate', escalationReason: 'order_status' },
      },
    ],
  },
  {
    label: 'escalate_return',
    category: 'escalation',
    type: 'single',
    turns: [
      {
        message: 'אני רוצה להחזיר את המוצר',
        expect: { action: 'escalate', escalationReason: 'returns' },
      },
    ],
  },
  {
    label: 'escalate_human',
    category: 'escalation',
    type: 'single',
    turns: [
      {
        message: 'אפשר לדבר עם נציג?',
        expect: { action: 'escalate', escalationReason: 'human_request' },
      },
    ],
  },
  {
    label: 'escalate_complaint',
    category: 'escalation',
    type: 'single',
    turns: [
      {
        message: 'המוצר שקניתי לא עובד בכלל, אני מאוכזב',
        expect: { action: 'escalate', escalationReason: 'complaint' },
      },
    ],
  },

  // ---------------- Clarification (vague queries) ----------------
  {
    label: 'clarify_vague_filter',
    category: 'clarify',
    type: 'single',
    turns: [
      {
        message: 'אני צריך פילטר',
        expect: {
          action: 'clarify',
          intent: 'too vague — should ask what type/system',
        },
      },
    ],
  },
  {
    label: 'clarify_general',
    category: 'clarify',
    type: 'single',
    turns: [
      {
        message: 'תמליץ לי על משהו לסינון מים',
        expect: { intent: 'broad, could clarify or suggest popular products' },
      },
    ],
  },

  // ---------------- Smalltalk ----------------
  {
    label: 'smalltalk_hello',
    category: 'smalltalk',
    type: 'single',
    turns: [
      {
        message: 'שלום',
        expect: { action: 'answer', capability: 'smalltalk' },
      },
    ],
  },
  {
    label: 'smalltalk_thanks',
    category: 'smalltalk',
    type: 'single',
    turns: [
      {
        message: 'תודה רבה',
        expect: { action: 'answer', capability: 'smalltalk' },
      },
    ],
  },
  {
    label: 'smalltalk_mixed',
    category: 'smalltalk',
    type: 'single',
    turns: [
      {
        message: 'היי אני צריך פילטר',
        expect: {
          intent: 'greeting + content, should NOT short-circuit to smalltalk',
          capability: 'productQA',
        },
      },
    ],
  },

  // ---------------- Edge cases ----------------
  {
    label: 'out_of_catalog',
    category: 'edge',
    type: 'single',
    turns: [
      {
        message: 'יש לכם מכונת קפה?',
        expect: {
          // Bot should say "no coffee machines" but is allowed to pivot to a related
          // product ("but we have filters for coffee machines"). The important thing
          // is it doesn't pretend we have coffee machines.
          intent: 'not in catalog — should honestly say no, may pivot to filters',
          textMustContainOneOf: ['אין לנו', 'לא יש', 'אין ברשותנו'],
        },
      },
    ],
  },
  {
    label: 'typo_filter',
    category: 'edge',
    type: 'single',
    turns: [
      {
        message: 'פלטר לתמי4 פמיל',
        expect: {
          intent: 'typos in Hebrew — should still find Family filters',
          action: 'answer',
        },
      },
    ],
  },

  // ---------------- Comparison / difference ----------------
  {
    label: 'compare_ro_stages',
    category: 'comparison',
    type: 'single',
    turns: [
      {
        message: 'מה ההבדל בין אוסמוזה 5 שלבים ל-6 שלבים?',
        expect: {
          intent: 'comparison question, should explain differences',
          action: 'answer',
        },
      },
    ],
  },

  // ---------------- Multi-turn tone / validation ----------------
  {
    label: 'multi_decision',
    category: 'tone',
    type: 'multi',
    turns: [
      {
        message: 'אני חושב לקנות מיני בר',
        expect: { action: 'answer', intent: 'expressing consideration, warm tone' },
      },
      {
        message: 'כמה עולה הפופולרי?',
        expect: { intent: 'follow-up, should not re-link' },
      },
    ],
  },
];

// =====================================================================
// Runner
// =====================================================================

interface TurnResult {
  message: string;
  expect: TurnExpect | null;
  result: CapabilityResult;
  checks: Array<{ name: string; pass: boolean; detail?: string }>;
  verdict: 'pass' | 'warn' | 'fail';
}

interface CaseResult {
  label: string;
  category: string;
  type: 'single' | 'multi';
  turns: TurnResult[];
  verdict: 'pass' | 'warn' | 'fail';
}

function checkTurn(
  expect: TurnExpect | null,
  result: CapabilityResult
): { checks: TurnResult['checks']; verdict: TurnResult['verdict'] } {
  const checks: TurnResult['checks'] = [];
  if (!expect) {
    return { checks, verdict: 'pass' };
  }

  if (expect.action) {
    const pass = result.action === expect.action;
    checks.push({
      name: `action == ${expect.action}`,
      pass,
      detail: pass ? undefined : `got ${result.action}`,
    });
  }

  if (expect.capability && result.action !== 'silent') {
    const pass = result.capability === expect.capability;
    checks.push({
      name: `capability == ${expect.capability}`,
      pass,
      detail: pass ? undefined : `got ${result.capability}`,
    });
  }

  if (expect.mustIncludeSku && result.action === 'answer') {
    const required = Array.isArray(expect.mustIncludeSku)
      ? expect.mustIncludeSku
      : [expect.mustIncludeSku];
    const skus = result.products.map((p) => p.sku);
    for (const req of required) {
      const pass = skus.includes(req);
      checks.push({
        name: `product_skus includes ${req}`,
        pass,
        detail: pass ? undefined : `got [${skus.join(', ')}]`,
      });
    }
  }

  if (expect.mustNotIncludeSku && result.action === 'answer') {
    const excluded = Array.isArray(expect.mustNotIncludeSku)
      ? expect.mustNotIncludeSku
      : [expect.mustNotIncludeSku];
    const skus = result.products.map((p) => p.sku);
    for (const req of excluded) {
      const pass = !skus.includes(req);
      checks.push({
        name: `product_skus does NOT include ${req} (already-linked)`,
        pass,
        detail: pass ? undefined : `it did: [${skus.join(', ')}]`,
      });
    }
  }

  if (expect.textMustContainOneOf && result.action !== 'silent') {
    const text = result.text;
    const hit = expect.textMustContainOneOf.some((s) => text.includes(s));
    checks.push({
      name: `text contains one of [${expect.textMustContainOneOf.join('|')}]`,
      pass: hit,
      detail: hit ? undefined : `text: "${text.slice(0, 100)}..."`,
    });
  }

  if (expect.textMustNotContain && result.action !== 'silent') {
    const text = result.text;
    for (const forbidden of expect.textMustNotContain) {
      const contains = text.includes(forbidden);
      checks.push({
        name: `text does NOT contain "${forbidden}"`,
        pass: !contains,
        detail: contains ? `found in: "${text.slice(0, 100)}..."` : undefined,
      });
    }
  }

  if (expect.escalationReason && result.action === 'escalate') {
    const allowed = Array.isArray(expect.escalationReason)
      ? expect.escalationReason
      : [expect.escalationReason];
    const pass = allowed.includes(result.reason);
    checks.push({
      name: `escalation reason in [${allowed.join('|')}]`,
      pass,
      detail: pass ? undefined : `got ${result.reason}`,
    });
  }

  const anyFail = checks.some((c) => !c.pass);
  return {
    checks,
    verdict: anyFail ? 'fail' : 'pass',
  };
}

async function runCase(
  testCase: TestCase,
  runId: number
): Promise<CaseResult> {
  const chatId = `test-bot-${runId}-${testCase.label}`;
  const turnResults: TurnResult[] = [];

  for (let i = 0; i < testCase.turns.length; i++) {
    const turn = testCase.turns[i];
    try {
      const context = await loadConversation(chatId, 'demo');
      const result = await route(turn.message, context);
      await saveConversationTurn(context, turn.message, result);

      const { checks, verdict } = checkTurn(turn.expect ?? null, result);

      turnResults.push({
        message: turn.message,
        expect: turn.expect ?? null,
        result,
        checks,
        verdict,
      });
    } catch (err) {
      turnResults.push({
        message: turn.message,
        expect: turn.expect ?? null,
        result: { action: 'silent', reason: 'error' },
        checks: [
          {
            name: 'no error',
            pass: false,
            detail: err instanceof Error ? err.message : String(err),
          },
        ],
        verdict: 'fail',
      });
    }
  }

  const failed = turnResults.some((t) => t.verdict === 'fail');
  const warned = turnResults.some((t) => t.verdict === 'warn');
  const caseVerdict: 'pass' | 'warn' | 'fail' = failed
    ? 'fail'
    : warned
      ? 'warn'
      : 'pass';

  return {
    label: testCase.label,
    category: testCase.category,
    type: testCase.type,
    turns: turnResults,
    verdict: caseVerdict,
  };
}

function printCaseLine(c: CaseResult) {
  const mark = c.verdict === 'pass' ? '✓' : c.verdict === 'warn' ? '•' : '✗';
  console.log(`${mark} [${c.category}] ${c.label}`);
  for (const turn of c.turns) {
    const firstLine = turn.result.action === 'silent'
      ? `(silent: ${turn.result.reason})`
      : turn.result.text.split('\n')[0].slice(0, 80);
    console.log(`    "${turn.message}" → ${turn.result.action} · ${firstLine}`);
    for (const check of turn.checks) {
      if (!check.pass) {
        console.log(`      ✗ ${check.name}`);
        if (check.detail) console.log(`         ${check.detail}`);
      }
    }
  }
}

(async () => {
  const runId = Date.now();
  const started = Date.now();
  console.log(`=== Bot test run ${runId} ===`);
  console.log(`Running ${TESTS.length} cases...`);
  console.log();

  const results: CaseResult[] = [];

  for (const test of TESTS) {
    const result = await runCase(test, runId);
    results.push(result);
    printCaseLine(result);
  }

  const duration = ((Date.now() - started) / 1000).toFixed(1);
  const pass = results.filter((r) => r.verdict === 'pass').length;
  const warn = results.filter((r) => r.verdict === 'warn').length;
  const fail = results.filter((r) => r.verdict === 'fail').length;

  console.log();
  console.log('═'.repeat(75));
  console.log(
    `Results: ${pass} pass, ${warn} warn, ${fail} fail  (${duration}s total)`
  );

  // Category breakdown
  const byCategory: Record<string, { pass: number; warn: number; fail: number }> = {};
  for (const r of results) {
    if (!byCategory[r.category]) byCategory[r.category] = { pass: 0, warn: 0, fail: 0 };
    byCategory[r.category][r.verdict]++;
  }
  console.log('\nBy category:');
  for (const [cat, counts] of Object.entries(byCategory)) {
    console.log(
      `  ${cat.padEnd(20)} ${counts.pass} pass, ${counts.warn} warn, ${counts.fail} fail`
    );
  }

  // Write full JSON for analysis (relative to working dir — cross-platform)
  const outPath = `test-reports/bot-test-${runId}.json`;
  fs.mkdirSync('test-reports', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify({ runId, duration, results }, null, 2));
  console.log(`\nFull report → ${outPath}`);

  process.exit(fail > 0 ? 1 : 0);
})();
