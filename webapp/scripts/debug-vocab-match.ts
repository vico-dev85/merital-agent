import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { getTenantConfig } from '../lib/agents/core/tenant-registry';
import { normalizeHebrew } from '../lib/rag/hebrew-normalize';

const config = getTenantConfig('merital');
const aliases = config.knowledgeBase.vocabulary.aliases;
console.log('Total aliases:', Object.keys(aliases).length);

const queries = [
  'כל הבית שלי מלא אבנית, מה אפשר לעשות?',
  'אני בדירה שכורה ולא יכול לקדוח בשיש, יש לכם פתרון?',
];

for (const q of queries) {
  const norm = normalizeHebrew(q);
  console.log('\nQUERY:', q);
  console.log('NORM:', norm);
  const sorted = Object.entries(aliases)
    .map(([phrase, alias]) => ({
      phrase,
      alias,
      tokens: normalizeHebrew(phrase).split(/\s+/).filter(Boolean),
    }))
    .sort((a, b) => b.tokens.length - a.tokens.length);

  let matched = false;
  for (const { phrase, alias, tokens } of sorted) {
    if (tokens.length === 0) continue;
    const all = tokens.every((t) => norm.includes(t));
    if (all) {
      console.log('MATCH:', phrase, '(tokens:', tokens.length, ')');
      console.log('  canonical:', alias.canonical);
      console.log('  category:', alias.category);
      matched = true;
      break;
    }
  }
  if (!matched) console.log('NO MATCH');
}
