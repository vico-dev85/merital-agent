import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const chatId = `c19-${Date.now()}`;
const turns = [
  'מה ההבדל בין תמי 4 פרימו לפמילי?',
  'ואיזה כדאי לקנות?',
  'זה לבית עם 4 נפשות',
];

async function main() {
  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx) as any;
    await saveConversationTurn(ctx, msg, result);
    const bot = (result.text || '').replace(/\n/g, ' | ');
    const handler = result.metadata?.handler || '?';
    console.log(`C: ${msg}`);
    console.log(`B: ${bot.slice(0, 160)}`);
    console.log(`H: [${handler}]\n`);
  }
}
main().catch(console.error);
