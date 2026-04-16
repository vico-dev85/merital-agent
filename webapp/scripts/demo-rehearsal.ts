import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

type DemoFlow = {
  id: string;
  name: string;
  turns: string[];
};

const FLOWS: DemoFlow[] = [
  // Flow 1: Mini bar purchase
  {
    id: 'demo-minibar',
    name: 'Mini Bar Purchase',
    turns: [
      'היי אני מחפש מיני בר במחיר טוב',
      'כמה זה עולה?',
      'יש משלוח?',
    ],
  },
  // Flow 2: Tami4 filter replacement
  {
    id: 'demo-tami4',
    name: 'Tami4 Filter Replacement',
    turns: [
      'יש לי תמי 4 וצריך להחליף פילטרים',
      'יש משהו יותר זול בלי מנורה?',
      'מעולה, תן לי קישור',
    ],
  },
  // Flow 3: Whole-house scale
  {
    id: 'demo-scale',
    name: 'Whole-House Scale',
    turns: [
      'יש לי אבנית בכל הבית, מה אפשר לעשות?',
      'משהו לא יקר מדי',
    ],
  },
  // Flow 4 (optional): Vague opener → greeting → product
  {
    id: 'demo-greeting',
    name: 'Greeting → Product Flow',
    turns: [
      'שלום',
      // After greeting, customer picks product
      'מחפש מערכת טיהור מים לדירה',
    ],
  },
];

function formatForWhatsApp(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '*$1*')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1:\n$2')
    .replace(/\[\[PRODUCT:[^\]]+\]\]/g, '')
    .replace(/^#{1,3}\s*/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function rehearseFlow(flow: DemoFlow): Promise<string[]> {
  const chatId = `demo-rehearsal-${flow.id}-${Date.now()}`;
  const lines: string[] = [];
  lines.push(`\n${'='.repeat(60)}`);
  lines.push(`FLOW: ${flow.name}`);
  lines.push('='.repeat(60));

  for (let i = 0; i < flow.turns.length; i++) {
    const msg = flow.turns[i];
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx);
    await saveConversationTurn(ctx, msg, result);

    const text = result.action === 'silent' ? '(silent)' : result.text;
    const formatted = formatForWhatsApp(text);
    const products = result.action === 'answer' && result.products
      ? result.products.map((p: any) => `${p.sku}`).join(', ') : '';

    lines.push(`\n👤 USER: ${msg}`);
    lines.push(`🤖 BOT: ${formatted.slice(0, 500)}`);
    if (products) lines.push(`📦 CARDS: ${products}`);

    // Quality checks
    const issues: string[] = [];
    if (formatted.length > 600) issues.push('⚠ LONG (>600 chars)');
    if (/\[\[/.test(formatted)) issues.push('⚠ RAW TOKEN VISIBLE');
    if (/undefined|null|NaN/.test(formatted)) issues.push('⚠ CODE LEAK');
    if (/₩/.test(formatted)) issues.push('⚠ WRONG CURRENCY SYMBOL');
    if (/\*\*/.test(formatted)) issues.push('⚠ UNFORMATTED MARKDOWN');
    if (formatted.split('\n').length > 15) issues.push('⚠ TOO MANY LINES');
    if (issues.length > 0) lines.push(`🚨 ISSUES: ${issues.join(', ')}`);
  }

  return lines;
}

async function main() {
  console.log('=== DEMO REHEARSAL ===\n');
  const allLines: string[] = [];

  for (const flow of FLOWS) {
    console.log(`Rehearsing: ${flow.name}`);
    const lines = await rehearseFlow(flow);
    allLines.push(...lines);
    lines.forEach(l => console.log(l));
  }

  const outPath = path.join(process.cwd(), 'test-reports', `demo-rehearsal-${Date.now()}.md`);
  fs.writeFileSync(outPath, allLines.join('\n'));
  console.log(`\n\nReport: ${outPath}`);
}

main().catch(console.error);
