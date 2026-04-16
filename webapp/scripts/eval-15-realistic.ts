/**
 * 15 realistic customer scenarios — pattern-finding run.
 *
 * Covers:
 *   - Two bugs fixed this session (brand comparison order, "יש לי פרימו")
 *   - Continuation handler (in-lane follow-ups after context)
 *   - Multi-turn lane survival (policy mid-lane, back to product)
 *   - WhatsApp-style short messages, typos, urgency
 *   - Blinking indicator fix
 *   - Scale vs. taste context disambiguation
 *
 * Usage:
 *   npx tsx scripts/eval-15-realistic.ts
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'fs';
import path from 'path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import { checkStyle, type StyleViolation } from '../lib/eval/style-checks';

// ── Test types (minimal, same shape as eval-phase-a) ────────────────────
type TurnSpec = {
  user: string;
  expect_handler?: string;   // '*' = any
  expect_sku?: string;
  must_not_contain?: string[];
  probe: string;
};
type TestCase = { id: string; title: string; turns: TurnSpec[] };

// ── 15 tests ─────────────────────────────────────────────────────────────
const TESTS: TestCase[] = [
  // ── R1: Comparison question mentioning two brand names ──────────────────
  // FIXED BUG: brand-name rule used to fire before comparison rule.
  // "MicroFilter" and "ROP DOMO" would route to product_new instead of policy.
  {
    id: 'R1',
    title: 'Brand comparison → policy (comparison rule order fix)',
    turns: [
      {
        user: 'מה ההבדל בין MicroFilter לROP DOMO מבחינת מחיר וערך?',
        expect_handler: 'policy',
        probe: 'brand_comparison_must_be_policy',
      },
    ],
  },

  // ── R2: "יש לי פרימו" as model answer ──────────────────────────────────
  // FIXED BUG: old pattern only caught bare "פרימו", not "יש לי פרימו".
  {
    id: 'R2',
    title: '"יש לי פרימו" model answer after Tami4 open',
    turns: [
      { user: 'יש לי תמי 4 ורוצה פילטרים', expect_handler: 'product_new', probe: 'tami4_open' },
      { user: 'יש לי פרימו', expect_handler: 'product_new', probe: 'model_yesh_li_primo_must_route_product_new' },
    ],
  },

  // ── R3: Blinking red indicator = filter, not UV lamp ────────────────────
  // FIXED BUG: "נורה" in Hebrew = both indicator light AND UV lamp. Hard-override
  // ensures blinking/red indicator → filter_only, not uv_lamp purchase.
  {
    id: 'R3',
    title: 'Blinking red light → filter replacement (not UV lamp)',
    turns: [
      {
        user: 'הנורה האדומה של התמי 4 שלי מהבהבת כל הזמן, מה זה אומר?',
        expect_handler: 'product_new',
        must_not_contain: ['מנורת UV', 'UV חדשה', 'lamp'],
        probe: 'blinking_indicator_filter_not_lamp',
      },
    ],
  },

  // ── R4: "זה בכל הברזים" + taste context → water filtration, not scale ──
  // FIXED: slot extractor now treats "all taps" + taste/smell = drinking_water_filtration.
  {
    id: 'R4',
    title: 'Chlorine taste + "all taps" → filtration not scale',
    turns: [
      { user: 'יש לי טעם כלור חזק מהברזים', expect_handler: 'product_new', probe: 'chlorine_taste_open' },
      {
        user: 'זה בכל הברזים בבית',
        expect_handler: '*',  // continuation answers directly (correct) OR followup — either is fine
        must_not_contain: ['אבניתון', 'ספיר אלפא', 'avnitondual'],
        probe: 'all_taps_must_not_be_scale',
      },
    ],
  },

  // ── R5: Continuation — "זה כולל התקנה?" in product lane ────────────────
  // Tests continuation handler: short ambiguous in-lane question should
  // stay in context and NOT restart a fresh product search.
  {
    id: 'R5',
    title: 'Mini bar → "זה כולל התקנה?" (continuation keeps lane)',
    turns: [
      { user: 'אני רוצה מיני בר', expect_handler: 'product_new', probe: 'mini_bar_open' },
      {
        user: 'זה כולל התקנה?',
        expect_handler: '*',
        must_not_contain: ['מה אתה מחפש', 'מה תחפש', 'מה אתה צריך', 'איזה מערכת'],
        probe: 'install_question_must_not_restart',
      },
    ],
  },

  // ── R6: Continuation — renter fit question after product recommended ────
  // "זה מתאים לדירה שכורה?" after a product was recommended.
  // Continuation handler should answer directly (Morion IS renter-friendly).
  {
    id: 'R6',
    title: 'Morion recommended → "זה מתאים לדירה שכורה?"',
    turns: [
      { user: 'יש לכם Aquaphor Morion?', expect_handler: 'product_new', expect_sku: '22VN9ARUUX', probe: 'morion_open' },
      {
        user: 'זה מתאים לדירה שכורה?',
        expect_handler: 'product_followup',
        must_not_contain: ['מה אתה מחפש', 'מה תחפש'],
        probe: 'renter_fit_in_lane',
      },
    ],
  },

  // ── R7: Annual Tami4 set for Primo ──────────────────────────────────────
  // Explicit "סט שנתי" + model name in one message — clear tami4_replacement intent.
  {
    id: 'R7',
    title: 'Tami4 Primo annual set request',
    turns: [
      {
        user: 'אני רוצה לקנות סט שנתי לתמי 4 פרימו',
        expect_handler: 'product_new',
        probe: 'tami4_annual_set_primo',
      },
    ],
  },

  // ── R8: Bare "אדג'" as standalone answer after clarification ────────────
  // Tests that bare model names route to product_new.
  {
    id: 'R8',
    title: 'Bare model name "אדג\'" → product_new',
    turns: [
      { user: 'יש לי תמי 4 צריך פילטר', expect_handler: 'product_new', probe: 'tami4_filter_open' },
      { user: "אדג'", expect_handler: 'product_new', probe: 'bare_edge_model_name' },
    ],
  },

  // ── R9: Policy mid-lane → return to lane ────────────────────────────────
  // Classic: product recommended → customer asks shipping → comes back to buy.
  {
    id: 'R9',
    title: 'ROP DOMO → shipping question → back to buy',
    turns: [
      { user: 'אני רוצה ROP DOMO 500', expect_handler: 'product_new', probe: 'rop_domo_open' },
      { user: 'כמה זמן לוקח משלוח?', expect_handler: 'policy', probe: 'shipping_mid_lane' },
      {
        user: 'אוקיי, אני רוצה להזמין',
        expect_handler: 'product_followup',
        probe: 'return_to_lane_after_policy',
      },
    ],
  },

  // ── R10: Tami4 replaced filter → UV lamp ───────────────────────────────
  // Hard override: "החלפתי פילטר" → tami4_slot = uv_lamp.
  {
    id: 'R10',
    title: 'Tami4 Family: already replaced filter → needs UV lamp',
    turns: [
      {
        user: 'יש לי תמי 4 פמילי, החלפתי כבר את הפילטר לפני שבוע',
        expect_handler: 'product_new',
        probe: 'replaced_filter_expect_uv_lamp',
      },
    ],
  },

  // ── R11: Long preamble before the real question ─────────────────────────
  // WhatsApp-style: customer types a big context block before the ask.
  // Bot must extract the intent (Tami4) and route correctly.
  {
    id: 'R11',
    title: 'Long preamble + Tami4 intent → product_new',
    turns: [
      {
        user: 'שלום, יש לי תמי 4 בבית כבר כמה שנים, לא זוכר מתי קניתי, פתאום ראיתי שצריך להחליף, אז באתי לפה לשאול מה לקנות',
        expect_handler: 'product_new',
        probe: 'long_preamble_tami4',
      },
    ],
  },

  // ── R12: Guide → meta-question "is this the right one?" ─────────────────
  // After the guide handler responds, the customer wonders if it applies.
  // Should NOT re-fire the same guide URL — must handle as meta question.
  {
    id: 'R12',
    title: 'Guide returned → "is this accurate?" meta question',
    turns: [
      { user: 'איך מחליפים פילטר בתמי 4 פרימו?', expect_handler: 'guide', probe: 'guide_tami4_primo' },
      {
        user: 'זה המדריך הנכון לפרימו? אם לא מדויק תגיד לי',
        expect_handler: '*',
        must_not_contain: ['https://www.merital.co.il/page/tami4-primo', 'merital.co.il/page/tami'],
        probe: 'guide_meta_must_not_repeat_url',
      },
    ],
  },

  // ── R13: Scale in appliances only (kettle, dishwasher) ──────────────────
  // appliance_scale use case — NOT whole_house_scale.
  // Should suggest something targeted, not necessarily the full house system.
  {
    id: 'R13',
    title: 'Scale in kettle + dishwasher → appliance_scale routing',
    turns: [
      {
        user: 'יש לי המון אבנית בקומקום ובמדיח, מה אפשר לעשות?',
        expect_handler: 'product_new',
        probe: 'appliance_scale_not_whole_house',
      },
    ],
  },

  // ── R14: Short urgent Tami4 message ─────────────────────────────────────
  // Real WhatsApp messages are often 5 words. Must still route correctly.
  {
    id: 'R14',
    title: 'Short urgent: "פילטר לתמי 4 פמילי"',
    turns: [
      {
        user: 'פילטר לתמי 4 פמילי בדחיפות',
        expect_handler: 'product_new',
        probe: 'short_urgent_tami4_family',
      },
    ],
  },

  // ── R15: Compare two products then pick one ──────────────────────────────
  // First turn: comparison question (should be policy).
  // Second turn: customer picks one → product_new with brand context.
  {
    id: 'R15',
    title: 'Compare Morion vs ROP DOMO → pick one',
    turns: [
      {
        user: 'מה ההבדל בין Aquaphor Morion לROP DOMO? איזה עדיף?',
        expect_handler: 'policy',
        probe: 'comparison_two_brands',
      },
      {
        user: 'אוקיי אני לוקח את המורייון',
        expect_handler: '*',  // continuation→product_new is correct behavior
        must_not_contain: ['\\[URL', 'Product Aquaphor'],  // no placeholder URLs
        probe: 'buy_morion_after_compare',
      },
    ],
  },
];

// ── Runner ───────────────────────────────────────────────────────────────
type TurnResult = {
  test_id: string;
  title: string;
  turn_index: number;
  user: string;
  probe: string;
  handler: string;
  intent: string;
  text: string;
  products: string[];
  checks: {
    handler_ok: boolean;
    sku_match: boolean | null;
    must_not_contain_ok: boolean;
    style_violations: StyleViolation[];
  };
  pass: boolean;
};

const runId = String(Date.now());

async function runTest(test: TestCase): Promise<TurnResult[]> {
  const results: TurnResult[] = [];
  const chatId = `r15-${runId}-${test.id}`;

  for (let i = 0; i < test.turns.length; i++) {
    const turn = test.turns[i];
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(turn.user, ctx);
    await saveConversationTurn(ctx, turn.user, result);

    const meta = (result as any).metadata ?? {};
    const capability = (result as any).capability;
    let handler = meta.handler ?? 'LEGACY';
    if (handler === 'LEGACY' && capability === 'escalation_rules') handler = 'escalation';
    if (handler === 'LEGACY' && capability && capability !== 'productQA') handler = capability;

    const text = (result as any).text ?? '';
    const products: string[] = ((result as any).products ?? []).map((p: any) => p.sku);

    const handler_ok =
      !turn.expect_handler ||
      turn.expect_handler === '*' ||
      handler === turn.expect_handler;

    let sku_match: boolean | null = null;
    if (turn.expect_sku) sku_match = products.includes(turn.expect_sku);

    let must_not_contain_ok = true;
    if (turn.must_not_contain) {
      for (const phrase of turn.must_not_contain) {
        try {
          if (new RegExp(phrase, 'i').test(text)) { must_not_contain_ok = false; break; }
        } catch {
          if (text.includes(phrase)) { must_not_contain_ok = false; break; }
        }
      }
    }

    const style_violations = checkStyle(text);
    const hardViolations = style_violations.filter((v) => v.severity === 'hard');

    const pass =
      handler_ok &&
      (sku_match === null || sku_match) &&
      must_not_contain_ok &&
      hardViolations.length === 0;

    results.push({
      test_id: test.id,
      title: test.title,
      turn_index: i,
      user: turn.user,
      probe: turn.probe,
      handler,
      intent: meta.intent ?? '?',
      text,
      products,
      checks: { handler_ok, sku_match, must_not_contain_ok, style_violations },
      pass,
    });
  }
  return results;
}

async function main() {
  console.log('══════════════════════════════════════════════════════════════');
  console.log('  15 Realistic Customer Scenarios — Pattern Finder');
  console.log(`  run ${runId}`);
  console.log('══════════════════════════════════════════════════════════════\n');

  const allResults: TurnResult[] = [];

  for (const test of TESTS) {
    console.log(`\n── ${test.id}: ${test.title}`);
    const results = await runTest(test);
    for (const r of results) {
      const icon = r.pass ? '✓' : '✗';
      const tag = `[${r.handler.padEnd(18)}]`;
      const intent = r.intent !== '?' ? ` intent=${r.intent}` : '';
      console.log(`  ${icon} T${r.turn_index} ${tag}${intent}`);
      console.log(`       "${r.user.slice(0, 80)}"`);
      if (!r.pass) {
        const fails: string[] = [];
        if (!r.checks.handler_ok) fails.push(`handler=${r.handler} (expected ${TESTS.find(t => t.id === r.test_id)?.turns[r.turn_index]?.expect_handler ?? '?'})`);
        if (r.checks.sku_match === false) fails.push(`sku missing`);
        if (!r.checks.must_not_contain_ok) fails.push('blacklist hit');
        const hard = r.checks.style_violations.filter(v => v.severity === 'hard');
        if (hard.length) fails.push(`style: ${hard.map(v => v.rule).join(',')}`);
        console.log(`       FAIL: ${fails.join(' | ')}`);
        console.log(`       bot: "${r.text.slice(0, 150)}"`);
      }
    }
    allResults.push(...results);
  }

  // ── Summary ────────────────────────────────────────────────────────────
  const total = allResults.length;
  const passed = allResults.filter(r => r.pass).length;
  const fails = allResults.filter(r => !r.pass);

  console.log('\n══════════════════════════════════════════════════════════════');
  console.log('  RESULTS');
  console.log('══════════════════════════════════════════════════════════════\n');
  console.log(`Overall: ${passed}/${total} turns pass (${Math.round(passed / total * 100)}%)`);
  if (fails.length) {
    console.log(`\nFailing turns:`);
    for (const r of fails) {
      console.log(`  ${r.test_id} T${r.turn_index} [${r.handler}] "${r.user.slice(0, 60)}"`);
    }
  } else {
    console.log('All turns pass!');
  }

  // ── Markdown report ────────────────────────────────────────────────────
  const reportsDir = path.join(process.cwd(), 'test-reports');
  if (!fs.existsSync(reportsDir)) fs.mkdirSync(reportsDir, { recursive: true });
  const mdPath = path.join(reportsDir, `r15-${runId}.md`);

  const md: string[] = [
    `# 15 Realistic Tests — run ${runId}`,
    ``,
    `**Overall**: ${passed}/${total} turns pass (${Math.round(passed / total * 100)}%)`,
    ``,
    `## Tests`,
  ];

  for (const test of TESTS) {
    const testResults = allResults.filter(r => r.test_id === test.id);
    const testPass = testResults.every(r => r.pass);
    md.push(``, `### ${testPass ? '✓' : '✗'} ${test.id}: ${test.title}`);
    for (const r of testResults) {
      const icon = r.pass ? '✓' : '✗';
      md.push(``, `**T${r.turn_index}** ${icon} \`${r.handler}\` intent=${r.intent}`);
      md.push(`- User: ${r.user}`);
      md.push(`- Bot: ${r.text.slice(0, 300)}`);
      if (r.products.length) md.push(`- SKUs: ${r.products.join(', ')}`);
      if (!r.pass) {
        if (!r.checks.handler_ok) md.push(`- **FAIL handler** got=${r.handler} expected=${test.turns[r.turn_index]?.expect_handler}`);
        if (r.checks.sku_match === false) md.push(`- **FAIL sku** expected=${test.turns[r.turn_index]?.expect_sku}`);
        if (!r.checks.must_not_contain_ok) md.push(`- **FAIL blacklist** — forbidden phrase found in response`);
        const hard = r.checks.style_violations.filter(v => v.severity === 'hard');
        if (hard.length) md.push(`- **FAIL style** ${hard.map(v => `${v.rule}: ${v.detail}`).join('; ')}`);
      }
    }
  }

  fs.writeFileSync(mdPath, md.join('\n'), 'utf8');
  console.log(`\nReport: ${mdPath}`);
}

main().catch(err => { console.error(err); process.exit(1); });
