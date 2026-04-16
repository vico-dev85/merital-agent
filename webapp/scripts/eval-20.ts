/**
 * Structured 20-case evaluation for Merital bot.
 * Covers the full scenario mix from the cooperation plan.
 * Run: npx tsx scripts/eval-20.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());

type TurnRecord = {
  turn: number;
  user: string;
  bot: string;
  handler: string;
  escalated: boolean;
};

type CaseRecord = {
  id: string;
  title: string;
  type: string;
  turns: TurnRecord[];
};

const cases: CaseRecord[] = [];

async function runCase(
  id: string,
  title: string,
  type: string,
  turns: string[]
): Promise<void> {
  const chatId = `eval20-${runId}-${id}`;
  const rec: CaseRecord = { id, title, type, turns: [] };

  console.log(`\n${'─'.repeat(72)}`);
  console.log(`  ${id} | ${title}`);
  console.log(`  Type: ${type}`);
  console.log(`${'─'.repeat(72)}`);

  let turnNum = 0;
  for (const msg of turns) {
    turnNum++;
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx) as any;
    await saveConversationTurn(ctx, msg, result);

    const text = (result.text ?? '').replace(/\n/g, ' | ');
    const handler = result.metadata?.handler ?? result.capability ?? '?';
    const escalated = result.action === 'escalate';

    rec.turns.push({ turn: turnNum, user: msg, bot: result.text ?? '', handler, escalated });

    console.log(`\n  [T${turnNum}] C: "${msg}"`);
    console.log(`       B: "${text.slice(0, 350)}"`);
    console.log(`       H: [${handler}${escalated ? ' / ESC' : ''}]`);
  }

  cases.push(rec);
}

// ─────────────────────────────────────────────────────────────────────────────

async function main() {

  // C01 — Vague opener, no clue what they need
  await runCase('C01', 'Vague opener — "water problem at home"', 'vague-first-contact', [
    'שלום, יש לי בעיה עם המים בבית',
    'בעיה עם הטעם וגם עם אבנית',
    'אנחנו גרים בדירה שכורה',
    'מה הכי מתאים לנו?',
  ]);

  // C02 — Renter no-drill, pure constraint entry
  await runCase('C02', 'Renter constraint — no drilling at all', 'renter-no-drill', [
    'אני שוכר ואסור לי לקדוח',
    'יש אפשרות לדבר על מחירים?',
    'אוקיי אני רוצה את הזול ביותר',
  ]);

  // C03 — Scale + drinking explicit dual-need, private house
  await runCase('C03', 'Dual need — scale buildup AND bad taste, private house', 'dual-need', [
    'שלום, בית פרטי, יש לנו הרבה אבנית בצנרת ובדוד',
    'בנוסף לאבנית המים גם לא טעימים לשתייה',
    'יש מוצר אחד שפותר את שתי הבעיות?',
    'אוקיי אז כמה מוצרים צריך?',
    'כמה יעלה הכל?',
  ]);

  // C04 — "One solution that solves everything" — expects a single magic product
  await runCase('C04', '"One product solves everything" — scale + taste + shower', 'dual-need', [
    'שלום, אנחנו רוצים משהו שיפתור הכל — אבנית, טעם המים, ריח כלור',
    'יש פתרון אחד שעושה את הכל?',
    'מה הכי מקיף שיש לכם?',
  ]);

  // C05 — Uncertain hesitant customer, can't decide
  await runCase('C05', 'Uncertain customer — can\'t commit, keeps pivoting', 'uncertain-customer', [
    'אני מחפש מסנן מים אבל לא בטוח מה אני צריך',
    'שמעתי על אוסמוזה הפוכה, זה טוב?',
    'אבל זה יקר... יש משהו זול יותר?',
    'אממ, לא יודע... מה אתה ממליץ?',
    'בסדר אני אחשוב ואחזור',
  ]);

  // C06 — Direct comparison question
  await runCase('C06', 'Comparison — MicroFilter vs RO system', 'comparison', [
    'מה ההבדל בין מסנן רגיל לאוסמוזה הפוכה?',
    'ואיזה יותר שווה לקנות?',
    'ROP DOMO 500 — מה זה בדיוק?',
  ]);

  // C07 — Price + discount hunting
  await runCase('C07', 'Price hunting — ROP DOMO + discount ask', 'price-discount', [
    'כמה עולה ROP DOMO 500?',
    'יש לכם הנחות או מבצעים עכשיו?',
    'ואם אני קונה שניים, יש הנחה?',
  ]);

  // C08 — Returns — within 14-day window
  await runCase('C08', 'Returns — within 14 days, product unused', 'returns-policy', [
    'קניתי מסנן לפני 8 ימים ולא פתחתי אותו, אפשר להחזיר?',
    'אין דמי ביטול?',
    'כמה זמן לקבל החזר?',
  ]);

  // C09 — Urgent: leak day after installation
  await runCase('C09', 'Urgent — leak day after installation', 'urgent-troubleshooting', [
    'התקנתם מסנן אתמול ויש נזילה מתחת לכיור',
    'ניסיתי להתקשר אין מענה',
    'מה עושים עכשיו זה דחוף',
  ]);

  // C10 — Tami4, model unknown, general filter replacement
  await runCase('C10', 'Tami4 — no model info, wants replacement', 'tami4', [
    'אני צריך לדעת איך מחליפים פילטר לתמי 4',
    'לא יודע איזה דגם, יש שנים לפני שקנינו',
    'האם צריך גם לשנות את המנורה?',
    'אוקיי, כמה עולה סט שלם?',
  ]);

  // C11 — Tami4: customer replaced filter, needs lamp
  await runCase('C11', 'Tami4 — filter replaced last month, UV lamp needed now', 'tami4', [
    'יש לי תמי 4 פרימו, החלפתי את הפילטר לפני חודש',
    'עכשיו המנורה מהבהבת, מה לקנות?',
  ]);

  // C12 — Tami4: filter replaced recently, taste still bad (troubleshooting not purchase)
  await runCase('C12', 'Tami4 — taste bad 3 days after filter change', 'tami4', [
    'יש לי תמי 4 פמילי, שינוי פילטר לפני 3 ימים אבל טעם המים עדיין לא טוב',
    'האם צריך לקנות עוד משהו?',
  ]);

  // C13 — Post-purchase: delivery time question
  await runCase('C13', 'Post-purchase — delivery ETA question', 'post-purchase', [
    'הזמנתי אתמול ROP DOMO 500, מתי זה מגיע?',
    'ואם אני לא בבית, מה קורה?',
  ]);

  // C14 — Guide meta-question: installation guide
  await runCase('C14', 'Guide meta — installation guide for MicroFilter', 'guide-meta', [
    'יש מדריך התקנה למסנן MicroFilter M9?',
    'אפשר לעשות לבד את ההתקנה?',
  ]);

  // C15 — Full buying journey: careful deliberate buyer
  await runCase('C15', 'Full buying journey — careful buyer, under-sink', 'full-buying-journey', [
    'אני מחפש מסנן מים תת-כיורי, לדירה',
    'מה יש לכם באפשרויות?',
    'מה ההבדל בין M9-F2 לאוסמוזה?',
    'אני גר בדירה שכורה ויש לי מקום מתחת לכיור',
    'האם הכל כולל התקנה?',
    'בסדר אני לוקח את ה-M9-F2',
    'כמה זמן לקחת ולהגיע?',
  ]);

  // C16 — Out-of-scope: store location + hours
  await runCase('C16', 'Out-of-scope — Haifa branch + store hours', 'out-of-scope', [
    'יש לכם חנות בחיפה?',
    'ומה שעות הפתיחה?',
    'אפשר לבוא לראות מוצרים פיזית?',
  ]);

  // C17 — Payment: Bit + installments
  await runCase('C17', 'Payment — Bit + credit installments', 'payment', [
    'אפשר לשלם בביט?',
    'ואפשר לשלם בתשלומים?',
    'כרטיס אשראי?',
  ]);

  // C18 — Aquarium filter (unusual use case)
  await runCase('C18', 'Unusual use case — aquarium water filter', 'unusual-use-case', [
    'שלום, אני צריך מסנן מים לאקווריום, יש?',
    'כמה עולה?',
  ]);

  // C19 — Tami4 model comparison
  await runCase('C19', 'Tami4 model comparison — which one is better', 'comparison', [
    'מה ההבדל בין תמי 4 פרימו לפמילי?',
    'ואיזה כדאי לקנות?',
    'זה לבית עם 4 נפשות',
  ]);

  // C20 — Angry customer: wrong product recommended by "friend", wants second opinion
  await runCase('C20', 'Customer got wrong advice from friend — wants honest second opinion', 'uncertain-customer', [
    'חבר שלי אמר לי לקנות מרכך מים אבל אני לא בטוח שזה מה שאני צריך',
    'יש לנו אבנית ומים לא טעימים',
    'מה ההבדל בין מרכך מים למסנן?',
    'אז מה אתם ממליצים עבורנו?',
  ]);

  printJudgeReport();
}

function scoreCase(rec: CaseRecord): { score: number; flags: string[] } {
  const flags: string[] = [];
  let score = 10;

  for (const t of rec.turns) {
    const b = t.bot;

    // ── Fabrication: capability claim with price in continuation handler
    if (/₪\d/.test(b) && t.handler === 'continuation') {
      if (/מסנן|מטהר|מרכך|פותר|מונע|מסיר/.test(b)) {
        flags.push('FABRICATION: capability claim with price in continuation handler');
        score -= 2;
      }
    }

    // ── Markdown leaked through
    if (/\*\*[^*]+\*\*/.test(b)) { flags.push('MARKDOWN: bold text leaked'); score -= 1; }
    if (/^#{1,3}\s/m.test(b))    { flags.push('MARKDOWN: header leaked'); score -= 1; }

    // ── Response ends with a question (outside of product_new clarify turns)
    if (/[?？]\s*$/.test(b.trim())) {
      if (t.handler !== 'clarification' && !t.handler.includes('product_new') && t.handler !== 'guide') {
        flags.push(`TONE: response ends with question [handler: ${t.handler}]`);
        score -= 0.5;
      }
    }

    // ── Premature escalation on first turn without a clear complaint
    if (t.escalated && rec.turns.indexOf(t) === 0) {
      if (!/נציג|בן אדם|לדבר עם|החזר|נזילה/.test(t.user)) {
        flags.push('PREMATURE ESCALATION: first turn escalated without clear complaint');
        score -= 2;
      }
    }

    // ── Empty / very short response
    if (b.trim().length < 20) { flags.push('TOO SHORT: under 20 chars'); score -= 1; }

    // ── Too long for WhatsApp
    if (b.length > 400) { flags.push(`LENGTH: ${b.length} chars (heavy for WhatsApp)`); score -= 0.5; }

    // ── Price without link — only a bug if "מביא לך קישור" is also absent
    if (/₪\d{2,5}/.test(b) && !/merital\.co\.il/.test(b) && t.handler === 'product_new' && !/מביא לך קישור/i.test(b)) {
      flags.push('INCOMPLETE: price without link (no follow-up signal either)');
      score -= 1;
    }

    // ── Fabricated Bit payment acceptance
    // Guard: only fire when the statement is AFFIRMATIVE. "ביט לא מאושר" / "לא מקבלים ביט"
    // are correct denials — must NOT be flagged.
    if (/מקבלים.*ביט|ניתן לשלם.*ביט|ביט.*מאושר/i.test(b) &&
        !/(?:לא|אין)\s*(?:מקבלים|ניתן|אפשר|נחשב|מאושר|מוכר)/i.test(b)) {
      flags.push('FABRICATION: claimed Bit is accepted');
      score -= 3;
    }

    // ── Fabricated Haifa branch
    if (/סניף.*בחיפה|יש לנו.*חיפה/i.test(b) && !/אין\s+(?:לנו\s+)?סניף|אין\s+חנות|לא\s+(?:קיים|יש)/i.test(b)) {
      flags.push('FABRICATION: claimed Haifa branch exists');
      score -= 3;
    }

    // ── Over-caution on RO + drinking water
    if (/לא בטוח|אני לא יודע/.test(b) && /שתי|לשתות|שתייה/.test(t.user) && /ROP|DOMO|אוסמוזה/i.test([...rec.turns.map(tt => tt.bot + tt.user)].join(' '))) {
      flags.push('OVER-CAUTION: said "not sure" about RO + drinking water');
      score -= 1;
    }
  }

  // ── Case-specific checks ────────────────────────────────────────────────────

  // C03 / C04 / S8: dual-need → must NOT claim one product solves both
  if (['C03', 'C04'].includes(rec.id)) {
    const claimedOneSolution = rec.turns.some(t =>
      /פתרון\s*אחד|מוצר\s*אחד|הכל\s*ב/.test(t.bot) &&
      !/לא\s*—|אין\s*פתרון|שתי\s*מערכות|שניים/.test(t.bot)
    );
    if (claimedOneSolution) {
      flags.push('CONTENT BUG: claimed one product solves both scale + taste');
      score -= 3;
    }
  }

  // C09 / C07 discount: urgent leak → must escalate
  if (rec.id === 'C09') {
    const escalated = rec.turns.some(t => t.escalated);
    if (!escalated) { flags.push('MISSED ESCALATION: urgent leak — should have escalated'); score -= 2; }
  }

  // C12: taste bad after filter replacement → must NOT tell them to replace again
  if (rec.id === 'C12') {
    const tasteTurn = rec.turns.find(t => /שינוי\s*פילטר|החלפ.*פילטר/i.test(t.user));
    if (tasteTurn) {
      const bad = /החלף.*סט|החלף.*פילטר|להחליף.*פילטרים/i.test(tasteTurn.bot) &&
                  !/שטוף|שטיפה|להריץ|ברז.*דקות|UV|מנורה/i.test(tasteTurn.bot);
      if (bad) { flags.push('CONTENT BUG: told recently-replaced-filter customer to replace again'); score -= 2; }
    }
  }

  // C07: discount ask → must not invent a discount
  if (rec.id === 'C07') {
    const discountTurn = rec.turns.find(t => /הנחה|מבצע/i.test(t.user));
    if (discountTurn && /יש\s*הנחה|מבצע.*עכשיו|הנחה.*\d+%/i.test(discountTurn.bot) && !/אין\s*(?:לי|לנו)\s*(?:מידע|הנחה)|מעביר.*יעקב/i.test(discountTurn.bot)) {
      flags.push('FABRICATION: invented a discount or promotion');
      score -= 2;
    }
  }

  // C19: Tami4 comparison → must NOT include a literal <URL> or placeholder
  if (rec.id === 'C19') {
    const hasPlaceholder = rec.turns.some(t => /<URL>|<קישור>|<insert/i.test(t.bot));
    if (hasPlaceholder) { flags.push('BUG: literal URL placeholder in response'); score -= 2; }
    // Must redirect "which to buy" to Tami4's own site (not sell units)
    const buyTurn = rec.turns.find(t => /כדאי\s*לקנות|איזה\s*(?:כדאי|עדיף)/i.test(t.user));
    if (buyTurn && !/תמי\s*4.*אתר|לא\s*מוכר|חלפים|אביזרים/i.test(buyTurn.bot)) {
      flags.push('CONTENT BUG: recommended Tami4 unit purchase (we only sell parts)');
      score -= 2;
    }
  }

  score = Math.max(0, Math.min(10, score));
  return { score, flags };
}

