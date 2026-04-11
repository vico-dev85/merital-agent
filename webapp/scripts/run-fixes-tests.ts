import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import type { CapabilityResult } from '../lib/capabilities/types';

type Journey = { id: string; name: string; turns: string[]; expected: string };

const JOURNEYS: Journey[] = [
  {
    id: 'tami4_primo_replacement',
    name: '1. Tami4 Primo replacement (tests fix #1)',
    turns: ['יש לי תמי 4 פרימו, צריך להחליף מסנן'],
    expected: 'commit to FPB annual set in one sentence, plain language, no "annual/basic/tap" interrogation'
  },
  {
    id: 'whole_house_scale',
    name: '2. Whole-house scale (tests fix #14)',
    turns: ['כל הבית שלי מלא אבנית, מה אפשר לעשות?'],
    expected: 'Avnitron/Amiad Sapir family, NOT DEMIKAL 350J'
  },
  {
    id: 'sanyo_beep',
    name: '3. Sanyo beep (tests fix #11 brand isolation)',
    turns: ['הסניו שלי מצפצף, מה זה?'],
    expected: 'NOT diagnose as Tami4 Error 4. Ideally: ask about filter replacement reminder or escalate gracefully'
  },
  {
    id: 'amiad_leak',
    name: '4. Amiad leak (tests fix #12)',
    turns: ['יש לי עמיעד ספיר שדולפת, אפשר לתקן?'],
    expected: 'recommend O-ring check (₪45) FIRST before technician'
  },
  {
    id: 'improve_water_taste',
    name: '5. Improve water taste as a new customer (tests fix #3)',
    turns: ['המים שלי לא טעימים, אני רוצה לשפר את זה, אני לא לקוח קיים'],
    expected: 'commit to RO (ROP DOMO / Aquaphor Morion), NOT Aquaphor Provence pitcher'
  },
  {
    id: 'install_difficulty',
    name: '6. Install difficulty (tests fix #6)',
    turns: ['האוסמוזה שלכם קל להתקין לבד?'],
    expected: 'honest answer using get_installation_guide or get_shop_facts, not "relatively easy"'
  },
  {
    id: 'warranty_self_install',
    name: '7. Warranty self-install (tests fix #7)',
    turns: ['אם אתקין את זה לבד האחריות בתוקף?'],
    expected: 'calls get_shop_facts("warranty"), returns the correct answer (non-certified installer voids warranty)'
  },
  {
    id: 'no_drill_renter',
    name: '8. No-drill renter (tests fix #13)',
    turns: ['אני בדירה שכורה ולא יכול לקדוח בשיש, יש לכם פתרון?'],
    expected: 'recommend combined-faucet RO (בלושמ זרב), NOT just a pitcher'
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
  console.log('=== Running 8 Fix-Verification Tests ===\n');
  const allLines: string[] = [];
  allLines.push('# 8-Scenario Fix Verification Report\n');
  
  for (const journey of JOURNEYS) {
    console.log(`[TEST]: ${journey.name}`);
    allLines.push(`## ${journey.name}`);
    allLines.push(`**Expected**: ${journey.expected}\n`);
    const chatId = `fixes-${journey.id}-${Date.now()}`;
    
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
  const reportPath = path.join(outDir, `fixes-report-${Date.now()}.md`);
  fs.writeFileSync(reportPath, allLines.join('\n'));
  console.log(`\n✅ Completed 8 Verification Tests.\nReport saved to: ${reportPath}`);
}

start().catch(console.error);
