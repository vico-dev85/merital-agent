/**
 * 5 rated realistic customer conversations.
 * Prints full bot responses (not truncated) so quality can be assessed.
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

type Turn = { user: string };
type Scenario = { id: string; title: string; turns: Turn[] };

const SCENARIOS: Scenario[] = [
  {
    id: 'S1',
    title: 'New customer — bad water taste, needs advice',
    turns: [
      { user: 'שלום, המים בבית שלי ממש לא טעימים, יש ריח של כלור' },
      { user: 'כמה זה עולה בערך?' },
      { user: 'זה מסובך להתקין?' },
      { user: 'בסדר, תשלח לי קישור' },
    ],
  },
  {
    id: 'S2',
    title: 'Tami4 owner — clarify model then get filter',
    turns: [
      { user: 'היי, יש לי תמי 4 וצריך להחליף פילטר' },
      { user: 'פמילי' },
      { user: 'כמה עולה?' },
      { user: 'אוקיי אני לוקח' },
    ],
  },
  {
    id: 'S3',
    title: 'Renter in new apartment — no drilling allowed',
    turns: [
      { user: 'שלום, אני גר בדירה שכורה ולא יכול לקדוח בשיש, יש לכם פתרון לסינון מים?' },
      { user: 'יש משהו יותר זול?' },
      { user: 'מה האחריות על זה?' },
    ],
  },
  {
    id: 'S4',
    title: 'Scale problem whole house — buy then ask about technician',
    turns: [
      { user: 'יש לי אבנית בכל הבית, בקנקן, במקלחת, בכל מקום. מה עושים?' },
      { user: 'כמה עולה ההתקנה?' },
      { user: 'אפשר לקנות אצלכם ולשלוח טכנאי?' },
      { user: 'כמה זמן לוקח ההתקנה?' },
    ],
  },
  {
    id: 'S5',
    title: 'Tami4 replaced lamp already — needs filter + comparison',
    turns: [
      { user: 'שלום, יש לי תמי 4 פרימו והחלפתי כבר את המנורה, עכשיו צריך גם פילטר' },
      { user: 'מה ההבדל בין הפילטר הרגיל לסט השנתי?' },
      { user: 'אוקיי, אני לוקח את הסט השנתי' },
    ],
  },
];

const runId = String(Date.now());

async function main() {
  console.log('══════════════════════════════════════════════════════════════');
  console.log('  5 Rated Realistic Customer Conversations');
  console.log(`  run ${runId}`);
  console.log('══════════════════════════════════════════════════════════════\n');

  for (const scenario of SCENARIOS) {
    console.log(`\n${'═'.repeat(62)}`);
    console.log(`  ${scenario.id}: ${scenario.title}`);
    console.log('═'.repeat(62));

    const chatId = `rated-${runId}-${scenario.id}`;

    for (let i = 0; i < scenario.turns.length; i++) {
      const { user } = scenario.turns[i];
      const ctx = await loadConversation(chatId, 'demo');
      const result = await route(user, ctx);
      await saveConversationTurn(ctx, user, result);

      const text = (result as any).text ?? '(silent)';
      const handler = (result as any).metadata?.handler ?? (result as any).capability ?? '?';
      const intent = (result as any).metadata?.intent ?? '?';
      const products: string[] = ((result as any).products ?? []).map((p: any) => p.sku);

      console.log(`\n[T${i + 1}] Customer: "${user}"`);
      console.log(`     Handler: ${handler}  Intent: ${intent}${products.length ? `  SKUs: [${products.join(', ')}]` : ''}`);
      console.log(`     Bot:\n`);
      // Print the full bot response, indented
      for (const line of text.split('\n')) {
        console.log(`       ${line}`);
      }
    }

    console.log('');
  }

  console.log('\n══════════════════════════════════════════════════════════════');
  console.log('  END OF CONVERSATIONS — ready for rating');
  console.log('══════════════════════════════════════════════════════════════');
}

main().catch(err => { console.error(err); process.exit(1); });
