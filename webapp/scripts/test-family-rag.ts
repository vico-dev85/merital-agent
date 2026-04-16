/**
 * Test family-aware RAG for "I have system X, what parts do I need?"
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());

async function ask(caseId: string, msg: string) {
  const chatId = `fam-${runId}-${caseId}`;
  const ctx = await loadConversation(chatId, 'demo');
  const result = await route(msg, ctx) as any;
  await saveConversationTurn(ctx, msg, result);
  const bot = (result.text || '').replace(/\n/g, ' | ');
  const handler = result.metadata?.handler || '?';
  console.log(`[${caseId}] Q: ${msg}`);
  console.log(`[${caseId}] A: ${bot.slice(0, 200)}`);
  console.log(`[${caseId}] H: ${handler}\n`);
}

async function main() {
  // Should identify family=microfilter → filter to microfilter parts
  await ask('M9-parts', 'יש לי MicroFilter M9, צריך ערכת החלפה שנתית');

  // Should identify family=rop_domo → filter to ROP DOMO compatible membranes
  await ask('domo-membrane', 'יש לי ROP DOMO 500, צריך להחליף את הממברנה');

  // Should identify family=amiad_sapir → filter to Siliphos/Amiad parts
  await ask('amiad-cartridge', 'יש לי עמיעד ספיר, מתי להחליף את המחסנית?');

  // Should identify family=tami4_primo → Tami4 Primo compatible filters
  await ask('tami4-filter', 'יש לי תמי 4 פרימו, רוצה לקנות פילטר חדש');
}

main().catch(console.error);
