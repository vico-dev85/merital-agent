// End-to-end test for the capability router + conversation state persistence.
// Usage: npx tsx scripts/test-router.ts
//
// Runs a set of test messages through the router, loading + saving state to Supabase,
// so after the run you can inspect merital_conversations, merital_messages, and
// merital_escalations to verify persistence is working.

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import type { CapabilityResult } from '../lib/capabilities/types';

interface TestCase {
  label: string;
  message: string;
  expectedCapability?: string;
  expectedAction?: CapabilityResult['action'];
}

const TEST_CASES: TestCase[] = [
  {
    label: 'greeting',
    message: 'שלום',
    expectedCapability: 'smalltalk',
    expectedAction: 'answer',
  },
  {
    label: 'thanks',
    message: 'תודה רבה',
    expectedCapability: 'smalltalk',
    expectedAction: 'answer',
  },
  {
    label: 'order_status_rule',
    message: 'איפה ההזמנה שלי?',
    expectedCapability: 'escalation_rules',
    expectedAction: 'escalate',
  },
  {
    label: 'return_rule',
    message: 'אני רוצה החזר כספי על הזמנה',
    expectedCapability: 'escalation_rules',
    expectedAction: 'escalate',
  },
  {
    label: 'human_request_rule',
    message: 'אפשר לדבר עם בן אדם בבקשה?',
    expectedCapability: 'escalation_rules',
    expectedAction: 'escalate',
  },
  {
    label: 'product_specific',
    message: 'יש לכם פילטר לתמי 4 פמילי?',
    expectedCapability: 'productQA',
    expectedAction: 'answer',
  },
  {
    label: 'product_vague',
    message: 'אני צריך פילטר',
    expectedCapability: 'productQA',
    expectedAction: 'clarify',
  },
  {
    label: 'product_broad',
    message: 'יש לכם אוסמוזה הפוכה?',
    expectedCapability: 'productQA',
    expectedAction: 'answer',
  },
];

function renderResult(r: CapabilityResult): string {
  if (r.action === 'silent') {
    return `SILENT (${r.reason})`;
  }
  const lines = [
    `ACTION:     ${r.action}`,
    `CAPABILITY: ${r.capability}`,
    `TEXT:       ${r.text}`,
  ];
  if (r.action === 'answer') {
    lines.push(`PRODUCTS:   ${r.products.map((p) => p.sku).join(', ') || '(none)'}`);
  }
  if (r.action === 'escalate') {
    lines.push(`REASON:     ${r.reason}`);
  }
  return lines.join('\n');
}

function checkExpectation(tc: TestCase, r: CapabilityResult): { pass: boolean; why?: string } {
  if (tc.expectedAction && r.action !== tc.expectedAction) {
    return { pass: false, why: `expected action=${tc.expectedAction}, got ${r.action}` };
  }
  if (tc.expectedCapability && r.action !== 'silent' && r.capability !== tc.expectedCapability) {
    return { pass: false, why: `expected capability=${tc.expectedCapability}, got ${r.capability}` };
  }
  return { pass: true };
}

(async () => {
  const runId = Date.now();
  let passed = 0;
  let failed = 0;
  const started = Date.now();

  for (const tc of TEST_CASES) {
    // Fresh chat_id per test so there's no cross-test history bleed
    const chat_id = `test-router-${runId}-${tc.label}`;

    console.log('═'.repeat(75));
    console.log(`[${tc.label}] "${tc.message}"`);
    console.log('─'.repeat(75));

    try {
      const context = await loadConversation(chat_id, 'demo');
      const result = await route(tc.message, context);
      await saveConversationTurn(context, tc.message, result);

      console.log(renderResult(result));
      const check = checkExpectation(tc, result);
      if (check.pass) {
        console.log('✓ PASS');
        passed++;
      } else {
        console.log(`✗ FAIL — ${check.why}`);
        failed++;
      }
    } catch (err) {
      console.error('ERROR:', err instanceof Error ? err.message : err);
      failed++;
    }
    console.log();
  }

  console.log('═'.repeat(75));
  console.log(
    `Done. ${passed} passed, ${failed} failed, total: ${((Date.now() - started) / 1000).toFixed(1)}s`
  );
  console.log(`Test run ID: ${runId}`);
  console.log(`Inspect rows in merital_conversations WHERE chat_id LIKE 'test-router-${runId}-%'`);
  process.exit(failed > 0 ? 1 : 0);
})();
