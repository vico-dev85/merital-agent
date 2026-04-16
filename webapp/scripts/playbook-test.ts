import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

function fmt(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '*$1*')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1:\n$2')
    .replace(/\[\[PRODUCT:[^\]]+\]\]/g, '')
    .replace(/^#{1,3}\s+.*/gm, '')
    .replace(/[\u0600-\u06FF\u0750-\u077F]+[^.!?\n]*/g, '')
    .replace(/^(?:שמע|תשמע|תראה|אחי|גבר)[,!.\s]*/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countSentences(text: string): number {
  return text.split(/[.!?]\s+/).filter(s => s.trim().length > 0).length;
}

async function runFlow(name: string, turns: string[]) {
  const chatId = `playbook-${name}-${Date.now()}`;
  console.log(`\n${'='.repeat(55)}`);
  console.log(`FLOW: ${name}`);
  console.log('='.repeat(55));

  for (const msg of turns) {
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(msg, ctx);
    await saveConversationTurn(ctx, msg, result);

    const text = result.action === 'silent' ? '(silent)' : fmt(result.text);
    const products = result.action === 'answer' && result.products
      ? result.products.map((p: any) => p.sku).join(', ') : '(none)';
    const sentCount = countSentences(text);
    const charCount = text.length;

    console.log(`\n👤 ${msg}`);
    console.log(`🤖 ${text}`);
    console.log(`📦 ${products}  |  📏 ${sentCount} sentences, ${charCount} chars`);
    if (sentCount > 4) console.log('⚠️  TOO LONG (>4 sentences)');
    if (/תמונה|תצלם|צילום|photo/i.test(text)) console.log('🚨 ASKED FOR PHOTO');
    if (/#{2,}/.test(text)) console.log('🚨 MARKDOWN HEADER LEAK');
    if (/^שמע|^תשמע|^אחי/i.test(text)) console.log('🚨 SLANGY OPENER');
  }
}

async function main() {
  await runFlow('Tami4 Replacement', [
    'יש לי תמי 4, צריך להחליף פילטרים',
  ]);

  await runFlow('Tami4 Cheaper No-Lamp', [
    'יש לי תמי 4, צריך פילטרים',
    'יש משהו יותר זול בלי מנורה?',
  ]);

  await runFlow('Mini Bar Browse', [
    'אני מחפש מיני בר',
  ]);

  await runFlow('Whole-House Scale', [
    'יש לי אבנית בכל הבית, מה עושים?',
  ]);

  await runFlow('Guide Request', [
    'איך מחליפים פילטר בתמי 4? יש מדריך?',
  ]);

  await runFlow('Order Escalation', [
    'איפה ההזמנה שלי?',
  ]);

  await runFlow('Broad Water Problem', [
    'הטעם של המים שלי לא טוב, מה לעשות?',
  ]);

  await runFlow('Broad Problem (Vague)', [
    'יש לי בעיה במים',
  ]);

  console.log('\n\nDone.');
}
main().catch(console.error);
