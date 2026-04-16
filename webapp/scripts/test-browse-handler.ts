import { lookupBrowse } from '../lib/agents/core/handlers/browse-handler';

type Case = { msg: string; expect: string | null; note: string };

const CASES: Case[] = [
  { msg: 'תראה לי את המיני ברים שלכם', expect: 'mini_bar', note: 'show mini bars' },
  { msg: 'מה יש לכם במיני בר?', expect: 'mini_bar', note: 'what mini bars' },
  { msg: 'מיני בר', expect: 'mini_bar', note: 'one word' },
  { msg: 'אני רוצה לראות מיני בר תת-כיורי', expect: 'mini_bar_undersink', note: 'undersink' },
  { msg: 'תראה לי אוסמוזה', expect: 'ro_systems', note: 'show RO' },
  { msg: 'אוסמוזה?', expect: 'ro_systems', note: 'one word RO' },
  { msg: 'איזה מערכות סינון יש לכם', expect: 'undersink_filtration', note: 'show undersink' },
  { msg: 'מה יש לכם נגד אבנית', expect: 'anti_scale', note: 'show anti-scale' },
  { msg: 'תראה לי פילטרים לתמי 4', expect: 'tami4_filters', note: 'show tami4 filters' },
  { msg: 'יש לכם חבילה מלאה?', expect: 'combo_packages', note: 'combo' },
  // Should NOT match — these are not browse intent
  { msg: 'אני רוצה מיני בר', expect: null, note: 'shopping intent (product_new), not browse' },
  { msg: 'כמה עולה משלוח?', expect: null, note: 'policy, not browse' },
  { msg: 'איך מתקינים מיני בר?', expect: null, note: 'guide, not browse' },
];

let pass = 0, fail = 0;
for (const c of CASES) {
  const got = lookupBrowse(c.msg);
  const ok = (got?.id ?? null) === c.expect;
  if (ok) pass++; else fail++;
  console.log(`${ok ? '✓' : '✗'} "${c.msg}" → ${got?.id ?? 'null'}${ok ? '' : ` (expected ${c.expect})`}`);
}
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail > 0 ? 1 : 0);
