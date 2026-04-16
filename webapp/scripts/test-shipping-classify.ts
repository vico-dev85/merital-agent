import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { classifyIntent } from '../lib/agents/core/intent-classifier';

const tests = [
  'אתם עושים משלוחים לירוחם?',
  'משלוח חינם מעל 249?',
  'יש לכם משלוח עד הבית?',
  'כמה עולה התקנה?',
  'יש מדריך להחלפת פילטרים בנוגה?',
];

async function main() {
  for (const m of tests) {
    const r = await classifyIntent(m, []);
    console.log(`${r.intent.padEnd(16)} (${r.fromLLM ? 'llm' : 'rule'}, ${r.latencyMs}ms) — ${m}`);
  }
}
main().catch(console.error);
