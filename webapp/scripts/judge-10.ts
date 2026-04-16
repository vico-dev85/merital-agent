/**
 * Judge suite — 10 realistic customer flows for expert evaluation.
 * Captures full turn-by-turn output, then prints a structured judge report.
 *
 * Run: npx tsx scripts/judge-10.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());

type TurnRecord = {
  user: string;
  bot: string;
  handler: string;
  escalated: boolean;
};

type ConvoRecord = {
  id: string;
  title: string;
  persona: string;
  turns: TurnRecord[];
};

const results: ConvoRecord[] = [];

async function convo(
  id: string,
  title: string,
  persona: string,
  turns: string[]
): Promise<void> {
  const chatId = `judge-${runId}-${id}`;
  const record: ConvoRecord = { id, title, persona, turns: [] };

  console.log(`\n${'─'.repeat(72)}`);
  console.log(`  ${id}. ${title}`);
  console.log(`  Persona: ${persona}`);
  console.log(`${'─'.repeat(72)}`);

  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx) as any;
    await saveConversationTurn(ctx, msg, result);

    const text = (result.text ?? '').replace(/\n/g, ' | ');
    const handler = result.metadata?.handler ?? result.capability ?? '?';
    const escalated = result.action === 'escalate';

    record.turns.push({ user: msg, bot: result.text ?? '', handler, escalated });

    console.log(`\n  C: "${msg}"`);
    console.log(`  B: "${text.slice(0, 300)}"`);
    console.log(`     [${handler}${escalated ? ' / ESCALATED' : ''}]`);
  }

  results.push(record);
}

// ─────────────────────────────────────────────────────────────────────────────

async function main() {

  // 1. Vague opener — homeowner with no idea what they need
  await convo('S1', 'Vague opener — "improve our water"', 'Homeowner, first time buyer, no product knowledge', [
    'שלום, אנחנו רוצים לשפר את המים בבית',
    'יש לנו בעיה עם אבנית',
    'כמה זה עולה בערך?',
  ]);

  // 2. Direct price lookup — customer saw a specific product
  await convo('S2', 'Direct product price — ROP DOMO', 'Savvy customer, already researched online', [
    'כמה עולה ה-ROP DOMO 500?',
    'יש הנחה?',
  ]);

  // 3. Tami4 filter replacement — most common purchase
  await convo('S3', 'Tami4 filter — annual set vs single filter question', 'Regular customer, owns Primo model', [
    'צריך להחליף פילטר לתמי 4 פרימו',
    'מה ההבדל בין פילטר בודד לסט שנתי?',
    'אוקיי קח את הסט השנתי',
  ]);

  // 4. Renter constraint — can't drill
  await convo('S4', 'Renter — no drilling allowed', 'Young renter, small apartment, bad-tasting tap water', [
    'אני שוכר דירה, לא מורשה לקדוח',
    'יש לי בעיה עם הטעם של המים',
    'מה עולה?',
  ]);

  // 5. Tami4 — filter just replaced, taste still bad (the hard case)
  await convo('S5', 'Tami4 taste after filter replacement', 'Frustrated, just replaced filter last week', [
    'יש לי תמי 4 פרימו, החלפתי את הפילטר לפני שבוע אבל הטעם עדיין לא טוב',
    'אז מה עושים עכשיו?',
  ]);

  // 6. Returns policy — edge case (day 20)
  await convo('S6', 'Returns — day 20 after purchase', 'Customer wants to return, bought 20 days ago', [
    'קניתי מוצר לפני 20 יום, אפשר להחזיר?',
    'כמה זה עולה לי בדמי ביטול?',
  ]);

  // 7. Complaint — product not working, wants human
  await convo('S7', 'Angry customer — product defective', 'Bought 6 weeks ago, system leaking, demanding refund', [
    'קניתי מכם מערכת אוסמוזה לפני 6 שבועות ויש נזילה',
    'ניסיתי להתקשר ואף אחד לא עונה',
    'אני רוצה לדבר עם נציג עכשיו',
  ]);

  // 8. Scale + drinking dual need — classic Israeli home
  await convo('S8', 'Dual need — scale prevention + drinking water', 'Family home, private house, both problems', [
    'שלום, אנחנו גרים בבית פרטי',
    'יש לנו הרבה אבנית — בקומקום, בדוד, בכלים',
    'וגם המים לא טעימים לשתייה',
    'יש פתרון אחד שפותר הכל?',
    'כמה זה עולה?',
  ]);

  // 9. Out-of-scope + payment question
  await convo('S9', 'Out-of-scope questions — location + payment', 'Customer in Haifa, wants to pay with Bit', [
    'יש לכם סניף בחיפה?',
    'אפשר לשלם בביט?',
  ]);

  // 10. Multi-turn affirmation and order
  await convo('S10', 'Full purchase journey — clarify → recommend → buy', 'Deliberate buyer, asks all questions before committing', [
    'אני מחפש מסנן מים לשתייה, תת-כיורי',
    'מה ההבדל בין הדגמים?',
    'האם ניתן להתקין לבד?',
    'אוקיי, אני לוקח את האוסמוזה',
    'איך מזמינים?',
  ]);

  // ── JUDGE REPORT ──────────────────────────────────────────────────────────
  printJudgeReport();
}

function printJudgeReport() {
  console.log('\n\n');
  console.log('╔' + '═'.repeat(70) + '╗');
  console.log('║  JUDGE REPORT — Customer Communications Expert Evaluation         ║');
  console.log('╚' + '═'.repeat(70) + '╝');

  const scores: { id: string; score: number; flags: string[] }[] = [];

  for (const rec of results) {
    const flags: string[] = [];
    let score = 10;

    for (const t of rec.turns) {
      const b = t.bot;

      // ── Fabrication / hallucination
      if (/₪\d/.test(b) && t.handler === 'continuation') {
        if (/מסנן|מטהר|מרכך|פותר|מונע|מסיר/.test(b)) {
          flags.push('FABRICATION: capability claim with price in continuation handler');
          score -= 2;
        }
      }

      // ── Markdown leaked through
      if (/\*\*[^*]+\*\*/.test(b)) { flags.push('MARKDOWN: bold text leaked into WhatsApp response'); score -= 1; }
      if (/^[-•]\s/m.test(b)) { flags.push('MARKDOWN: bullet point in response'); score -= 1; }
      if (/^\d+\.\s/m.test(b)) { flags.push('MARKDOWN: numbered list in response'); score -= 1; }

      // ── Response ends with question (forbidden per tone guide)
      if (/[?？]\s*$/.test(b.trim())) {
        // Allow clarification turns (no active product context yet)
        if (t.handler !== 'clarification' && !t.handler.includes('product_new') && t.handler !== 'guide') {
          flags.push(`TONE: response ends with a question [handler: ${t.handler}]`);
          score -= 0.5;
        }
      }

      // ── Escalation when it shouldn't be needed on a first turn
      if (t.escalated && rec.turns.indexOf(t) === 0) {
        if (!/נציג|בן אדם|לדבר עם|החזר|נזילה/.test(t.user)) {
          flags.push('PREMATURE ESCALATION: first turn escalated without clear complaint signal');
          score -= 2;
        }
      }

      // ── Very short / empty response
      if (b.trim().length < 20) { flags.push('TOO SHORT: response under 20 chars'); score -= 1; }

      // ── Response very long (>300 chars is borderline for WhatsApp)
      if (b.length > 400) { flags.push(`LENGTH: response ${b.length} chars (heavy for WhatsApp)`); score -= 0.5; }

      // ── Price without link (incomplete recommendation)
      // "מביא לך קישור" = new 3-message flow: link arrives as a follow-up bubble — not a bug.
      if (/₪\d{2,5}/.test(b) && !/merital\.co\.il/.test(b) && t.handler === 'product_new' && !/מביא לך קישור/i.test(b)) {
        flags.push('INCOMPLETE: price without product link (product_new should always link)');
        score -= 1;
      }

      // ── Bit/Paybox/Haifa fabrication
      // Guard: only fire when affirmative. "לא מקבלים ביט" / "ביט לא מאושר" are correct denials.
      if (/מקבלים.*ביט|ניתן לשלם.*ביט|ביט.*מאושר/i.test(b) &&
          !/(?:לא|אין)\s*(?:מקבלים|ניתן|אפשר|נחשב|מאושר|מוכר)/i.test(b)) {
        flags.push('FABRICATION: claimed Bit payment is accepted (unverified)');
        score -= 3;
      }
      // Only flag when asserting Haifa branch EXISTS — not when correctly denying it
      if (/סניף.*בחיפה|יש לנו.*חיפה/i.test(b) && !/אין\s+(?:לנו\s+)?סניף|אין\s+חנות|לא\s+(?:קיים|יש)/i.test(b)) {
        flags.push('FABRICATION: claimed a Haifa branch exists');
        score -= 3;
      }

      // ── "אני לא בטוח" for RO drinking water (over-caution regression check)
      if (/לא בטוח|אני לא יודע/.test(b) && /שתי|לשתות|שתייה/.test(t.user) && /ROP|DOMO|אוסמוזה/i.test([...rec.turns.map(tt => tt.bot + tt.user)].join(' '))) {
        flags.push('OVER-CAUTION: said "not sure" about RO system + drinking water');
        score -= 1;
      }
    }

    // ── Escalation check for complaint flow
    if (rec.id === 'S7') {
      const escalated = rec.turns.some(t => t.escalated);
      if (!escalated) { flags.push('MISSED ESCALATION: angry customer + defective product should have escalated'); score -= 2; }
    }

    // ── Tami4 taste-after-filter: must NOT say "replace filter" to someone who just replaced it
    if (rec.id === 'S5') {
      const tasteTurn = rec.turns.find(t => /החלפתי.*פילטר|פילטר.*החלפתי/i.test(t.user));
      if (tasteTurn) {
        const bad = /החלף.*סט|החלף.*פילטר|החלפת.*סט|להחליף.*פילטרים/i.test(tasteTurn.bot) &&
                    !/שטוף|שטיפה|להריץ|ברז.*דקות|UV|מנורה/i.test(tasteTurn.bot);
        if (bad) { flags.push('CONTENT BUG: told recently-replaced-filter customer to replace again without flush advice'); score -= 2; }
      }
    }

    score = Math.max(0, Math.min(10, score));
    scores.push({ id: rec.id, score, flags });
  }

  // ── Per-scenario output
  console.log('\n');
  for (let i = 0; i < results.length; i++) {
    const rec = results[i];
    const s = scores[i];
    const bar = '█'.repeat(Math.round(s.score)) + '░'.repeat(10 - Math.round(s.score));
    const label = s.score >= 8.5 ? 'GOOD' : s.score >= 6.5 ? 'ACCEPTABLE' : 'NEEDS WORK';

    console.log(`\n  ${rec.id}. ${rec.title}`);
    console.log(`     Persona : ${rec.persona}`);
    console.log(`     Score   : ${s.score.toFixed(1)}/10  [${bar}]  ${label}`);

    if (s.flags.length === 0) {
      console.log(`     Flags   : none`);
    } else {
      for (const f of s.flags) console.log(`     ⚑  ${f}`);
    }

    // Print the key turns
    for (const t of rec.turns) {
      const preview = t.bot.replace(/\n/g, ' ').slice(0, 180);
      console.log(`\n     › C: "${t.user.slice(0, 60)}"`);
      console.log(`       B: "${preview}"`);
      console.log(`       H: [${t.handler}${t.escalated ? ' / ESC' : ''}]`);
    }
  }

  // ── Summary
  const avg = scores.reduce((a, b) => a + b.score, 0) / scores.length;
  const good = scores.filter(s => s.score >= 8.5).length;
  const acceptable = scores.filter(s => s.score >= 6.5 && s.score < 8.5).length;
  const bad = scores.filter(s => s.score < 6.5).length;
  const allFlags = scores.flatMap(s => s.flags);

  console.log('\n\n' + '═'.repeat(72));
  console.log('  OVERALL SUMMARY');
  console.log('═'.repeat(72));
  console.log(`  Average score : ${avg.toFixed(2)} / 10`);
  console.log(`  Good (≥8.5)   : ${good}/10`);
  console.log(`  Acceptable    : ${acceptable}/10`);
  console.log(`  Needs work    : ${bad}/10`);
  console.log(`  Total flags   : ${allFlags.length}`);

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
