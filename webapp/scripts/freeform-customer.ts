/**
 * Freeform customer simulation — unpredictable, messy, realistic flows.
 * NOT pre-matched to expected handlers. Just customer behavior.
 *
 * Run: npx tsx scripts/freeform-customer.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());

async function convo(id: string, title: string, turns: string[]) {
  const chatId = `ff-${runId}-${id}`;
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`  [${id}] ${title}`);
  console.log('═'.repeat(70));
  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx);
    await saveConversationTurn(ctx, msg, result);
    const text = ((result as any).text ?? '').replace(/\n/g, ' | ');
    const handler = (result as any).metadata?.handler ?? (result as any).capability ?? '?';
    console.log(`\n  C: "${msg}"`);
    console.log(`  B: "${text.slice(0, 250)}"`);
    console.log(`     [${handler}]`);
  }
}

async function main() {

  // 1. Short-message WhatsApp style — real customers don't write full sentences
  await convo('ff1', 'Short WhatsApp messages — tami4 filter', [
    'היי',
    'תמי 4',
    'פרימו',
    'כמה עולה?',
    'יש הנחה?',
    'אוקיי שלח קישור',
  ]);

  // 2. Customer who changes their mind mid-conversation
  await convo('ff2', 'Indecisive customer — changes from scale to drinking water', [
    'אני צריך משהו נגד אבנית',
    'כמה זה עולה?',
    'רגע, בעצם הבעיה שלי יותר עם הטעם של המים',
    'אז מה מתאים לי?',
    'ומה ההבדל בין זה לאוסמוזה?',
  ]);

  // 3. Complaint / frustrated customer
  await convo('ff3', 'Frustrated customer — product not working', [
    'קניתי מכם פילטר לפני חודש ועדיין יש טעם רע',
    'ניסיתי הכל',
    'אני רוצה להחזיר',
  ]);

  // 4. Vague opener, asks for advice, then gets specific
  await convo('ff4', 'Vague opener → advice → specific product', [
    'שלום, אני צריך לשפר את המים בבית',
    'אנחנו 4 נפשות',
    'יש לנו מים קשים',
    'מה אתה ממליץ?',
    'כמה זה עולה כולל התקנה?',
  ]);

  // 5. Customer asking something the bot can't answer
  await convo('ff5', 'Out of scope questions', [
    'האם המוצרים שלכם כשרים לפסח?',
    'יש לכם סניף בחיפה?',
    'אפשר לשלם בביט?',
  ]);

  // 6. Tami4 — the exact problematic scenario from the helper
  await convo('ff6', 'Tami4 taste-after-filter — helper\'s exact scenario', [
    'יש לי תמי 4 פרימו והחלפתי פילטר אבל הטעם עדיין לא טוב',
    'אז מה עושים?',
    'כמה זמן צריך לחכות?',
  ]);

  // 7. Customer who saw a specific product online
  await convo('ff7', 'Customer saw specific product — ROP DOMO', [
    'ראיתי באתר שלכם ROP DOMO 500',
    'כמה זה עולה?',
    'זה מתאים לשתייה?',
    'יש התקנה?',
  ]);

  // 8. Short "uncertain" messages — budget conscious
  await convo('ff8', 'Budget-conscious uncertain customer', [
    'כמה עולה הכי זול שיש לכם?',
    'בתקציב של 300 שקל',
    'יש משהו?',
    'מה זה עושה?',
  ]);

  // 9. Renter who then asks about escalation
  await convo('ff9', 'Renter → product → then complaints about delivery', [
    'אני שוכר, אין לי אפשרות לקדוח',
    'מה יש לכם?',
    'הזמנתי לפני שבוע ועדיין לא קיבלתי',
  ]);

  // 10. Long realistic conversation: scale + drinking + uncertainty + commit
  await convo('ff10', 'Real customer — multi-need, hesitant, eventual commit', [
    'שלום',
    'אנחנו גרים בבית פרטי ויש בעיה עם האבנית',
    'קומקום, כלים, בדוד',
    'ומים לשתייה גם לא ממש טעימים',
    'יש פתרון שעושה הכל?',
    'כמה משהו כזה עולה בערך?',
    'זה ניתן להתקנה עצמית?',
    'אוקיי, אחשוב על זה',
    'בסוף, יש הנחה אם קונים שניים?',
  ]);
}

main().catch(err => { console.error(err); process.exit(1); });
