import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';

async function main() {
  const phoneNumber = process.argv[2];
  if (!phoneNumber) {
    console.log('Usage: npx tsx scripts/clear-chat.ts <phone_number>');
    console.log('Example: npx tsx scripts/clear-chat.ts 972501234567');
    process.exit(1);
  }

  const sb = createServiceClient();
  const chatId = phoneNumber.includes('@') ? phoneNumber : `${phoneNumber}@c.us`;

  const { data: convo } = await sb
    .from('merital_conversations')
    .select('id, history')
    .eq('chat_id', chatId)
    .maybeSingle();

  if (!convo) {
    console.log(`No conversation found for ${chatId}`);
    return;
  }

  console.log(`Found conversation ${convo.id} with ${(convo.history as any[]).length} turns`);

  await sb.from('merital_messages').delete().eq('conversation_id', convo.id);
  await sb.from('merital_escalations').delete().eq('conversation_id', convo.id);
  await sb.from('merital_conversations').delete().eq('id', convo.id);

  console.log(`✅ Deleted conversation for ${chatId}. Next message will trigger greeting.`);
}
main().catch(console.error);
