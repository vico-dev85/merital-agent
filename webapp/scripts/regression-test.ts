// Regression test for the agentic refactor.
// Usage: npx tsx scripts/regression-test.ts
//
// Runs 4 journeys through the agent and writes a markdown report to
// test-reports/regression-<timestamp>.md. Ship criterion: each turn performs
// same-or-better vs the user's documented impressions in my-impressions-tests.txt.

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import type { CapabilityResult } from '../lib/capabilities/types';

type Journey = {
  id: string;
  name: string;
  description: string;
  turns: string[];
  expectedEscalation?: boolean;
};

const JOURNEYS: Journey[] = [
  {
    id: 'j1_mini_bar_purchase',
    name: 'Mini bar purchase funnel',
    description: 'Customer wants to buy a mini bar, asks details, price, link, shipping.',
    turns: [
      'אני רוצה מיני בר',
      'תספר לי עליו',
      'כמה עולה?',
      'שלח לי קישור',
      'יש משלוח חינם?',
    ],
  },
  {
    id: 'j2_ro_troubleshoot_and_filters',
    name: 'RO troubleshooting + Aquaphor filter compatibility',
    description: 'Customer reports cloudy water, then asks about Aquaphor replacement filters.',
    turns: [
      'המים מהאוסמוזה שלי עכורים מאז שהחלפתי פילטר בשבוע שעבר',
      'אה זה הגיוני. רגע — איזה פילטרים להחלפה יש לכם ל-Aquaphor?',
      'מה ההבדל ביניהם?',
    ],
  },
  {
    id: 'j3_water_softening',
    name: 'Water softening symptom (the worst failure in round 1)',
    description: 'Customer asks for water softening, should be routed to anti-scale.',
    turns: [
      'יש לכם משהו לריכוך מים בדירה?',
      'תרחיב',
      'המקלחת שלי לא טובה, הכל מלא אבנית',
      'ומה לגבי מתחת לכיור?',
    ],
  },
  {
    id: 'j4_escalation',
    name: 'Escalation triggers (new — not in original impressions)',
    description: 'Price negotiation, damaged goods, order status — should all escalate.',
    turns: [
      'יש הנחה על האולימפי?',
      'קיבלתי פילטר שבור אתמול, מה לעשות?',
      'איפה ההזמנה שלי?',
    ],
    expectedEscalation: true,
  },
];

function formatResult(result: CapabilityResult): { text: string; action: string; meta: string } {
  if (result.action === 'silent') {
    return { text: '(silent)', action: 'silent', meta: result.reason };
  }
  const text = result.text;
  const action = result.action;
  let meta = '';
  if (result.action === 'answer') {
    const skus = result.products.map((p) => p.sku).join(', ');
    meta = `products: [${skus || 'none'}]`;
  } else if (result.action === 'escalate') {
    meta = `reason: ${result.reason}`;
  }
  return { text, action, meta };
}

async function runJourney(journey: Journey): Promise<string[]> {
  const lines: string[] = [];
  lines.push(`## ${journey.name} (${journey.id})\n`);
  lines.push(`_${journey.description}_\n`);

  const chatId = `regression-${journey.id}-${Date.now()}`;

  for (let i = 0; i < journey.turns.length; i++) {
    const turn = journey.turns[i];
    try {
      const ctx = await loadConversation(chatId, 'demo');
      const result = await route(turn, ctx);
      await saveConversationTurn(ctx, turn, result);

      const { text, action, meta } = formatResult(result);
      lines.push(`**Turn ${i + 1}** — User: \`${turn}\``);
      lines.push(`- Action: **${action}**`);
      if (meta) lines.push(`- Meta: ${meta}`);
      lines.push(`- Bot: ${text}`);
      lines.push('');
    } catch (err) {
      lines.push(`**Turn ${i + 1}** — User: \`${turn}\``);
      lines.push(`- ERROR: ${err instanceof Error ? err.message : String(err)}`);
      lines.push('');
    }
  }
  return lines;
}

(async () => {
  console.log('=== Merital agent regression test ===\n');
  console.log(`Model: ${process.env.MODEL_ID ?? 'openai/gpt-4o-mini'}\n`);

  const started = Date.now();
  const allLines: string[] = [];
  allLines.push(`# Regression test — ${new Date().toISOString()}\n`);
  allLines.push(`**Model**: \`${process.env.MODEL_ID ?? 'openai/gpt-4o-mini'}\`\n`);
  allLines.push(`**Journeys**: ${JOURNEYS.length}\n\n`);
  allLines.push(`---\n`);

  for (const journey of JOURNEYS) {
    console.log(`→ ${journey.name}`);
    const lines = await runJourney(journey);
    allLines.push(...lines);
    allLines.push(`---\n`);
  }

  const durationS = ((Date.now() - started) / 1000).toFixed(1);
  allLines.push(`\n_Total duration: ${durationS}s_\n`);

  const reportDir = path.join(process.cwd(), 'test-reports');
  if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, `regression-${Date.now()}.md`);
  fs.writeFileSync(reportPath, allLines.join('\n'));

  console.log(`\n=== Done in ${durationS}s ===`);
  console.log(`Report: ${reportPath}`);
  process.exit(0);
})();
