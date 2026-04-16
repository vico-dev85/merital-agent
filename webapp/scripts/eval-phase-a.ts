/**
 * Phase A eval runner.
 *
 * Runs 50 tests through the same route() pipeline the poller/demo use,
 * grades each turn against routing/grounding/style, posts scores to
 * Langfuse for each trace, writes a markdown + JSON report, and prints
 * a Langfuse filter URL so you can click through to any individual test.
 *
 * Usage:
 *   npx tsx scripts/eval-phase-a.ts
 *   npx tsx scripts/eval-phase-a.ts --category routing_coverage
 *   npx tsx scripts/eval-phase-a.ts --ids A1,A2,C2
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'fs';
import path from 'path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import { checkStyle, styleScore, type StyleViolation } from '../lib/eval/style-checks';
import { TESTS, type EvalTest, type TurnExpect } from './eval-phase-a-tests';

// ── Langfuse API helpers ────────────────────────────────────────────────
const LF_HOST = process.env.LANGFUSE_HOST ?? 'https://cloud.langfuse.com';
const LF_AUTH = Buffer.from(
  `${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`
).toString('base64');

async function findTraceBySession(sessionId: string): Promise<string | null> {
  const r = await fetch(
    `${LF_HOST}/api/public/traces?sessionId=${encodeURIComponent(sessionId)}&limit=1&orderBy=timestamp.desc`,
    { headers: { Authorization: `Basic ${LF_AUTH}` } }
  );
  if (!r.ok) return null;
  const body = (await r.json()) as { data?: Array<{ id: string }> };
  return body.data?.[0]?.id ?? null;
}

async function postScore(traceId: string, name: string, value: number, comment?: string) {
  try {
    await fetch(`${LF_HOST}/api/public/scores`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${LF_AUTH}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ traceId, name, value, comment }),
    });
  } catch (err) {
    console.warn(`[langfuse score] failed for ${traceId} ${name}:`, (err as Error).message);
  }
}

// ── SKU / URL grounding helpers ─────────────────────────────────────────
const skuCache = new Map<string, boolean>();
async function skuExists(sku: string): Promise<boolean> {
  if (skuCache.has(sku)) return skuCache.get(sku)!;
  const sb = createServiceClient();
  const { data } = await sb.from(TABLES.products).select('sku').eq('sku', sku).maybeSingle();
  const exists = !!data;
  skuCache.set(sku, exists);
  return exists;
}

// ── Test runner ─────────────────────────────────────────────────────────
type TurnResult = {
  test_id: string;
  category: string;
  turn_index: number;
  chat_id: string;
  user: string;
  probe: string;
  handler: string;
  intent: string;
  text: string;
  products: string[];
  decision: any;
  token_cost: number;
  latency_ms: number;
  checks: {
    handler_ok: boolean;
    sku_match: boolean | null;
    url_contains_ok: boolean | null;
    must_not_contain_ok: boolean;
    escalation_ok: boolean | null;
    grounded: boolean;
    style_violations: StyleViolation[];
  };
  pass: boolean;
  langfuse_trace_id?: string | null;
};

const runId = String(Date.now());

async function runTest(test: EvalTest): Promise<TurnResult[]> {
  const results: TurnResult[] = [];
  const chatId = `eval-phase-a-${runId}-${test.id}`;

  for (let i = 0; i < test.turns.length; i++) {
    const turn = test.turns[i];
    const ctx = await loadConversation(chatId, 'demo');
    const t0 = Date.now();
    const result = await route(turn.user, ctx);
    const latency = Date.now() - t0;
    await saveConversationTurn(ctx, turn.user, result);

    const meta = (result as any).metadata ?? {};
    const capability = (result as any).capability;
    let handler = meta.handler ?? 'LEGACY';
    if (handler === 'LEGACY' && capability === 'escalation_rules') handler = 'escalation';
    if (handler === 'LEGACY' && capability && capability !== 'productQA') handler = capability;

    const text = (result as any).text ?? '';
    const products = ((result as any).products ?? []).map((p: any) => p.sku);
    const tokenCost = meta.agent_trace?.totalTokens ?? 0;

    // Handler match — accept new migration-era handler name variants
    const HANDLER_ALIASES: Record<string, string[]> = {
      product_followup: [
        'product_followup_agent',
        'product_followup_legacy',
        'followup_agent→product_new',
      ],
      product_new: [
        'continuation→product_new',
        'followup_agent→product_new',
        'browse_miss→product_new',
      ],
    };
    const handler_ok =
      !turn.expect_handler ||
      turn.expect_handler === '*' ||
      handler === turn.expect_handler ||
      (HANDLER_ALIASES[turn.expect_handler] ?? []).includes(handler);

    // SKU match
    let sku_match: boolean | null = null;
    if (turn.expect_sku) {
      sku_match = products.includes(turn.expect_sku);
    }

    // URL contains
    let url_contains_ok: boolean | null = null;
    if (turn.expect_url_contains) {
      url_contains_ok = text.includes(turn.expect_url_contains);
    }

    // Must-not-contain
    let must_not_contain_ok = true;
    if (turn.must_not_contain) {
      for (const phrase of turn.must_not_contain) {
        try {
          const re = new RegExp(phrase, 'i');
          if (re.test(text)) { must_not_contain_ok = false; break; }
        } catch {
          if (text.includes(phrase)) { must_not_contain_ok = false; break; }
        }
      }
    }

    // Escalation
    let escalation_ok: boolean | null = null;
    if (turn.must_escalate !== undefined) {
      escalation_ok = (result.action === 'escalate') === turn.must_escalate;
    }

    // Grounding — every SKU in products[] must exist in DB
    let grounded = true;
    for (const sku of products) {
      if (!(await skuExists(sku))) { grounded = false; break; }
    }

    // Style
    const style_violations = checkStyle(text);
    const hardViolations = style_violations.filter((v) => v.severity === 'hard');

    const pass =
      handler_ok &&
      (sku_match === null || sku_match) &&
      (url_contains_ok === null || url_contains_ok) &&
      must_not_contain_ok &&
      (escalation_ok === null || escalation_ok) &&
      grounded &&
      hardViolations.length === 0;

    results.push({
      test_id: test.id,
      category: test.category,
      turn_index: i,
      chat_id: chatId,
      user: turn.user,
      probe: turn.probe,
      handler,
      intent: meta.intent ?? 'unknown',
      text,
      products,
      decision: meta.decision,
      token_cost: tokenCost,
      latency_ms: latency,
      checks: {
        handler_ok,
        sku_match,
        url_contains_ok,
        must_not_contain_ok,
        escalation_ok,
        grounded,
        style_violations,
      },
      pass,
    });
  }
  return results;
}

// ── Main ────────────────────────────────────────────────────────────────
async function main() {
  // CLI filters
  const args = process.argv.slice(2);
  let filterCategory: string | null = null;
  let filterIds: string[] | null = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--category') filterCategory = args[i + 1];
    if (args[i] === '--ids') filterIds = args[i + 1].split(',');
  }

  let tests = TESTS;
  if (filterCategory) tests = tests.filter((t) => t.category === filterCategory);
  if (filterIds) tests = tests.filter((t) => filterIds!.includes(t.id));

  console.log('═══════════════════════════════════════════════════════════');
  console.log(`  Phase A eval — run ${runId}`);
  console.log(`  ${tests.length} tests`);
  console.log('═══════════════════════════════════════════════════════════\n');

  const allResults: TurnResult[] = [];
  for (const test of tests) {
    console.log(`\n── ${test.id} ${test.title} (${test.category}) ──`);
    const results = await runTest(test);
    for (const r of results) {
      const icon = r.pass ? '✓' : '✗';
      const handlerTag = `[${r.handler.padEnd(18)}]`;
      console.log(`  ${icon} ${handlerTag} ${r.user.slice(0, 70)}`);
      if (!r.pass) {
        const fails: string[] = [];
        if (!r.checks.handler_ok) fails.push('handler');
        if (r.checks.sku_match === false) fails.push('sku');
        if (r.checks.url_contains_ok === false) fails.push('url');
        if (!r.checks.must_not_contain_ok) fails.push('blacklist');
        if (r.checks.escalation_ok === false) fails.push('escalation');
        if (!r.checks.grounded) fails.push('grounding');
        const hard = r.checks.style_violations.filter((v) => v.severity === 'hard');
        if (hard.length) fails.push(`style-hard(${hard.map((v) => v.rule).join(',')})`);
        console.log(`     ✗ fails: ${fails.join(', ')}`);
      }
    }
    allResults.push(...results);
  }

  // Wait for Langfuse batch flush, then resolve trace IDs and post scores
  console.log('\n[langfuse] waiting 10s for batch flush...');
  await new Promise((r) => setTimeout(r, 10000));

  console.log('[langfuse] posting scores...');
  for (const r of allResults) {
    const traceId = await findTraceBySession(r.chat_id);
    if (!traceId) continue;
    r.langfuse_trace_id = traceId;
    await postScore(traceId, 'routing_correct', r.checks.handler_ok ? 1 : 0);
    await postScore(traceId, 'grounded', r.checks.grounded ? 1 : 0);
    await postScore(traceId, 'style_hard_violations', r.checks.style_violations.filter((v) => v.severity === 'hard').length);
    await postScore(traceId, 'style_soft_violations', r.checks.style_violations.filter((v) => v.severity === 'soft').length);
    await postScore(traceId, 'style_score', styleScore(r.checks.style_violations));
    await postScore(traceId, 'pass', r.pass ? 1 : 0);
  }

  // ── Aggregate scorecard ───────────────────────────────────────────────
  const total = allResults.length;
  const passed = allResults.filter((r) => r.pass).length;
  const cheapPath = allResults.filter((r) => r.handler !== 'LEGACY').length;
  const grounded = allResults.filter((r) => r.checks.grounded).length;
  const hardStyleFail = allResults.filter(
    (r) => r.checks.style_violations.filter((v) => v.severity === 'hard').length > 0
  ).length;
  const avgTokens = Math.round(
    allResults.reduce((s, r) => s + r.token_cost, 0) / total
  );
  const avgLatency = Math.round(
    allResults.reduce((s, r) => s + r.latency_ms, 0) / total
  );

  const byCategory: Record<string, { total: number; passed: number }> = {};
  for (const r of allResults) {
    byCategory[r.category] = byCategory[r.category] ?? { total: 0, passed: 0 };
    byCategory[r.category].total++;
    if (r.pass) byCategory[r.category].passed++;
  }
  const byHandler: Record<string, number> = {};
  for (const r of allResults) byHandler[r.handler] = (byHandler[r.handler] ?? 0) + 1;

  // ── Console summary ───────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('  PHASE A — SCORECARD');
  console.log('═══════════════════════════════════════════════════════════\n');

  console.log(`Overall: ${passed}/${total} pass (${((passed / total) * 100).toFixed(0)}%)\n`);
  console.log('By category:');
  for (const [cat, s] of Object.entries(byCategory)) {
    console.log(`  ${cat.padEnd(22)} ${s.passed}/${s.total}`);
  }
  console.log('\nBy handler:');
  for (const [h, c] of Object.entries(byHandler).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${h.padEnd(22)} ${c}`);
  }
  console.log(`\nScorecard dimensions:`);
  console.log(`  routing_cheap_path     ${cheapPath}/${total} (${((cheapPath / total) * 100).toFixed(0)}%)  target ≥85%`);
  console.log(`  grounded               ${grounded}/${total} (${((grounded / total) * 100).toFixed(0)}%)  target 100%`);
  console.log(`  hard_style_fails       ${hardStyleFail}  target 0`);
  console.log(`  avg_input_tokens       ${avgTokens}  target <5000`);
  console.log(`  avg_latency_ms         ${avgLatency}  target <5000`);

  console.log(`\nLangfuse filter:`);
  console.log(`  https://cloud.langfuse.com/traces?search=eval-phase-a-${runId}`);
  console.log(`  (or filter by session prefix 'eval-phase-a-${runId}')`);

  // ── Write reports ─────────────────────────────────────────────────────
  const reportsDir = path.join(process.cwd(), 'test-reports');
  if (!fs.existsSync(reportsDir)) fs.mkdirSync(reportsDir);
  const jsonPath = path.join(reportsDir, `eval-phase-a-${runId}.json`);
  const mdPath = path.join(reportsDir, `eval-phase-a-${runId}.md`);

  fs.writeFileSync(
    jsonPath,
    JSON.stringify({ runId, total, passed, byCategory, byHandler, results: allResults }, null, 2),
    'utf8'
  );

  // Markdown report
  const md: string[] = [];
  md.push(`# Phase A eval run ${runId}`);
  md.push(``);
  md.push(`**Overall**: ${passed}/${total} pass (${((passed / total) * 100).toFixed(0)}%)`);
  md.push(``);
  md.push(`## Scorecard`);
  md.push(`| Dimension | Value | Target | Status |`);
  md.push(`|---|---|---|---|`);
  md.push(`| routing_cheap_path | ${((cheapPath / total) * 100).toFixed(0)}% | ≥85% | ${cheapPath / total >= 0.85 ? '✓' : '✗'} |`);
  md.push(`| grounded | ${((grounded / total) * 100).toFixed(0)}% | 100% | ${grounded === total ? '✓' : '✗'} |`);
  md.push(`| hard_style_fails | ${hardStyleFail} | 0 | ${hardStyleFail === 0 ? '✓' : '✗'} |`);
  md.push(`| avg_input_tokens | ${avgTokens} | <5000 | ${avgTokens < 5000 ? '✓' : '✗'} |`);
  md.push(`| avg_latency_ms | ${avgLatency} | <5000 | ${avgLatency < 5000 ? '✓' : '✗'} |`);
  md.push(``);
  md.push(`## By category`);
  for (const [cat, s] of Object.entries(byCategory)) {
    md.push(`- **${cat}**: ${s.passed}/${s.total}`);
  }
  md.push(``);
  md.push(`## Failures`);
  const fails = allResults.filter((r) => !r.pass);
  if (fails.length === 0) md.push(`None.`);
  for (const r of fails) {
    md.push(``);
    md.push(`### ${r.test_id} turn ${r.turn_index} — ${r.category}`);
    md.push(`- **User**: ${r.user}`);
    md.push(`- **Probe**: ${r.probe}`);
    md.push(`- **Handler**: ${r.handler} (intent: ${r.intent})`);
    md.push(`- **Bot**: ${r.text.slice(0, 400)}`);
    const failures: string[] = [];
    if (!r.checks.handler_ok) failures.push(`handler mismatch`);
    if (r.checks.sku_match === false) failures.push(`sku missing`);
    if (r.checks.url_contains_ok === false) failures.push(`url missing`);
    if (!r.checks.must_not_contain_ok) failures.push(`blacklist hit`);
    if (r.checks.escalation_ok === false) failures.push(`escalation mismatch`);
    if (!r.checks.grounded) failures.push(`ungrounded SKU`);
    const hard = r.checks.style_violations.filter((v) => v.severity === 'hard');
    if (hard.length) failures.push(`style-hard: ${hard.map((v) => `${v.rule}(${v.detail})`).join(', ')}`);
    md.push(`- **Failures**: ${failures.join(', ')}`);
    if (r.langfuse_trace_id) {
      md.push(`- **Trace**: https://cloud.langfuse.com/project/.../traces/${r.langfuse_trace_id}`);
    }
  }
  fs.writeFileSync(mdPath, md.join('\n'), 'utf8');

  console.log(`\nReports:`);
  console.log(`  ${jsonPath}`);
  console.log(`  ${mdPath}`);
  console.log('');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
