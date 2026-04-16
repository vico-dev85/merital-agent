import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

type DemoFlow = { id: string; name: string; turns: string[] };

const FLOWS: DemoFlow[] = [
  // SAFEST: Tami4 filter (proven strongest flow)
  {
    id: 'safe-tami4',
    name: 'Demo 1: Tami4 Filter',
    turns: [
      'יש לי תמי 4, צריך להחליף פילטרים',
      'יש משהו זול יותר בלי מנורה?',
    ],
  },
  // SAFE: Mini bar (avoid "how much" follow-up)
  {
    id: 'safe-minibar',
    name: 'Demo 2: Mini Bar + Shipping',
    turns: [
      'אני מחפש מיני בר',
      'יש משלוח לתל אביב?',
    ],
  },
  // SAFE: Scale (simpler — 2 turns, budget framing)
  {
    id: 'safe-scale',
    name: 'Demo 3: Scale + Budget',
    turns: [
      'יש לי אבנית בכל הבית, מה עושים?',
      'משהו סטנדרטי, לא יקר מדי',
    ],
  },
  // OPTIONAL: Renter / no-drill
  {
    id: 'safe-renter',
    name: 'Demo 4 (optional): Renter',
    turns: [
      'אני בדירה שכורה ולא יכול לקדוח, יש פתרון?',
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

async function rehearse(flow: DemoFlow) {
  const chatId = `rehearsal-v2-${flow.id}-${Date.now()}`;
  console.log(`\n${'='.repeat(50)}`);
  console.log(`${flow.name}`);
  console.log('='.repeat(50));

  for (const msg of flow.turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx);
    await saveConversationTurn(ctx, msg, result);

    const text = result.action === 'silent' ? '(silent)' : formatForWhatsApp(result.text);
    const products = result.action === 'answer' && result.products
      ? result.products.map((p: any) => p.sku).join(', ') : '';

    console.log(`\n👤 ${msg}`);
    console.log(`🤖 ${text}`);
    if (products) console.log(`📦 ${products}`);

    // Check for issues
    if (/₩/.test(text)) console.log('🚨 WRONG CURRENCY');
    if (/\[\[/.test(text)) console.log('🚨 RAW TOKEN');
    if (text.length > 500) console.log('⚠️ LONG RESPONSE');
  }
}

async function main() {
  for (const flow of FLOWS) await rehearse(flow);
  console.log('\n\nDone.');
}
main().catch(console.error);
