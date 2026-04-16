// Smoke-test the followup-handler patterns against real Hebrew phrases.
const LINK_REQUEST = new RegExp([
  '(?:שלח|תשלח|תן|אפשר|תראה|רוצה|איפה|מה\\s*ה)\\s*(?:לי\\s*)?(?:את\\s*)?ה?(?:קישור|לינק|כתובת)',
  '^\\s*(?:לינק|קישור)\\s*\\??\\s*$',
  '^(?:תשלח|שלח)\\s+(?:לי\\s+)?(?:את\\s+)?(?:זה|זאת|הזה)\\s*$',
  '^(?:תשלח|שלח)\\s+לי\\s*$',
  '(?:תזמין|הזמן)\\s*לי',
].join('|'), 'i');
const PRICE_ASK = /^(?:כמה(?:\s*זה)?|המחיר|מחיר|כמה\s*עולה)\s*\??$|כמה\s*(?:זה|זה\s*עולה|עולה)/i;
const STOCK_CHECK = /יש\s*(?:את\s*זה\s*)?ב?מלאי|במלאי\s*\?|זמין/i;
const BUDGET_DOWN = /(?:יותר|משהו)\s*זול|זול(?:ה)?\s*יותר|הכי\s*זול|זול\s*ביותר|פחות\s*יקר|לא\s*(?:כל\s*כך\s*)?יקר|לא\s+\S+\s+להגזים|לא\s*להגזים|להוזיל|(?:פשוט|טוב)?\s*וזול|זול\s*וטוב|במחיר\s*נמוך|זול\s*שאפשר/i;
const BUDGET_UP = /(?:יותר|משהו)\s*יקר|יקר\s*יותר|טוב\s*יותר|איכותי\s*יותר|פרימיום|הכי\s*טוב/i;
const AFFIRM = /^(?:כן|אוקיי|אוקי|ok|אישור|בטח|בסדר|סבבה|תן\s*לי|אני\s*רוצה|אני\s*צריך|מתאים|זה\s*מתאים|זה\s*טוב|זה\s*מצוין|מושלם|תזמין|נשמע\s*טוב|אם\s*זה\s*מדויק|מה\s*(?:עוד|נשאר|(?:צריך\s*)?להחליף)|אז\s*מה)/i;
const ELABORATE = /תספר\s*לי\s*(?:עוד)?|ספר\s*לי|עוד\s*פרטים|מה\s*מיוחד|מה\s*(?:כל\s*כך\s*)?(?:טוב|יוצא\s*דופן)|למה\s*(?:דווקא|זה\s*(?:טוב|עדיף|שווה))|תרחיב|יותר\s*פרטים|מה\s*זה\s*עושה/i;

const cases: Array<[string, string | null]> = [
  ['תשלח לי קישור', 'link'],
  ['אפשר את הקישור?', 'link'],
  ['תן לי לינק', 'link'],
  ['לינק?', 'link'],
  ['כמה זה עולה?', 'price'],
  ['כמה זה?', 'price'],
  ['המחיר?', 'price'],
  ['יש במלאי?', 'stock'],
  ['זמין?', 'stock'],
  ['תן לי משהו זול וטוב', 'budget_down'],
  ['יותר זול', 'budget_down'],
  ['לא צריך להגזים במחיר', 'budget_down'],
  ['לא להגזים במחיר', 'budget_down'],
  ['פחות יקר', 'budget_down'],
  ['משהו לא יקר', 'budget_down'],
  ['משהו יותר יקר', 'budget_up'],
  ['הכי טוב', 'budget_up'],
  ['פרימיום', 'budget_up'],
  ['לא זוכר בדיוק מה', null],
  ['מה בדרך כלל צריך?', null],
  ['אני צריך רק את מה שנשאר', 'affirm'],
  ['כן', 'affirm'],
  ['אוקיי תן לי', 'affirm'],
  ['אני רוצה את זה', 'affirm'],
  ['זה מתאים', 'affirm'],
  // New cases from real traffic audit
  ['שלח לי את זה', 'link'],
  ['תשלח לי', 'link'],
  ['שלח את זה', 'link'],
  ['מה הכי פשוט וזול?', 'budget_down'],
  ['הכי זול שאפשר', 'budget_down'],
  ['אם זה מדויק תשלח', 'affirm'],
  // Elaboration patterns
  ['תספר לי עוד עליו', 'elaborate'],
  ['ספר לי יותר', 'elaborate'],
  ['מה מיוחד בזה?', 'elaborate'],
  ['למה דווקא זה?', 'elaborate'],
  ['יותר פרטים בבקשה', 'elaborate'],
];

function match(m: string): string | null {
  if (LINK_REQUEST.test(m)) return 'link';
  if (PRICE_ASK.test(m)) return 'price';
  if (STOCK_CHECK.test(m)) return 'stock';
  if (BUDGET_DOWN.test(m)) return 'budget_down';
  if (BUDGET_UP.test(m)) return 'budget_up';
  if (AFFIRM.test(m.trim())) return 'affirm';
  if (ELABORATE.test(m)) return 'elaborate';
  return null;
}

let pass = 0, fail = 0;
for (const [msg, expected] of cases) {
  const got = match(msg);
  const ok = got === expected;
  if (ok) pass++; else fail++;
  console.log(`${ok ? '✓' : '✗'} "${msg}" → ${got ?? 'null'}${ok ? '' : ` (expected ${expected ?? 'null'})`}`);
}
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail > 0 ? 1 : 0);