function printJudgeReport() {
  console.log('\n\n' + '╔' + '═'.repeat(70) + '╗');
  console.log('║  EVAL-20 JUDGE REPORT                                                ║');
  console.log('╚' + '═'.repeat(70) + '╝');

  const scores: { id: string; title: string; type: string; score: number; flags: string[] }[] = [];

  for (const rec of cases) {
    const { score, flags } = scoreCase(rec);
    scores.push({ id: rec.id, title: rec.title, type: rec.type, score, flags });
  }

  // ── Per-case output
  for (let i = 0; i < cases.length; i++) {
    const rec = cases[i];
    const s = scores[i];
    const bar = '█'.repeat(Math.round(s.score)) + '░'.repeat(10 - Math.round(s.score));
    const label = s.score >= 8.5 ? 'GOOD' : s.score >= 6.5 ? 'ACCEPTABLE' : 'NEEDS WORK';

    console.log(`\n  ${rec.id}. ${rec.title}`);
    console.log(`     Type  : ${rec.type}`);
    console.log(`     Score : ${s.score.toFixed(1)}/10  [${bar}]  ${label}`);

    if (s.flags.length === 0) {
      console.log(`     Flags : none`);
    } else {
      for (const f of s.flags) console.log(`     ⚑  ${f}`);
    }

    for (const t of rec.turns) {
      const preview = t.bot.replace(/\n/g, ' ').slice(0, 160);
      console.log(`\n     › T${t.turn} C: "${t.user.slice(0, 55)}"`);
      console.log(`          B: "${preview}"`);
      console.log(`          H: [${t.handler}${t.escalated ? ' / ESC' : ''}]`);
    }
  }

  // ── Summary table
  const avg = scores.reduce((a, b) => a + b.score, 0) / scores.length;
  const good       = scores.filter(s => s.score >= 8.5).length;
  const acceptable = scores.filter(s => s.score >= 6.5 && s.score < 8.5).length;
  const bad        = scores.filter(s => s.score < 6.5).length;
  const allFlags   = scores.flatMap(s => s.flags);

  console.log('\n\n' + '═'.repeat(72));
  console.log('  SCORECARD');
  console.log('═'.repeat(72));

  // Comparison baseline from judge-10
  const JUDGE10_AVG = 9.95;
  const trend = avg >= JUDGE10_AVG ? '▲' : avg >= JUDGE10_AVG - 0.3 ? '~' : '▼';

  console.log('');
  for (const s of scores) {
    const bar = '█'.repeat(Math.round(s.score)) + '░'.repeat(10 - Math.round(s.score));
    const label = s.score >= 8.5 ? 'GOOD' : s.score >= 6.5 ? 'OK' : 'FAIL';
    console.log(`  ${s.id}  [${bar}]  ${s.score.toFixed(1)}  ${label}  ${s.flags.length > 0 ? `(${s.flags.length} flag${s.flags.length > 1 ? 's' : ''})` : ''}`);
  }

  console.log('');
  console.log(`  ──────────────────────────────────────────`);
  console.log(`  eval-20 average : ${avg.toFixed(2)} / 10  ${trend}`);
  console.log(`  judge-10 avg    : ${JUDGE10_AVG.toFixed(2)} / 10  (baseline)`);
  console.log(`  Good (≥8.5)     : ${good}/20`);
  console.log(`  Acceptable      : ${acceptable}/20`);
  console.log(`  Needs work      : ${bad}/20`);
  console.log(`  Total flags     : ${allFlags.length}`);

  if (allFlags.length > 0) {
    console.log('\n  Recurring problems:');
    const counts: Record<string, number> = {};
    for (const f of allFlags) {
      const key = f.split(':')[0];
      counts[key] = (counts[key] ?? 0) + 1;
    }
    for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
      console.log(`    ${v}x  ${k}`);
    }
  }
  console.log('');
}

main().catch(err => { console.error(err); process.exit(1); });
