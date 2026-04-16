import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { classifyIntent } from '../lib/agents/core/intent-classifier';

const cases = [
  'אני רוצה לדבר עם נציג',
  'אפשר נציג?',
  'תעביר לנציג',
  'מבקש בן אדם אמיתי',
  'אני צריך לדבר עם מישהו אמיתי',
  'human please',
  'נציג', // single word
  'תן לי נציג שירות',
];

async function main() {
  for (const m of cases) {
    const r = await classifyIntent(m, []);
    console.log(`${r.intent.padEnd(15)} (${r.fromLLM ? 'llm' : 'rule'}) — ${m}`);
  }
}
main().catch(console.error);
