/**
 * Manual conversation tester — 5 multi-turn conversations logged to console.
 * Run: npx tsx scripts/manual-test.ts
 */

const BASE = 'http://localhost:3000';
const RUN_ID = Date.now().toString().slice(-6);

interface BotResult {
  action: string;
  text: string;
  products?: Array<{ title: string; sell_price?: number; retail_price?: number; permalink_url?: string }>;
  metadata?: { handler?: string; intent?: string; decision?: Record<string, unknown>; recommendation?: Record<string, unknown> };
}

async function turn(chatId: string, message: string): Promise<BotResult> {
  const res = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, message, channel: 'demo' }),
  });
  const json = await res.json() as { result: BotResult };
  return json.result;
}

function log(label: string, r: BotResult) {
  const handler = r.metadata?.handler ?? '—';
  const intent  = r.metadata?.intent  ?? '—';
  const products = (r.products ?? [])
    .map(p => {
      const price = p.sell_price || p.retail_price;
      return `  • ${p.title}${price ? ` ₪${price}` : ''}`;
    })
    .join('\n');

  console.log(`\n  USER: ${label}`);
  console.log(`  ACTION: ${r.action}  |  HANDLER: ${handler}  |  INTENT: ${intent}`);
  if (products) console.log(`  PRODUCTS:\n${products}`);
  console.log(`  BOT: ${r.text}`);
}

async function conv(id: string, title: string, turns: string[]) {
  const chatId = `mt-${RUN_ID}-${id}`;
  console.log(`\n${'═'.repeat(65)}`);
  console.log(` CONV ${id}: ${title}`);
  console.log('═'.repeat(65));
  for (const msg of turns) {
    const r = await turn(chatId, msg);
    log(msg, r);
    await new Promise(r => setTimeout(r, 300)); // gentle pacing
  }
}

// ─── 5 Conversations ────────────────────────────────────────────────────────

async function main() {
  await conv('1', 'Tami4 Primo — existing customer replacing filter', [
    'יש לי תמי 4 פרימו, צריך פילטר חדש',
    'כמה זה עולה?',
    'זה כולל התקנה?',
    'כמה ימים משלוח?',
    'תשלח לי את הקישור',
  ]);

  await conv('2', 'Scale at home — shopping journey with budget shift', [
    'יש לי אבנית קשה בכל הבית',
    'מה ההבדל בין האפשרויות?',
    'יש משהו יותר זול?',
    'כמה עולה ההתקנה?',
  ]);

  await conv('3', 'Renter wants clean water — constraint-driven recommendation', [
    'אני גר בשכירות ולא יכול לקדוח, רוצה מים נקיים יותר',
    'מה ההבדל בין זה לאוסמוזה?',
    'יש אחריות?',
    'טוב, רוצה להזמין — תן קישור',
  ]);

  await conv('4', 'Guide request — Tami4 filter replacement', [
    'איך מחליפים פילטר בתמי 4?',
    'אותו דבר גם למנורה?',
    'החלפתי את המנורה לפני חודש, רק הפילטר צריך',
  ]);

  await conv('5', 'Error code + troubleshooting + escalation', [
    'יש לי שגיאה 26 בתמי 4',
    'הפעלתי מחדש ועדיין אותו קוד',
    'כמה עולה מנורת UV?',
    'אני רוצה לדבר עם אדם',
  ]);

  console.log(`\n${'═'.repeat(65)}`);
  console.log(' DONE');
  console.log('═'.repeat(65));
}

main().catch(console.error);
