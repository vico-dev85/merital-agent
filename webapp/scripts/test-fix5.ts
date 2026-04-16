import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { classifyIntent } from '../lib/agents/core/intent-classifier';
import { isTami4TasteAfterFilter } from '../lib/agents/core/handlers/product-new-handler';

async function run() {
  let pass = 0; let fail = 0;

  // ── Part A: Intent classifier intercept ──────────────────────────────
  const intentCases: Array<{ msg: string; history?: Array<{role:'user'|'assistant';content:string}>; want: string }> = [
    // C12 exact message — noun "שינוי פילטר"
    { msg: 'יש לי תמי 4 פמילי, שינוי פילטר לפני 3 ימים אבל טעם המים עדיין לא טוב', want: 'product_new' },
    // Noun: after filter replacement
    { msg: 'אחרי החלפת הפילטר בתמי 4 עדיין יש ריח כלור', want: 'product_new' },
    // Noun: I did a filter replacement
    { msg: 'עשיתי החלפת פילטר לתמי 4 ועדיין טעם רע', want: 'product_new' },
    // Tami4 context in history only + taste complaint
    {
      msg: 'עדיין יש טעם רע במים',
      history: [
        { role: 'user', content: 'יש לי תמי 4 פמילי' },
        { role: 'assistant', content: 'איזה פילטר להחליף?' },
        { role: 'user', content: 'שינוי פילטר לפני 3 ימים' },
      ],
      want: 'product_new',
    },
    // Tami4 + taste, NO filter replacement → policy is correct (generic taste complaint)
    { msg: 'יש לי תמי 4 ויש לי טעם רע במים', want: 'policy' },
    // Must NOT intercept: taste without Tami4
    { msg: 'יש טעם רע במים', want: 'policy' },
    // Must NOT break: regular Tami4 filter shopping
    { msg: 'צריך פילטר לתמי 4 פמילי', want: 'product_new' },
  ];

  for (const c of intentCases) {
    const r = await classifyIntent(c.msg, c.history ?? []);
    const ok = r.intent === c.want;
    if (ok) pass++; else fail++;
    console.log(`${ok ? '✓' : '✗'} [intent] ${c.msg.slice(0, 55)} → ${r.intent} (want ${c.want})`);
  }

  // ── Part B: FILTER_REPLACED_RE broadening ────────────────────────────
  const FILTER_RE = /(?:החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)|אחרי\s+(?:ה?)החלפ(?:ת|ה)\s+(?:ה?)|שינוי\s+(?:ה?)|החלפה\s+(?:של\s+(?:ה?))?|עשיתי\s+החלפ(?:ת|ה)\s+(?:ה?)|הוחלף\s+(?:ה?))(?:פילטר|מסנן|סנן)/i;

  const regexCases: Array<{ text: string; want: boolean }> = [
    { text: 'שינוי פילטר לפני 3 ימים', want: true },
    { text: 'אחרי החלפת הפילטר עדיין טעם', want: true },
    { text: 'עשיתי החלפת מסנן', want: true },
    { text: 'הוחלף הפילטר לפני שבוע', want: true },
    { text: 'החלפה של הפילטר', want: true },
    { text: 'החלפתי פילטר', want: true },          // original — must still match
    { text: 'החלפתי כבר את הפילטר', want: true },  // original with "כבר"
    { text: 'צריך פילטר', want: false },            // no replacement — must NOT match
    { text: 'יש לי תמי 4 עם טעם רע', want: false }, // no filter mention — must NOT match
  ];

  for (const c of regexCases) {
    const got = FILTER_RE.test(c.text);
    const ok = got === c.want;
    if (ok) pass++; else fail++;
    console.log(`${ok ? '✓' : '✗'} [regex] "${c.text}" → ${got} (want ${c.want})`);
  }

  // ── Part C: isTami4TasteAfterFilter with noun forms ───────────────────
  const funcCases: Array<{ msg: string; history: Array<{role:'user'|'assistant';content:string}>; want: boolean }> = [
    {
      msg: 'שינוי פילטר לפני 3 ימים אבל טעם המים עדיין לא טוב',
      history: [{ role: 'user', content: 'יש לי תמי 4 פמילי' }],
      want: true,
    },
    {
      msg: 'אחרי החלפת הפילטר עדיין יש ריח כלור',
      history: [{ role: 'user', content: 'תמי 4 שלי' }],
      want: true,
    },
    {
      msg: 'החלפתי פילטר בתמי 4 ועדיין טעם רע', // original case — must still work
      history: [],
      want: true,
    },
    {
      msg: 'צריך פילטר לתמי 4', // no taste complaint
      history: [],
      want: false,
    },
    {
      msg: 'שינוי פילטר לפני 3 ימים אבל טעם המים עדיין לא טוב', // no Tami4 anywhere
      history: [],
      want: false,
    },
  ];

  for (const c of funcCases) {
    const got = isTami4TasteAfterFilter(c.msg, c.history);
    const ok = got === c.want;
    if (ok) pass++; else fail++;
    console.log(`${ok ? '✓' : '✗'} [func]  "${c.msg.slice(0, 55)}" → ${got} (want ${c.want})`);
  }

  console.log(`\n${pass + fail} checks — ${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

run().catch(console.error);
