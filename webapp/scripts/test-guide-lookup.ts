// Smoke-test the guide handler against real Hebrew customer phrases.
// MUST_MATCH cases require an exact-id match. NO_MATCH cases require null
// (so the handler returns the honest fallback).
import { lookupGuide } from '../lib/agents/core/handlers/guide-handler';
import type { ConversationTurn } from '../lib/agents/core/types';

type Case = { msg: string; expect: string | null; history?: ConversationTurn[] };

const MATCHES: Case[] = [
  { msg: 'איך מתקינים תמי 4?', expect: 'tami4_install_self' },
  { msg: 'איך מחליפים פילטר חלופי לתמי 4? יש מדריך?', expect: 'tami4_replace_filter' },
  { msg: 'יש לכם וידאו או הסבר להתקנת פילטר לתמי 4?', expect: 'tami4_replace_filter' },
  { msg: 'איך מחליפים פילטר בתמי 4', expect: 'tami4_replace_filter' },
  { msg: 'איך מחליפים מנורה בתמי 4', expect: 'tami4_replace_lamp' },
  { msg: 'יש מדריך להחלפת נורת UV בתמי 4?', expect: 'tami4_replace_lamp' },
  { msg: 'קוד שגיאה בתמי 4', expect: 'tami4_error_codes' },
  { msg: 'איך מתקינים מיני בר?', expect: 'mini_bar_install' },
  { msg: 'החלפת פילטר במיני בר', expect: 'mini_bar_replace_filter' },
  { msg: 'איך מתקינים אוסמוזה הפוכה?', expect: 'ro_install_generic' },
  { msg: 'החלפת פילטר אוסמוזה', expect: 'ro_replace_filter_generic' },
  { msg: 'זרם חלש באוסמוזה', expect: 'ro_troubleshoot_low_flow' },
  { msg: 'יש לי Aquaphor Morion, איך מתקינים?', expect: 'aquaphor_morion_install' },
  { msg: 'OSMO Pro פילטר', expect: 'aquaphor_osmo_pro_replace_filter' },
  { msg: 'M9 איך מתקינים', expect: 'microfilter_m9_install' },
  { msg: 'עמיעד דולפת', expect: 'amiad_replace_gasket' },
  { msg: 'החלפת פילטר אבנית בכניסה לבית', expect: 'scale_entry_replace_filter' },
];

const NO_MATCHES: Case[] = [
  { msg: 'יש מדריך להתקנת מקרר?', expect: null },
  { msg: 'איך מתקינים פילטר למקרר LG?', expect: null },
  { msg: 'יש לכם מדריך כלשהו?', expect: null },
  { msg: 'מדריך להתקנת מערכת UV נפרדת', expect: null },
  { msg: 'איך מנקים מערכת קפה?', expect: null },
  // The user has a problem but their product isn't in our guide map
  { msg: 'יש לי בעיה עם מסנן Brita', expect: null },
];

let pass = 0, fail = 0;
console.log('=== SHOULD MATCH ===');
for (const c of MATCHES) {
  const got = lookupGuide(c.msg, c.history ?? []);
  const ok = got?.id === c.expect;
  if (ok) pass++; else fail++;
  console.log(`${ok ? '✓' : '✗'} "${c.msg}" → ${got?.id ?? 'null'}${ok ? '' : ` (expected ${c.expect})`}`);
}
console.log('\n=== SHOULD NOT MATCH (honest fallback) ===');
for (const c of NO_MATCHES) {
  const got = lookupGuide(c.msg, c.history ?? []);
  const ok = got === null;
  if (ok) pass++; else fail++;
  console.log(`${ok ? '✓' : '✗'} "${c.msg}" → ${got?.id ?? 'null'}${ok ? '' : ` (expected null but got ${got?.id})`}`);
}

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail > 0 ? 1 : 0);
