import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { classifyIntent } from '../lib/agents/core/intent-classifier';
import type { ConversationTurn } from '../lib/agents/core/types';

// Simulate a conversation where the bot has already committed to a product
// with a ₪price. New customer message arrives — must NOT get hijacked into
// product_followup just because the previous turn had a price.
const HIST_WITH_PRICE: ConversationTurn[] = [
  { role: 'user', content: 'אני מחפש מיני בר' },
  { role: 'assistant', content: 'אולימפיק מיני בר 3 ברזים ב-₪1199. רוצה קישור?' },
];

type Case = { msg: string; expect: string; note: string };

const CASES: Case[] = [
  // Genuine follow-ups — should be product_followup (the affirm/link patterns)
  { msg: 'אני צריך רק את זה', expect: 'product_followup', note: 'affirm in lane' },
  { msg: 'כן תן לי', expect: 'product_followup', note: 'affirm in lane' },
  { msg: 'תשלח לי קישור', expect: 'product_followup', note: 'link in lane' },

  // SHIPPING / POLICY — should be policy even when in a product lane
  { msg: 'כמה עולה משלוח?', expect: 'policy', note: 'shipping in product lane (the bug)' },
  { msg: 'יש משלוח חינם?', expect: 'policy', note: 'shipping in product lane' },
  { msg: 'כמה עולה התקנה?', expect: 'policy', note: 'tech pricing in product lane' },
  { msg: 'מה האחריות?', expect: 'policy', note: 'warranty in product lane' },
  { msg: 'אתם עושים משלוחים לירוחם?', expect: 'policy', note: 'delivery area in product lane' },

  // Conceptual — should be policy even in lane
  { msg: 'מה זה אוסמוזה?', expect: 'policy', note: 'conceptual in lane' },
  { msg: 'כל כמה זמן צריך להחליף פילטר?', expect: 'policy', note: 'lifecycle in lane' },
];

async function main() {
  let pass = 0, fail = 0;
  for (const c of CASES) {
    const r = await classifyIntent(c.msg, HIST_WITH_PRICE);
    const ok = r.intent === c.expect;
    if (ok) pass++; else fail++;
    console.log(`${ok ? '✓' : '✗'} [${r.fromLLM ? 'llm' : 'rule'}] ${r.intent.padEnd(16)} (${c.note}) — "${c.msg}"`);
    if (!ok) console.log(`    expected: ${c.expect}`);
  }
  console.log(`\n${pass}/${pass + fail} passed`);
  process.exit(fail > 0 ? 1 : 0);
}
main().catch(console.error);
