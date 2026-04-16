// Smoke-test the rule-based intent classifier (the fast path).
// Specifically tests the new policy rules added to catch maintenance,
// troubleshooting, and conceptual questions that used to leak to legacy.
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { classifyIntent } from '../lib/agents/core/intent-classifier';

type Case = { msg: string; expect: string; note?: string };

const CASES: Case[] = [
  // Maintenance / lifecycle (new — was leaking)
  { msg: 'כל כמה זמן צריך להחליף פילטר?', expect: 'policy', note: 'lifecycle' },
  { msg: 'מתי צריך להחליף ממברנה?', expect: 'policy', note: 'lifecycle' },
  { msg: 'כמה זמן הפילטר מחזיק?', expect: 'policy', note: 'lifecycle' },
  { msg: 'אורך חיים של מנורת UV?', expect: 'policy', note: 'lifecycle' },

  // Symptoms (new — was leaking to troubleshooting → legacy)
  { msg: 'יש לי מים עכורים, מה הבעיה?', expect: 'policy', note: 'symptom: cloudy' },
  { msg: 'המים מעוננים אחרי הברז', expect: 'policy', note: 'symptom: cloudy' },
  { msg: 'יש ריח כלור חזק במים', expect: 'policy', note: 'symptom: smell' },
  { msg: 'המים עם טעם לוואי', expect: 'policy', note: 'symptom: taste' },
  { msg: 'יש לי לחץ נמוך', expect: 'policy', note: 'symptom: pressure' },
  { msg: 'המערכת דולפת', expect: 'policy', note: 'symptom: leak' },
  { msg: 'אבנית בקומקום', expect: 'policy', note: 'symptom: scale' },

  // Conceptual (new)
  { msg: 'מה זה אוסמוזה?', expect: 'policy', note: 'conceptual' },
  { msg: 'מה ההבדל בין ריכוך לאבנית?', expect: 'policy', note: 'conceptual' },
  { msg: 'איך עובדת מערכת אוסמוזה?', expect: 'policy', note: 'conceptual' },

  // Tami4 error codes (new)
  { msg: 'יש לי קוד שגיאה 4 בתמי', expect: 'policy', note: 'tami4 error code' },

  // Existing policy (sanity)
  { msg: 'מה האחריות על המוצר?', expect: 'policy', note: 'warranty' },
  { msg: 'כמה עולה משלוח לבאר שבע?', expect: 'policy', note: 'shipping' },
  { msg: 'מה שעות הפתיחה?', expect: 'policy', note: 'hours' },
  { msg: 'כמה עולה טכנאי?', expect: 'policy', note: 'tech pricing' },

  // Should NOT be policy — these are buying questions
  { msg: 'אני רוצה מערכת לטיהור מים', expect: 'product_new', note: 'shopping' },
  { msg: 'יש לי אבנית בכל הבית, מה עושים?', expect: 'product_new', note: 'shopping (whole-house scale)' },
  { msg: 'מים לא טעימים, רוצה משהו טעים יותר', expect: 'product_new', note: 'shopping' },
  { msg: 'אני מחפש מיני בר', expect: 'product_new', note: 'shopping' },

  // Guide (must come before tami4 product_new)
  { msg: 'איך מחליפים פילטר בתמי 4? יש מדריך?', expect: 'guide', note: 'guide' },

  // Greeting / escalation
  { msg: 'שלום', expect: 'greeting' },
  { msg: 'אני רוצה לדבר עם נציג', expect: 'escalation' },
];

async function main() {
  let pass = 0, fail = 0;
  const failures: Case[] = [];
  for (const c of CASES) {
    const got = await classifyIntent(c.msg, []);
    const ok = got.intent === c.expect;
    if (ok) pass++; else { fail++; failures.push({ ...c, note: `got ${got.intent} (${got.fromLLM ? 'llm' : 'rule'})` }); }
    const tag = ok ? '✓' : '✗';
    console.log(`${tag} [${got.fromLLM ? 'llm' : 'rule'}] ${c.expect.padEnd(15)} ${c.note ? '('+c.note+')' : ''} — "${c.msg}"`);
  }
  console.log(`\n${pass}/${pass + fail} passed`);
  if (failures.length) {
    console.log('\nFAILURES:');
    for (const f of failures) console.log('  ✗', f.note, '|', f.msg);
  }
  process.exit(fail > 0 ? 1 : 0);
}
main().catch(console.error);
