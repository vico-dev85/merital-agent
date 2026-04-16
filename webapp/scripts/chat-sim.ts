/**
 * chat-sim.ts — Manual customer simulation
 *
 * Plays a 6-turn WhatsApp customer conversation through the live route()
 * pipeline and writes a detailed analysis report to docs/chat-sim-results.md.
 *
 * Run:  npx tsx scripts/chat-sim.ts
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'fs';
import path from 'path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

// ── Conversation script ────────────────────────────────────────────────────
// Scenario: customer has a hard-water/scale problem, explores options, hits
// a price objection, then buys. Exercises: product_new → followup (price) →
// followup (budget_down) → affirm → link → policy (warranty).

const TURNS: Array<{ role: 'customer'; text: string; note: string }> = [
  {
    role: 'customer',
    text: 'שלום, יש לי בעיית אבנית רצינית בכל הבית',
    note: 'Opening — should trigger product_new for whole_house_scale and commit to a product',
  },
  {
    role: 'customer',
    text: 'כמה זה עולה?',
    note: 'Price followup — should answer with price only, no URL',
  },
  {
    role: 'customer',
    text: 'יקר לי קצת, יש משהו יותר זול?',
    note: 'Budget pressure — should search_new with budget=cheap, return a cheaper alternative',
  },
  {
    role: 'customer',
    text: 'אוקיי, זה נשמע טוב',
    note: 'Soft affirm — should send_link with contextual text, no over-enthusiastic opener',
  },
  {
    role: 'customer',
    text: 'ומה האחריות על זה?',
    note: 'Policy mid-lane — should route to policy handler, not lose product context',
  },
  {
    role: 'customer',
    text: 'סבבה, תשלח לי שוב קישור',
    note: 'Recall link after policy detour — should remember the product and send its URL',
  },
];

// ── Analysis helpers ───────────────────────────────────────────────────────

type TurnAnalysis = {
  turn: number;
  customer: string;
  bot: string;
  handler: string;
  intent: string;
  products: string[];
  decision: Record<string, unknown> | null;
  latency_ms: number;
  observations: string[];
  verdict: 'PASS' | 'CONCERN' | 'FAIL';
};

function analyzeResponse(
  turnIdx: number,
  customerText: string,
  turnNote: string,
  result: Record<string, unknown>,
  latency: number,
): TurnAnalysis {
  const meta = (result.metadata ?? {}) as Record<string, unknown>;
  const handler = (meta.handler as string | undefined) ?? 'LEGACY';
  const intent = (meta.intent as string | undefined) ?? '?';
  const text = (result.text as string | undefined) ?? '';
  const products = ((result.products ?? []) as Array<{ sku: string }>).map((p) => p.sku);
  const decision = (meta.decision ?? null) as Record<string, unknown> | null;

  const observations: string[] = [];
  let verdict: 'PASS' | 'CONCERN' | 'FAIL' = 'PASS';

  // ── Generic checks ──────────────────────────────────────────────────────

  // Forbidden openers
  const forbiddenOpeners = ['בוודאי', 'כמובן', 'בהחלט', 'מעולה!', 'נהדר!', 'שאלה מעולה'];
  for (const opener of forbiddenOpeners) {
    if (text.startsWith(opener)) {
      observations.push(`❌ Forbidden opener: "${opener}"`);
      verdict = 'FAIL';
    }
  }

  // Hebrew check (simple: should have Hebrew chars)
  if (text && !/[\u0590-\u05FF]/.test(text)) {
    observations.push('❌ Response has no Hebrew — unexpected');
    verdict = 'FAIL';
  }

  // Length (rough: should not exceed ~4 sentences for a product turn)
  const sentences = text.split(/[.!?]\s+/).filter(Boolean).length;
  if (sentences > 5) {
    observations.push(`⚠️  Long response — ${sentences} sentences (aim ≤4)`);
    if (verdict === 'PASS') verdict = 'CONCERN';
  }

  // ── Turn-specific checks ────────────────────────────────────────────────

  if (turnIdx === 0) {
    // T1: whole_house_scale → should recommend a product
    if (!products.length) {
      observations.push('⚠️  T1: no product returned — asked clarification or missed');
      if (verdict === 'PASS') verdict = 'CONCERN';
    } else {
      observations.push(`✅ T1: committed to product ${products[0]}`);
    }
    if (handler !== 'product_new') {
      observations.push(`⚠️  T1: expected product_new, got ${handler}`);
      if (verdict === 'PASS') verdict = 'CONCERN';
    }
  }

  if (turnIdx === 1) {
    // T2: price question → should have ₪, no URL
    const hasPrice = /₪\d/.test(text);
    const hasUrl = /https?:\/\//.test(text);
    if (!hasPrice) {
      observations.push('❌ T2: no price (₪) in answer');
      verdict = 'FAIL';
    } else {
      observations.push('✅ T2: price present');
    }
    if (hasUrl) {
      observations.push('❌ T2: URL leaked into price-only answer');
      verdict = 'FAIL';
    } else {
      observations.push('✅ T2: no URL (clean price turn)');
    }
  }

  if (turnIdx === 2) {
    // T3: budget_down → should route to new product, different from T1
    if (!products.length) {
      observations.push('⚠️  T3: no cheaper product returned');
      if (verdict === 'PASS') verdict = 'CONCERN';
    } else {
      observations.push(`✅ T3: new product ${products[0]} offered`);
    }
    if (handler === 'product_new' || handler.includes('product_new')) {
      observations.push('✅ T3: routed through product_new for budget search');
    } else if (handler === 'product_followup_agent' || handler === 'product_followup_legacy') {
      // Acceptable if search_new was triggered
      observations.push(`ℹ️  T3: handler=${handler} — check if search_new was triggered`);
    }
  }

  if (turnIdx === 3) {
    // T4: affirm → should send URL, no over-enthusiastic opener
    const hasUrl = /https?:\/\//.test(text);
    if (!hasUrl) {
      observations.push('❌ T4: affirm → no URL in response');
      verdict = 'FAIL';
    } else {
      observations.push('✅ T4: URL present after affirm');
    }
    // Check handler
    if (handler === 'product_followup_agent' || handler === 'product_followup') {
      observations.push('✅ T4: followup agent handled affirm');
    }
  }

  if (turnIdx === 4) {
    // T5: policy question mid-lane → should use policy handler
    if (handler !== 'policy') {
      observations.push(`⚠️  T5: expected policy handler, got ${handler}`);
      if (verdict === 'PASS') verdict = 'CONCERN';
    } else {
      observations.push('✅ T5: policy handler correctly fired mid-lane');
    }
    const hasUrl = /https?:\/\//.test(text);
    if (hasUrl) {
      observations.push('⚠️  T5: URL appeared in policy answer — unexpected');
    }
  }

  if (turnIdx === 5) {
    // T6: recall link after policy — should remember product and send URL
    const hasUrl = /https?:\/\//.test(text);
    if (!hasUrl) {
      observations.push('❌ T6: recall link — no URL returned');
      verdict = 'FAIL';
    } else {
      observations.push('✅ T6: URL recalled correctly');
    }
    if (handler === 'product_followup_agent' || handler === 'product_followup') {
      observations.push('✅ T6: followup agent handled recall');
    }
  }

  // If no specific observations added yet
  if (observations.length === 0) {
    observations.push('ℹ️  No specific checks for this turn — manual review only');
  }

  return {
    turn: turnIdx + 1,
    customer: customerText,
    bot: text,
    handler,
    intent,
    products,
    decision,
    latency_ms: latency,
    observations,
    verdict,
  };
}

// ── Markdown report ────────────────────────────────────────────────────────

function buildReport(analyses: TurnAnalysis[], chatId: string): string {
  const now = new Date().toISOString();
  const passCount = analyses.filter((a) => a.verdict === 'PASS').length;
  const concernCount = analyses.filter((a) => a.verdict === 'CONCERN').length;
  const failCount = analyses.filter((a) => a.verdict === 'FAIL').length;

  const lines: string[] = [
    `# Chat Simulation Results`,
    ``,
    `**Scenario**: Scale problem → price check → budget down → affirm → policy detour → link recall`,
    `**Date**: ${now}`,
    `**Chat ID**: \`${chatId}\``,
    `**Overall**: ${passCount} PASS / ${concernCount} CONCERN / ${failCount} FAIL across ${analyses.length} turns`,
    ``,
    `---`,
    ``,
  ];

  for (const a of analyses) {
    const icon = a.verdict === 'PASS' ? '✅' : a.verdict === 'CONCERN' ? '⚠️' : '❌';
    lines.push(`## Turn ${a.turn} ${icon} — ${a.verdict}`);
    lines.push(``);
    lines.push(`**Customer**: "${a.customer}"`);
    lines.push(``);
    lines.push(`**Bot** (\`${a.handler}\`, intent=\`${a.intent}\`, ${a.latency_ms}ms):`);
    lines.push('```');
    lines.push(a.bot || '(empty)');
    lines.push('```');
    lines.push(``);
    if (a.products.length) {
      lines.push(`**Products**: ${a.products.join(', ')}`);
      lines.push(``);
    }
    if (a.decision) {
      const d = a.decision;
      lines.push(`**Decision**: use_case=\`${d.use_case}\` constraint=\`${d.install_constraint}\` budget=\`${d.budget_tier}\` confidence=\`${d.confidence}\``);
      lines.push(``);
    }
    lines.push(`**Observations**:`);
    for (const obs of a.observations) {
      lines.push(`- ${obs}`);
    }
    lines.push(``);
    lines.push(`---`);
    lines.push(``);
  }

  // Summary section
  lines.push(`## Summary & Overall Assessment`);
  lines.push(``);

  const allFails = analyses.flatMap((a) =>
    a.observations.filter((o) => o.startsWith('❌')).map((o) => `T${a.turn}: ${o}`)
  );
  const allConcerns = analyses.flatMap((a) =>
    a.observations.filter((o) => o.startsWith('⚠️')).map((o) => `T${a.turn}: ${o}`)
  );

  if (failCount === 0 && concernCount === 0) {
    lines.push('**All turns passed cleanly.** The migration is holding up in this scenario.');
  } else {
    if (allFails.length) {
      lines.push(`**Failures (${allFails.length}):**`);
      for (const f of allFails) lines.push(`- ${f}`);
      lines.push(``);
    }
    if (allConcerns.length) {
      lines.push(`**Concerns (${allConcerns.length}):**`);
      for (const c of allConcerns) lines.push(`- ${c}`);
      lines.push(``);
    }
  }

  lines.push(``);
  lines.push(`*Generated by scripts/chat-sim.ts*`);

  return lines.join('\n');
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  const chatId = `chat-sim-${Date.now()}`;
  console.log(`\n🤖 Chat Simulation — ${chatId}\n`);
  console.log('Scenario: Scale problem → price → budget down → affirm → policy → recall\n');
  console.log('═'.repeat(70));

  const analyses: TurnAnalysis[] = [];

  for (let i = 0; i < TURNS.length; i++) {
    const turn = TURNS[i];
    console.log(`\n[T${i + 1}] Customer: "${turn.text}"`);
    console.log(`      Note: ${turn.note}`);

    const ctx = await loadConversation(chatId, 'demo');
    const t0 = Date.now();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = (await route(turn.text, ctx)) as any;
    const latency = Date.now() - t0;
    await saveConversationTurn(ctx, turn.text, result);

    const analysis = analyzeResponse(i, turn.text, turn.note, result, latency);
    analyses.push(analysis);

    const meta = (result.metadata ?? {}) as Record<string, unknown>;
    const botText = (result.text as string | undefined) ?? '';
    console.log(`      Bot [${analysis.handler}/${analysis.intent}, ${latency}ms]:`);
    // Print each line indented
    for (const line of botText.split('\n')) {
      console.log(`      > ${line}`);
    }
    console.log(`      Verdict: ${analysis.verdict}`);
    for (const obs of analysis.observations) {
      console.log(`        ${obs}`);
    }
  }

  console.log('\n' + '═'.repeat(70));
  console.log(`\nResult: ${analyses.filter(a => a.verdict === 'PASS').length}P / ${analyses.filter(a => a.verdict === 'CONCERN').length}W / ${analyses.filter(a => a.verdict === 'FAIL').length}F\n`);

  // Write report
  const report = buildReport(analyses, chatId);
  const outPath = path.join(process.cwd(), '..', 'docs', 'chat-sim-results.md');
  fs.writeFileSync(outPath, report, 'utf-8');
  console.log(`Report written to docs/chat-sim-results.md`);
}

main().catch((err) => {
  console.error('[chat-sim] fatal:', err);
  process.exit(1);
});
