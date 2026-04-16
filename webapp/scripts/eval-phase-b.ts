/**
 * Phase B eval — 6 customer scenarios targeting features built this session:
 *   Phase 1: family context in followup agent
 *   Phase 3: richer DB descriptions → better retrieval
 *   Phase 4: get_category_guide tool in policy handler
 *   New browse entries: ro_info, anti_scale_info, filter_finder, accessories, pure_water_overview
 *
 * Each scenario is rated 1–10 based on:
 *   - Correct handler / routing
 *   - Answer quality (accuracy, completeness, conciseness)
 *   - No hallucinations, no markdown, links when expected
 *
 * Usage:
 *   npx tsx scripts/eval-phase-b.ts
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

type TurnSpec = {
  user: string;
  probe: string;
  expect_route?: string;   // handler or 'browse' / 'policy' / '*'
  must_contain?: string[];
  must_not_contain?: string[];
};

type ScenarioSpec = {
  id: string;
  title: string;
  what_it_tests: string;
  turns: TurnSpec[];
  rating_criteria: string;
};

const SCENARIOS: ScenarioSpec[] = [
  // ── S1: New browse entry — ro_info ────────────────────────────────────────
  {
    id: 'S1',
    title: 'מה זה אוסמוזה הפוכה?',
    what_it_tests: 'new ro_info browse entry — educational RO query must get /page/אוסמוזה_הפוכה, not raw catalog',
    turns: [
      {
        user: 'מה זה אוסמוזה הפוכה?',
        probe: 'ro_info_browse',
        expect_route: 'browse',
        must_contain: ['/page/'],
        must_not_contain: ['לא מצאתי'],
      },
    ],
    rating_criteria: '10 = got /page/ link + short follow-up; 7 = got /c/ link instead; 5 = LLM answered without link; 0 = crash',
  },

  // ── S2: New browse entry — anti_scale_info ────────────────────────────────
  {
    id: 'S2',
    title: 'מה פתרונות האבנית שלכם?',
    what_it_tests: 'anti_scale_info browse entry — overview query must get /page/מניעת_אבנית',
    turns: [
      {
        user: 'מה פתרונות האבנית שלכם?',
        probe: 'anti_scale_info_browse',
        expect_route: 'browse',
        must_contain: ['/page/'],
      },
    ],
    rating_criteria: '10 = /page/מניעת_אבנית + follow-up question; 7 = /c/מניעת link; 5 = LLM answer; 0 = crash',
  },

  // ── S3: New browse entry — filter_finder ─────────────────────────────────
  {
    id: 'S3',
    title: 'לא יודע איזה פילטר להחליף',
    what_it_tests: 'filter_finder browse entry — uncertainty about replacement filter',
    turns: [
      {
        user: 'יש לי מערכת סינון ישנה אבל לא יודע איזה פילטר להחליף',
        probe: 'filter_finder_browse',
        must_contain: ['פילטר'],
      },
    ],
    rating_criteria: '10 = filter_finder URL + helpful follow-up; 7 = guide response; 5 = clarification; 3 = off-topic product; 0 = crash',
  },

  // ── S4: Phase 4 — get_category_guide (policy handler) ────────────────────
  {
    id: 'S4',
    title: 'מה ההבדל בין מיני בר לסינון תת-כיורי?',
    what_it_tests: 'policy handler must call get_category_guide for comparison question',
    turns: [
      {
        user: 'מה ההבדל בין מיני בר לסינון תת-כיורי? מה עדיף לבית?',
        probe: 'category_guide_comparison',
        expect_route: 'policy',
        must_not_contain: ['**', '• ', '1. '],  // no markdown
      },
    ],
    rating_criteria: '10 = clear comparison, mentions both options, no markdown, mentions URL or relevant category; 7 = answer but too generic; 5 = escalated without trying; 0 = crash',
  },

  // ── S5: Phase 1 — family context in followup ──────────────────────────────
  {
    id: 'S5',
    title: 'ספר לי יותר על האוסמוזה שהמלצת',
    what_it_tests: 'Phase 1 — family context injected when customer asks deep question about recommended product',
    turns: [
      {
        user: 'אני מחפש מערכת אוסמוזה הפוכה לבית',
        probe: 'ro_open',
        expect_route: 'product_new',
        must_contain: ['merital.co.il'],
      },
      {
        user: 'ספר לי יותר, מה מיוחד בה ולמה היא יקרה יותר מהאחרות?',
        probe: 'family_context_deep_question',
        must_not_contain: ['**', 'לא יודע', 'מה אתה מחפש'],
      },
    ],
    rating_criteria: '10 = substantive answer with distinguishing features, maybe sibling comparison; 7 = generic answer; 5 = repeats product info only; 3 = escalates; 0 = crash',
  },

  // ── S6: Phase 4 — category guide + escalation awareness ───────────────────
  {
    id: 'S6',
    title: 'דירה שכורה — איזה פתרון הכי פשוט?',
    what_it_tests: 'policy handler — rental apartment / ease-of-use question, may use category guide or facts',
    turns: [
      {
        user: 'גר בדירה שכורה ואני לא רוצה לקדוח חורים. מה הפתרון הכי פשוט לשיפור המים?',
        probe: 'rental_apartment_no_drill',
        must_not_contain: ['**', '• ', '1. ', '2. ', '3. '],  // no markdown lists
        must_contain: ['merital.co.il'],   // should surface at least one URL/product
      },
    ],
    rating_criteria: '10 = recommends countertop/no-drill solution, surfaces URL, no markdown; 7 = correct solution but no link; 5 = too generic; 3 = wrong product category; 0 = crash',
  },
];

// ── Runner ─────────────────────────────────────────────────────────────────────
const runId = String(Date.now());

async function runScenario(sc: ScenarioSpec): Promise<void> {
  const chatId = `phb-${runId}-${sc.id}`;
  console.log(`\n${'─'.repeat(66)}`);
  console.log(`${sc.id}: ${sc.title}`);
  console.log(`Tests: ${sc.what_it_tests}`);
  console.log('─'.repeat(66));

  let allPass = true;

  for (let i = 0; i < sc.turns.length; i++) {
    const turn = sc.turns[i];
    const ctx  = await loadConversation(chatId, 'demo');
    const res  = await route(turn.user, ctx);
    await saveConversationTurn(ctx, turn.user, res);

    const meta    = (res as any).metadata ?? {};
    const handler = meta.handler ?? (res as any).capability ?? 'UNKNOWN';
    const text    = (res as any).text ?? '';
    const products: string[] = ((res as any).products ?? []).map((p: any) => p.sku);

    // Checks
    const fails: string[] = [];

    if (turn.must_contain) {
      for (const phrase of turn.must_contain) {
        if (!text.includes(phrase)) fails.push(`missing: "${phrase}"`);
      }
    }
    if (turn.must_not_contain) {
      for (const phrase of turn.must_not_contain) {
        if (text.includes(phrase)) fails.push(`forbidden: "${phrase}"`);
      }
    }

    const pass = fails.length === 0;
    if (!pass) allPass = false;

    const icon = pass ? '✓' : '✗';
    console.log(`\n  T${i} ${icon} [${handler}]`);
    console.log(`  User: "${turn.user}"`);
    console.log(`  Probe: ${turn.probe}`);
    if (products.length) console.log(`  SKUs: ${products.join(', ')}`);
    console.log(`  Bot reply:\n`);
    // Print full reply indented
    for (const line of text.split('\n')) {
      console.log(`    ${line}`);
    }
    if (!pass) {
      console.log(`\n  CHECKS FAILED: ${fails.join(' | ')}`);
    }
  }

  console.log(`\n  Rating criteria: ${sc.rating_criteria}`);
  console.log(`  Auto-checks: ${allPass ? 'PASS' : 'FAIL'}`);
}

async function main() {
  console.log('══════════════════════════════════════════════════════════════════');
  console.log(`  Phase B — 6 qualitative customer scenarios`);
  console.log(`  run: ${runId}`);
  console.log('══════════════════════════════════════════════════════════════════');

  for (const sc of SCENARIOS) {
    await runScenario(sc);
  }

  console.log(`\n${'═'.repeat(66)}`);
  console.log(`  Done — review each reply above and apply rating criteria`);
  console.log('═'.repeat(66));
}

main().catch(err => { console.error(err); process.exit(1); });
