import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { classifyIntent } from '../lib/agents/core/intent-classifier';

const cases = [
  'מתי צריך להחליף ממברנה?',
  'כל כמה זמן צריך להחליף את הפילטרים בתמי 4?',
  'אורך חיים של מנורת UV',
  'מים עכורים, מה הסיבה?',
  'מה זה אוסמוזה הפוכה?',
  'יש לי לחץ נמוך, מה לעשות?',
];

async function main() {
  for (const m of cases) {
    const r = await classifyIntent(m, []);
    console.log(`${r.intent.padEnd(15)} (${r.fromLLM ? 'llm' : 'rule'}) — ${m}`);
  }
}
main().catch(console.error);
