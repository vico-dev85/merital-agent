/**
 * Quality evaluation using LLM-as-judge.
 *
 * Runs 12 representative conversations (one per major handler path), then
 * asks GPT-4o-mini to rate every graded turn on five dimensions:
 *
 *   helpfulness  (1-5) — Did it address what the customer actually needed?
 *   accuracy     (1-5) — Grounded info? No invented prices / products / URLs?
 *   tone         (1-5) — Natural Hebrew shop-assistant voice?
 *   conciseness  (1-5) — Appropriately brief? (commit-first, no padding)
 *   completion   (1-5) — Resolved, OR cleanly deferred to human?
 *
 * Overall per-turn = weighted mean (helpfulness × 2, others × 1) / 6.
 *
 * Usage:  npx tsx scripts/eval-quality.ts
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { generateObject } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { z } from 'zod';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

// ── Model helpers ────────────────────────────────────────────────────────────
function resolveModel() {
  const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  const [provider, ...rest] = id.split('/');
  const model = rest.join('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown model: ${id}`);
}

// ── Conversations ────────────────────────────────────────────────────────────
// Each scenario has an optional setup turn (no grading) then graded turns.
// setup=true turns just build context; setup=false (default) turns are graded.
type Turn = {
  user: string;
  setup?: boolean;   // if true, skip grading this turn
  note?: string;     // what quality aspect this tests
};
type Scenario = { id: string; title: string; turns: Turn[] };

const SCENARIOS: Scenario[] = [
  {
    id: 'Q01',
    title: 'Chlorine taste → product recommendation quality',
    turns: [
      { user: 'המים בבית שלי ריחניים ולא טעימים, יש ריח כלור חזק', note: 'should recommend a water filter, not ask endless questions' },
    ],
  },
  {
    id: 'Q02',
    title: 'Tami4 Primo filter — commit-first brevity',
    turns: [
      { user: 'יש לי תמי 4 פרימו, צריך פילטרים', note: 'should give SKU/name + price + URL in 2-3 lines' },
    ],
  },
  {
    id: 'Q03',
    title: 'Price ask after recommendation — completeness',
    turns: [
      { user: 'אני רוצה ROP DOMO 500', setup: true },
      { user: 'כמה זה עולה?', note: 'should give the actual price and URL, no trailing question' },
    ],
  },
  {
    id: 'Q04',
    title: 'Elaboration — product depth',
    turns: [
      { user: 'אני רוצה מיני בר', setup: true },
      { user: 'ספר לי יותר, מה מיוחד בו?', note: 'should give useful product details, not restart recommendation' },
    ],
  },
  {
    id: 'Q05',
    title: 'Warranty policy — factual accuracy',
    turns: [
      { user: 'כמה שנים אחריות יש על המערכות שלכם?', note: 'should mention actual warranty terms, not make them up' },
    ],
  },
  {
    id: 'Q06',
    title: 'Guide request — URL quality',
    turns: [
      { user: 'איך מחליפים פילטר בתמי 4?', note: 'should give the actual guide URL, not just say "there is a guide"' },
    ],
  },
  {
    id: 'Q07',
    title: 'Escalation — empathy and contact clarity',
    turns: [
      { user: 'קיבלתי מוצר פגום ואני רוצה להחזיר, זה לא מקובל', note: 'should be empathetic and give a clear handoff path' },
    ],
  },
  {
    id: 'Q08',
    title: 'Unknown guide — honest fallback quality',
    turns: [
      { user: 'יש לכם מדריך להתקנת פילטר לדוד שמש?', note: 'if not in guide map, must give an honest "not found", no invented URL' },
    ],
  },
  {
    id: 'Q09',
    title: 'Long preamble with buried Tami4 intent',
    turns: [
      { user: 'שלום, יש לי תמי 4 בבית כבר הרבה שנים ולא זוכר מתי קניתי, לא עושה אחזקה, אבל פתאום המים מסריחים קצת, אז חשבתי שאולי צריך להחליף', note: 'should extract the intent and recommend, not be confused by the preamble' },
    ],
  },
  {
    id: 'Q10',
    title: 'Budget shift "something cheaper"',
    turns: [
      { user: 'יש לי אבנית בכל הבית', setup: true },
      { user: 'יש משהו יותר זול?', note: 'should offer a real cheaper alternative, not a vague answer' },
    ],
  },
  {
    id: 'Q11',
    title: 'Greeting + product question combined',
    turns: [
      { user: 'שלום, יש לכם מערכת אוסמוזה טובה?', note: 'should greet naturally then help, not robotic opener' },
    ],
  },
  {
    id: 'Q12',
    title: 'Coffee machine — RAG fallback quality',
    turns: [
      { user: 'יש לי מכונת קפה DeLonghi, רוצה לשפר את המים בשבילה', note: 'RAG path — should recommend a coffee machine filter, not a household RO system' },
    ],
  },
];

// ── Judge ────────────────────────────────────────────────────────────────────
const JUDGE_SYSTEM = `You are evaluating a WhatsApp chatbot for merital.co.il, an Israeli water-filtration store.
The bot answers in Hebrew and should behave like a concise, knowledgeable shop assistant.

Ideal reply characteristics:
- Leads with the answer/product name (commit-first, no "great question!" openers)
- 1–3 sentences of content, then a product URL on its own line (if applicable)
- No asterisks, no markdown, no numbered lists
- Honest when something is out of scope or uncertain — escalates to human cleanly
- Natural Hebrew, not robotic or overly formal

Rate the bot reply on five dimensions (integer 1–5):
  helpfulness:  1=ignored the question, 5=exactly what the customer needed
  accuracy:     1=invented facts/URLs, 5=everything verifiable and grounded
  tone:         1=robotic/English-flavoured, 5=natural Hebrew shop-assistant
  conciseness:  1=padded/list-heavy, 5=tight commit-first reply
  completion:   1=left customer hanging, 5=fully resolved OR cleanly escalated

Also write a brief_comment (1 sentence in English) naming the strongest and weakest aspect.`;

const JudgeSchema = z.object({
  helpfulness: z.number().int().min(1).max(5),
  accuracy:    z.number().int().min(1).max(5),
  tone:        z.number().int().min(1).max(5),
  conciseness: z.number().int().min(1).max(5),
  completion:  z.number().int().min(1).max(5),
  brief_comment: z.string(),
});

type JudgeResult = z.infer<typeof JudgeSchema>;

async function judgeReply(
  userMsg: string,
  botReply: string,
  note: string
): Promise<JudgeResult> {
  const prompt = `Scenario context: ${note}

Customer: ${userMsg}

Bot reply:
"""
${botReply}
"""

Rate this reply.`;

  const { object } = await generateObject({
    model: resolveModel(),
    schema: JudgeSchema,
    system: JUDGE_SYSTEM,
    prompt,
  });
  return object;
}

function weighted(j: JudgeResult): number {
  // helpfulness × 2, others × 1  → out of 30, rescale to 5
  return (j.helpfulness * 2 + j.accuracy + j.tone + j.conciseness + j.completion) / 6;
}

function bar(score: number, max = 5): string {
  const filled = Math.round((score / max) * 10);
  return '█'.repeat(filled) + '░'.repeat(10 - filled);
}

function pad(s: string, n: number) { return s.padEnd(n); }

// ── Runner ───────────────────────────────────────────────────────────────────
type GradedTurn = {
  scenario_id: string;
  scenario_title: string;
  user: string;
  note: string;
  handler: string;
  bot_reply: string;
  judge: JudgeResult;
  overall: number;
};

const runId = String(Date.now());

async function runScenario(scenario: Scenario): Promise<GradedTurn[]> {
  const chatId = `quality-${runId}-${scenario.id}`;
  const graded: GradedTurn[] = [];

  for (const turn of scenario.turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(turn.user, ctx);
    await saveConversationTurn(ctx, turn.user, result);

    if (turn.setup) continue;

    const meta = (result as any).metadata ?? {};
    const cap  = (result as any).capability ?? '';
    let handler = meta.handler ?? 'LEGACY';
    if (handler === 'LEGACY' && cap === 'escalation_rules') handler = 'escalation';
    if (handler === 'LEGACY' && cap && cap !== 'productQA') handler = cap;

    const botReply = (result as any).text ?? '';

    const judge   = await judgeReply(turn.user, botReply, turn.note ?? '');
    const overall = weighted(judge);

    graded.push({
      scenario_id: scenario.id,
      scenario_title: scenario.title,
      user: turn.user,
      note: turn.note ?? '',
      handler,
      bot_reply: botReply,
      judge,
      overall,
    });
  }

  return graded;
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  const model = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  console.log('══════════════════════════════════════════════════════════════');
  console.log('  Quality Evaluation — LLM-as-judge');
  console.log(`  model: ${model}   run: ${runId}`);
  console.log('══════════════════════════════════════════════════════════════\n');

  const allGraded: GradedTurn[] = [];

  for (const scenario of SCENARIOS) {
    process.stdout.write(`  ${scenario.id} ${scenario.title} ... `);
    const graded = await runScenario(scenario);
    allGraded.push(...graded);
    for (const g of graded) {
      console.log(`${g.overall.toFixed(1)}/5  [${g.handler}]`);
      console.log(`       User:  "${g.user.slice(0, 70)}"`);
      console.log(`       Bot:   "${g.bot_reply.slice(0, 120).replace(/\n/g, ' ')}"`);
      console.log(`       Judge: H=${g.judge.helpfulness} A=${g.judge.accuracy} T=${g.judge.tone} C=${g.judge.conciseness} K=${g.judge.completion}  "${g.judge.brief_comment}"`);
    }
    console.log();
  }

  // ── Dimension averages ────────────────────────────────────────────────────
  const n = allGraded.length;
  const avg = (f: (g: GradedTurn) => number) => allGraded.reduce((s, g) => s + f(g), 0) / n;

  const avgHelp = avg(g => g.judge.helpfulness);
  const avgAcc  = avg(g => g.judge.accuracy);
  const avgTone = avg(g => g.judge.tone);
  const avgConc = avg(g => g.judge.conciseness);
  const avgComp = avg(g => g.judge.completion);
  const avgOver = avg(g => g.overall);

  console.log('══════════════════════════════════════════════════════════════');
  console.log('  QUALITY SCORECARD');
  console.log('══════════════════════════════════════════════════════════════\n');
  console.log(`  Overall quality score: ${avgOver.toFixed(2)} / 5.00\n`);
  console.log(`  ${pad('Helpfulness',   14)}  ${bar(avgHelp)}  ${avgHelp.toFixed(2)}`);
  console.log(`  ${pad('Accuracy',      14)}  ${bar(avgAcc)}   ${avgAcc.toFixed(2)}`);
  console.log(`  ${pad('Tone',          14)}  ${bar(avgTone)}   ${avgTone.toFixed(2)}`);
  console.log(`  ${pad('Conciseness',   14)}  ${bar(avgConc)}   ${avgConc.toFixed(2)}`);
  console.log(`  ${pad('Completion',    14)}  ${bar(avgComp)}   ${avgComp.toFixed(2)}`);

  // ── Per-handler breakdown ─────────────────────────────────────────────────
  const byHandler: Record<string, GradedTurn[]> = {};
  for (const g of allGraded) {
    (byHandler[g.handler] ??= []).push(g);
  }

  console.log('\n  ── Per-handler averages ──────────────────────────────────');
  console.log(`  ${'Handler'.padEnd(28)}  Overall   H    A    T    C    K`);
  for (const [handler, turns] of Object.entries(byHandler).sort((a, b) => b[1].length - a[1].length)) {
    const ha = (f: (g: GradedTurn) => number) => (turns.reduce((s, g) => s + f(g), 0) / turns.length).toFixed(1);
    console.log(
      `  ${handler.padEnd(28)}  ${ha(g => g.overall).padEnd(8)}  ${ha(g => g.judge.helpfulness)}  ${ha(g => g.judge.accuracy)}  ${ha(g => g.judge.tone)}  ${ha(g => g.judge.conciseness)}  ${ha(g => g.judge.completion)}`
    );
  }

  // ── Weakest turns ─────────────────────────────────────────────────────────
  const weakest = [...allGraded].sort((a, b) => a.overall - b.overall).slice(0, 3);
  console.log('\n  ── Lowest-scoring turns ─────────────────────────────────');
  for (const g of weakest) {
    console.log(`  ${g.scenario_id} [${g.handler}] overall=${g.overall.toFixed(1)}`);
    console.log(`       "${g.user.slice(0, 70)}"`);
    console.log(`       → "${g.bot_reply.slice(0, 100).replace(/\n/g, ' ')}"`);
    console.log(`       Judge: ${g.judge.brief_comment}`);
  }

  // ── Strongest turns ───────────────────────────────────────────────────────
  const strongest = [...allGraded].sort((a, b) => b.overall - a.overall).slice(0, 3);
  console.log('\n  ── Highest-scoring turns ────────────────────────────────');
  for (const g of strongest) {
    console.log(`  ${g.scenario_id} [${g.handler}] overall=${g.overall.toFixed(1)}`);
    console.log(`       "${g.user.slice(0, 70)}"`);
    console.log(`       → "${g.bot_reply.slice(0, 100).replace(/\n/g, ' ')}"`);
    console.log(`       Judge: ${g.judge.brief_comment}`);
  }

  console.log(`\n  Graded ${n} turns  |  run: ${runId}`);
}

main().catch(err => { console.error(err); process.exit(1); });
