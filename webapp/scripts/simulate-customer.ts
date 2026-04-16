/**
 * Customer simulation harness.
 *
 * Runs natural multi-turn Hebrew conversation flows against the same
 * `route()` capability the live WhatsApp poller and demo use. Captures
 * intent, handler, decision, products, and bot reply for each turn, then
 * prints a summary report with handler hit rate and red flags.
 *
 * Use this instead of the master regression for real-customer-style end-to-end
 * coverage — it's faster than waiting for a human helper and lets us iterate
 * the routing without burning Langfuse spans on the audit.
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

type Turn = { user: string; expect_handler?: string; note?: string };
type Flow = { id: string; title: string; turns: Turn[] };

const FLOWS: Flow[] = [
  {
    id: 'shopping_mini_bar',
    title: 'Mini bar shopper — full flow',
    turns: [
      { user: 'אני רוצה מיני בר', expect_handler: 'product_new' },
      { user: 'כמה זה עולה?', expect_handler: 'product_followup', note: 'price ask' },
      { user: 'תן לי קישור', expect_handler: 'product_followup', note: 'link request' },
      { user: 'יש משהו יותר זול?', expect_handler: 'product_followup', note: 'budget down' },
      { user: 'יש במלאי?', expect_handler: 'product_followup', note: 'stock check' },
    ],
  },
  {
    id: 'tami4_partial_replacement',
    title: 'Tami4 owner — already replaced lamp',
    turns: [
      { user: 'יש לי תמי 4 ויש בעיה', expect_handler: 'product_new' },
      { user: 'החלפתי כבר את המנורה לא מזמן', expect_handler: 'product_new', note: 'should infer filter_only' },
      { user: 'מה הכי זול?', expect_handler: 'product_followup', note: 'budget shift' },
      { user: 'שלח לי את זה', expect_handler: 'product_followup', note: 'affirm/link' },
      { user: 'כל כמה זמן צריך להחליף?', expect_handler: 'policy', note: 'lifecycle' },
    ],
  },
  {
    id: 'whole_house_scale',
    title: 'Whole house scale + budget',
    turns: [
      { user: 'יש לי אבנית בכל הבית', expect_handler: 'product_new' },
      { user: 'מה הכי זול?', expect_handler: 'product_followup', note: 'budget down' },
      { user: 'כמה עולה התקנה?', expect_handler: 'policy', note: 'tech pricing' },
      { user: 'מה האחריות?', expect_handler: 'policy', note: 'warranty' },
    ],
  },
  {
    id: 'policy_and_info',
    title: 'Policy + maintenance + symptom + conceptual',
    turns: [
      { user: 'כמה עולה משלוח לבאר שבע?', expect_handler: 'policy', note: 'shipping cost' },
      { user: 'יש משלוח חינם?', expect_handler: 'policy', note: 'shipping free' },
      { user: 'מתי צריך להחליף ממברנה באוסמוזה?', expect_handler: 'policy', note: 'lifecycle' },
      { user: 'מים עכורים, מה הסיבה?', expect_handler: 'policy', note: 'symptom' },
      { user: 'מה זה אוסמוזה?', expect_handler: 'policy', note: 'conceptual' },
    ],
  },
  {
    id: 'browse_guide_escalation',
    title: 'Browse + guide + escalation',
    turns: [
      { user: 'תראה לי מיני ברים שלכם', expect_handler: 'browse', note: 'browse' },
      { user: 'תראה לי פתרונות נגד אבנית', expect_handler: 'browse', note: 'browse anti-scale' },
      { user: 'יש לכם מדריך להחלפת פילטר תמי 4?', expect_handler: 'guide', note: 'guide' },
      { user: 'אני רוצה לדבר עם נציג', expect_handler: 'escalation', note: 'escalation' },
    ],
  },
  {
    id: 'orphan_followup',
    title: 'Edge case: link request without context',
    turns: [
      { user: 'שלח לי את זה', expect_handler: '*', note: 'orphan — should clarify, not fall to legacy' },
    ],
  },
  {
    id: 'rental_no_drill',
    title: 'Renter without drilling',
    turns: [
      { user: 'אני בדירה שכורה ולא יכול לקדוח, יש פתרון?', expect_handler: 'product_new' },
      { user: 'מה ההבדל בין שתי האפשרויות?', expect_handler: '*', note: 'compare — likely legacy' },
    ],
  },
];

type TurnResult = {
  flowId: string;
  turnIndex: number;
  user: string;
  expect: string | undefined;
  note: string | undefined;
  handler: string;
  intent: string;
  text: string;
  productCount: number;
  decision: any;
  matched_expect: boolean;
  red_flags: string[];
};

async function runFlow(flow: Flow): Promise<TurnResult[]> {
  const chatId = `sim-${flow.id}-${Date.now()}`;
  const results: TurnResult[] = [];
  for (let i = 0; i < flow.turns.length; i++) {
    const turn = flow.turns[i];
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(turn.user, ctx);
    await saveConversationTurn(ctx, turn.user, result);

    const meta = (result as any).metadata ?? {};
    const capability = (result as any).capability;
    // Handler resolution: prefer explicit metadata.handler, fall back to
    // capability name, then to LEGACY for genuine fall-through.
    let handler = meta.handler ?? 'LEGACY';
    if (handler === 'LEGACY' && capability === 'escalation_rules') handler = 'escalation';
    if (handler === 'LEGACY' && capability && capability !== 'productQA') handler = capability;
    const intent = meta.intent ?? 'unknown';
    const text = (result as any).text ?? '';
    const products = (result as any).products ?? [];

    const red_flags: string[] = [];
    if (handler === 'LEGACY' && turn.expect_handler && turn.expect_handler !== '*' && turn.expect_handler !== 'LEGACY') {
      red_flags.push(`expected ${turn.expect_handler} but hit LEGACY`);
    }
    if (text.length === 0) red_flags.push('empty text');
    if (text.length > 800) red_flags.push('text too long (>800 chars)');
    // URL hallucination check — any URL that's not on merital.co.il proper
    const urls = text.match(/https?:\/\/[^\s)]+/g) ?? [];
    for (const u of urls) {
      if (!u.startsWith('https://www.merital.co.il/')) red_flags.push(`bad URL: ${u}`);
      if (/<[^>]+>/.test(u)) red_flags.push(`placeholder URL: ${u}`);
    }
    // Inconsistent prices — only flag when the question wasn't itself about
    // a multi-option pricing topic (technician_pricing has 3 services,
    // shipping has 2-3 methods, those legitimately list multiple prices).
    const prices = (text.match(/₪\s?\d+/g) ?? []).length;
    const pricingTopic = /(התקנ|טכנאי|משלוח|עלות)/i.test(turn.user);
    if (prices >= 3 && !pricingTopic) red_flags.push(`many prices in one reply (${prices})`);

    const matched_expect = !turn.expect_handler || turn.expect_handler === '*' || handler === turn.expect_handler;

    results.push({
      flowId: flow.id,
      turnIndex: i,
      user: turn.user,
      expect: turn.expect_handler,
      note: turn.note,
      handler,
      intent,
      text,
      productCount: products.length,
      decision: meta.decision,
      matched_expect,
      red_flags,
    });
  }
  return results;
}

async function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  Customer simulation — running', FLOWS.length, 'flows');
  console.log('═══════════════════════════════════════════════════════════\n');

  const allResults: TurnResult[] = [];
  for (const flow of FLOWS) {
    console.log(`\n── ${flow.title} (${flow.id}) ──`);
    const results = await runFlow(flow);
    for (const r of results) {
      const flag = r.red_flags.length ? '🚩' : (r.matched_expect ? '✓' : '⚠');
      const expect = r.expect ? r.expect.padEnd(18) : 'any              ';
      console.log(`  ${flag} [${r.handler.padEnd(18)}] expect=${expect} | ${r.user.slice(0, 80)}`);
      if (r.note) console.log(`     · ${r.note}`);
      if (r.text) console.log(`     → ${r.text.slice(0, 200).replace(/\n/g, ' ')}`);
      for (const f of r.red_flags) console.log(`     🚩 ${f}`);
    }
    allResults.push(...results);
  }

  // Summary
  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('  SUMMARY');
  console.log('═══════════════════════════════════════════════════════════');

  const handlerCounts: Record<string, number> = {};
  for (const r of allResults) handlerCounts[r.handler] = (handlerCounts[r.handler] ?? 0) + 1;

  console.log(`\nHandler hit rate (${allResults.length} turns total):`);
  const sorted = Object.entries(handlerCounts).sort((a, b) => b[1] - a[1]);
  for (const [h, c] of sorted) {
    const pct = ((c / allResults.length) * 100).toFixed(0);
    console.log(`  ${h.padEnd(20)} ${String(c).padStart(2)} (${pct}%)`);
  }

  const cheapHits = allResults.filter((r) => r.handler !== 'LEGACY').length;
  const cheapPct = ((cheapHits / allResults.length) * 100).toFixed(0);
  console.log(`\nCheap path hit rate: ${cheapHits}/${allResults.length} (${cheapPct}%)`);

  const expectMisses = allResults.filter((r) => !r.matched_expect && r.expect && r.expect !== '*');
  console.log(`\nRouting expectation misses: ${expectMisses.length}`);
  for (const r of expectMisses) {
    console.log(`  ⚠ [${r.flowId} #${r.turnIndex}] expected ${r.expect}, got ${r.handler} — "${r.user.slice(0, 60)}"`);
  }

  const flagged = allResults.filter((r) => r.red_flags.length > 0);
  console.log(`\nRed flags raised: ${flagged.length}`);
  for (const r of flagged) {
    console.log(`  🚩 [${r.flowId} #${r.turnIndex}] "${r.user.slice(0, 60)}"`);
    for (const f of r.red_flags) console.log(`     - ${f}`);
  }

  console.log('\nDone.');
}

main().catch((err) => { console.error(err); process.exit(1); });
