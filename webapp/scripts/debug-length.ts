import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

(async () => {
  const supabase = createServiceClient();
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const { data: convs } = await supabase
    .from(TABLES.conversations)
    .select('id, chat_id')
    .gte('updated_at', since)
    .order('updated_at', { ascending: false });

  const manual = (convs ?? []).filter((c) => !c.chat_id.startsWith('regression-'));
  console.log(`Checking ${manual.length} manual sessions for bot response length\n`);

  for (const conv of manual.slice(0, 3)) {
    const { data: msgs } = await supabase
      .from(TABLES.messages)
      .select('direction, content, created_at')
      .eq('conversation_id', conv.id)
      .eq('direction', 'outgoing_bot')
      .order('created_at', { ascending: true });
    console.log(`\n=== ${conv.chat_id} ===`);
    let turn = 0;
    for (const m of msgs ?? []) {
      turn++;
      const words = m.content.trim().split(/\s+/).length;
      const sentences = m.content.split(/[.!?\n]/).filter((s: string) => s.trim().length > 0).length;
      const hasList = /^\s*\d+\./m.test(m.content) || /^\s*[-•*]\s/m.test(m.content);
      console.log(`T${turn}: ${words} words, ${sentences} sentences, list=${hasList}`);
      console.log(m.content);
      console.log('---');
    }
  }
  process.exit(0);
})();
