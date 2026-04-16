import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const chatId = `c03-${Date.now()}`;
const turns = [
  'שלום, בית פרטי, יש לנו הרבה אבנית בצנרת ובדוד',
  'בנוסף לאבנית המים גם לא טעימים לשתייה',
  'יש מוצר אחד שפותר את שתי הבעיות?',
  'אוקיי אז כמה מוצרים צריך?',
  'כמה יעלה הכל?',
];

async function main() {
  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx) as any;
    await saveConversationTurn(ctx, msg, result);
    const bot = (result.text || '').replace(/\n/g, ' | ');
    const handler = result.metadata?.handler || '?';
    const linked = JSON.stringify(ctx.active_context.linked_product_skus ?? []);
    console.log(`C: ${msg}`);
    console.log(`B: ${bot.slice(0, 200)}`);
    console.log(`H: [${handler}]  linked=${linked}\n`);
  }
}
main().catch(console.error);
