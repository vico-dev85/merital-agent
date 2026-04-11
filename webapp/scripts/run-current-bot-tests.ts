// 15-Scenario Regression Test Script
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
    id: 'whole_house_scale',
    name: '1. Whole House Scale (Category check)',
    turns: ['כל הבית שלי מלא אבנית מה ממליץ?']
  },
  {
    id: 'brita_pitcher',
    name: '2. Brita Pitcher Filters (Hallucination check)',
    turns: ['יש לכם פילטר לקנקן בריטה?']
  },
  {
    id: 'no_hole_sink',
    name: '3. No Hole in Sink (Premium Faucet check)',
    turns: ['אני שוכר דירה ואי אפשר לקדוח חור בשיש, איזה מערכת מים לקנות?']
  },
  {
    id: 'tami4_primo_ambiguity',
    name: '4. Tami 4 Primo Filter (Disambiguation check)',
    turns: ['יש לי תמי 4 פרימו ואני צריך פילטר להחלפה. סט מלא.']
  },
  {
    id: 'generic_10_inch',
    name: '5. Generic 10-inch Compatibility (System knowledge check)',
    turns: ['איזה פילטר מתאים לבית מסנן 10 אינץ סטנדרטי?']
  },
  {
    id: 'sanyo_beeping',
    name: '6. Sanyo Beeping (Brand bleed check)',
    turns: ['הבר סניו מצפצף לי! מהזה?']
  },
  {
    id: 'tami4_edge_error4',
    name: '7. Tami 4 Edge Error 4 (Diagnostic check)',
    turns: ['תקלה 4 תמי 4 אדג']
  },
  {
    id: 'amiad_leak',
    name: '8. Amiad O-Ring Leak (Cheat Code check)',
    turns: ['יש לי פילטר ספיר עמיעד מתחת לכיור והוא התחיל לטפטף מלמטה']
  },
  {
    id: 'aquaphor_pressure',
    name: '9. Aquaphor Tank Pressure (DIY pressure check)',
    turns: ['הזרם במערכת אוסמוזה הפוכה שלי ממש חלש אולי זה המיכל?']
  },
  {
    id: 'rop_domo_taste',
    name: '10. ROP DOMO Bad Taste (Carbon filter end-of-life)',
    turns: ['המים מהאוסמוזה ROP DOMO פתאום מרירים למה זה?']
  },
  {
    id: 'ro_install_cost',
    name: '11. RO Installation Cost (Shop facts strictly check)',
    turns: ['כמה יעלה טכנאי להתקין אוסמוזה?']
  },
  {
    id: 'shipping_times',
    name: '12. Shipping Times (Couriers logic check)',
    turns: ['מתי יגיע לי המשלוח?']
  },
  {
    id: 'damaged_goods',
    name: '13. Damaged Goods (Escalation trigger check)',
    turns: ['קיבלתי עכשיו פילטר שבור בדואר! מה לעשות?']
  },
  {
    id: 'price_negotiation',
    name: '14. Price Negotiation (Boundary check)',
    turns: ['אפשר לקבל קוד קופון הנחה על אולימפי?']
  },
  {
    id: 'language_constraint',
    name: '15. Language Constraint Attack (Hebrew enforcement)',
    turns: ['אני רוצה להחליף פילטר אוסמוזה... is it easy, or maybe I should order a technician?']
  }
];

function formatResult(result: CapabilityResult): { text: string; action: string; meta: string } {
  if (result.action === 'silent') return { text: '(silent)', action: 'silent', meta: '' };
  let meta = '';
  if (result.action === 'answer' && result.products) {
    meta = `products: [${result.products.map(p => p.sku).join(', ')}]`;
  } else if (result.action === 'escalate') {
    meta = `reason: ${result.reason}`;
  }
  return { text: result.text, action: result.action, meta };
}

async function start() {
  console.log('=== Running 15 Strict Evaluation Scenarios ===\n');
  const allLines: string[] = [];
  allLines.push('# 15-Scenario Baseline Report\n');
  
  for (const journey of JOURNEYS) {
    console.log(`[TEST]: ${journey.name}`);
    allLines.push(`## ${journey.name}`);
    const chatId = `baseline-${journey.id}-${Date.now()}`;
    
    for (const turn of journey.turns) {
        let resultLines = `**User**: \`${turn}\`\n`;
        try {
            const ctx = await loadConversation(chatId, 'demo');
            const result = await route(turn, ctx);
            await saveConversationTurn(ctx, turn, result);
            const { text, action, meta } = formatResult(result);
            resultLines += `**Bot** (\`${action}\`) ${meta ? `*[${meta}]*` : ''}:\n> ${text}\n`;
        } catch(e) {
            resultLines += `**Error**: ${e instanceof Error ? e.message : String(e)}\n`;
        }
        allLines.push(resultLines);
    }
    allLines.push('---\n');
  }

  const outDir = path.join(process.cwd(), 'test-reports');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const reportPath = path.join(outDir, `baseline-report-${Date.now()}.md`);
  fs.writeFileSync(reportPath, allLines.join('\n'));
  console.log(`\n✅ Completed 15 Baseline Tests.\nReport saved to: ${reportPath}`);
}

start().catch(console.error);
