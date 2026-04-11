// Simulation script to run diverse journeys for insights analysis
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import type { CapabilityResult } from '../lib/capabilities/types';

type Journey = { id: string; name: string; turns: string[] };

const JOURNEYS: Journey[] = [
  {
    id: 'buy_undersink',
    name: 'Buying Under-sink System',
    turns: [
      'שלום, אני מחפש מערכת טיהור מים לשים מתחת לכיור',
      'מה ההבדל בין מערכת 2 שלבים ל-4 שלבים?',
      'האם אפשר להתקין לבד?'
    ],
  },
  {
    id: 'tami4_edge_uv',
    name: 'Tami 4 Edge UV Lamp',
    turns: [
      'המכשיר תמי 4 אדג שלי אומר שצריך להחליף נורה',
      'אוקיי, יש לכם את הנורה הזו? כמה עולה?',
      'שלח לי קישור בבקשה'
    ],
  },
  {
    id: 'rop_domo_taste',
    name: 'ROP DOMO bad taste',
    turns: [
      'יש לי מערכת ROP DOMO 500 והמים קצת מרירים לאחרונה',
      'איך אני יודע איזה פילטר בדיוק צריך להחליף מתוך הסט?',
    ],
  },
  {
    id: 'limescale_whole_house',
    name: 'Whole house scale',
    turns: [
      'כל הבית שלי מלא אבנית, בקומקום ובמקלחת',
      'זה דורש תחזוקה? כמה עולה התקנה?',
      'האם זה באמת מונע 100% מהאבנית?'
    ],
  },
  {
    id: 'amiad_leak',
    name: 'Amiad Filter Leaking',
    turns: [
      'יש לי ספיר עמיעד מתחת לכיור וזה מטפטף מהתחתית',
      'צריך לקנות פילטר חדש?',
    ],
  },
  {
    id: 'sanyo_beep',
    name: 'Sanyo bar beeping',
    turns: [
      'הבר סניו שלי מצפצף כל הזמן, מה עושים?',
      'זה מסובך להחליף את זה?'
    ],
  },
  {
    id: 'policy_shipping',
    name: 'Shipping and Warranty',
    turns: [
      'תוך כמה זמן מגיע משלוח?',
      'ומה אם אני פותח את הקופסה וזה פגום? אפשר להחזיר?'
    ],
  },
  {
    id: 'new_apartment',
    name: 'New Apartment Advice',
    turns: [
      'אני נכנס לדירה חדשה מקבלן שבוע הבא, איזה מערכת מים הכי מומלצת?',
      'הקבלן לא עשה הכנה לברז נוסף בשיש, יש פתרון לזה?'
    ],
  },
  {
    id: 'brita_pitcher',
    name: 'Brita Pitcher Filters',
    turns: [
      'יש לכם פילטרים לקנקן מים של בריטה רגיל?',
    ],
  },
  {
    id: 'aquaphor_tank_pressure',
    name: 'Aquaphor Tank Pressure',
    turns: [
      'הזרם במערכת אוסמוזה הפוכה שלי ממש ממש חלש',
      'איך אני יכול לבדוק אם זה המיכל או הפילטרים?'
    ],
  }
];

function formatResult(result: CapabilityResult): { text: string; action: string; meta: string } {
  if (result.action === 'silent') return { text: '(silent)', action: 'silent', meta: '' };
  const text = result.text;
  const action = result.action;
  let meta = '';
  if (result.action === 'answer' && result.products) {
    meta = `products: [${result.products.map((p) => p.sku).join(', ')}]`;
  } else if (result.action === 'escalate') {
    meta = `reason: ${result.reason}`;
  }
  return { text, action, meta };
}

async function start() {
  console.log('=== Running Simulated Journeys ===\n');
  const allLines: string[] = [];
  
  for (const journey of JOURNEYS) {
    console.log(`Running: ${journey.name}`);
    allLines.push(`## Journey: ${journey.name}`);
    const chatId = `sim-${journey.id}-${Date.now()}`;
    
    for (let i = 0; i < journey.turns.length; i++) {
        const turn = journey.turns[i];
        let resultLines = `**User**: ${turn}\n`;
        try {
            const ctx = await loadConversation(chatId, 'demo');
            const result = await route(turn, ctx);
            await saveConversationTurn(ctx, turn, result);
            const { text, action, meta } = formatResult(result);
            resultLines += `**Bot** (${action}) [${meta}]: ${text}\n`;
        } catch(e) {
            resultLines += `**Error**: ${e instanceof Error ? e.message : String(e)}\n`;
        }
        allLines.push(resultLines);
    }
    allLines.push('---\n');
  }

  const reportPath = path.join(process.cwd(), 'test-reports', `sim-insights-${Date.now()}.md`);
  fs.writeFileSync(reportPath, allLines.join('\n'));
  console.log(`\nReport saved to: ${reportPath}`);
}

start().catch(console.error);
