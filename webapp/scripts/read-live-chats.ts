import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';

async function main() {
  const sb = createServiceClient();

  const { data: convos } = await sb
    .from('merital_conversations')
    .select('id, chat_id, channel, customer_name, updated_at')
    .eq('channel', 'whatsapp')
    .order('updated_at', { ascending: false })
    .limit(10);

  if (!convos || convos.length === 0) {
    console.log('No WhatsApp conversations found.');
    return;
  }

  for (const c of convos) {
    console.log(`\n=== ${c.customer_name ?? 'Unknown'} (${c.chat_id}) — ${c.updated_at} ===`);

    const { data: msgs } = await sb
      .from('merital_messages')
      .select('direction, content, created_at')
      .eq('conversation_id', c.id)
      .order('created_at', { ascending: true });

    for (const m of msgs ?? []) {
      const dir = m.direction === 'incoming' ? '👤' : '🤖';
      const time = new Date(m.created_at).toLocaleTimeString('he-IL');
      console.log(`  ${time} ${dir} ${m.content.slice(0, 200)}`);
    }
  }
}
main().catch(console.error);
