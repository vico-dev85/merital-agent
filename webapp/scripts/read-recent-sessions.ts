// Read recent manual test conversations from Supabase with full message + metadata.
// Usage: npx tsx scripts/read-recent-sessions.ts [hours=4]

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

const hoursBack = Number(process.argv[2] ?? 4);

(async () => {
  const supabase = createServiceClient();
  const since = new Date(Date.now() - hoursBack * 60 * 60 * 1000).toISOString();

  console.log(`=== Recent conversations since ${since} (last ${hoursBack}h) ===\n`);

  // Pull conversations first, filter out regression chat_ids (they start with 'regression-')
  const { data: convs, error: convErr } = await supabase
    .from(TABLES.conversations)
    .select('id, chat_id, channel, history, active_context, escalated_at, created_at, updated_at')
    .gte('updated_at', since)
    .order('updated_at', { ascending: false });

  if (convErr) {
    console.error('conv error:', convErr);
    process.exit(1);
  }

  const manualConvs = (convs ?? []).filter((c) => !c.chat_id.startsWith('regression-'));
  console.log(`${manualConvs.length} manual test conversations found (skipped ${(convs?.length ?? 0) - manualConvs.length} regression runs)\n`);

  const outLines: string[] = [];
  outLines.push(`# Recent manual test sessions dump — ${new Date().toISOString()}\n`);

  for (const conv of manualConvs) {
    console.log(`\n─── chat_id: ${conv.chat_id} (${conv.channel}) ───`);
    console.log(`    updated: ${conv.updated_at}`);
    console.log(`    active_context: ${JSON.stringify(conv.active_context)}`);
    console.log(`    turns in history: ${(conv.history as unknown[])?.length ?? 0}`);

    outLines.push(`\n## ${conv.chat_id}`);
    outLines.push(`- Channel: ${conv.channel}`);
    outLines.push(`- Updated: ${conv.updated_at}`);
    outLines.push(`- Escalated: ${conv.escalated_at ?? 'no'}`);
    outLines.push(`- Active context: \`${JSON.stringify(conv.active_context)}\``);
    outLines.push('');

    // Pull messages for this conversation
    const { data: msgs, error: msgErr } = await supabase
      .from(TABLES.messages)
      .select('direction, content, metadata, created_at')
      .eq('conversation_id', conv.id)
      .order('created_at', { ascending: true });

    if (msgErr) {
      console.error(`  msg error: ${msgErr.message}`);
      continue;
    }

    let turnNum = 0;
    for (const msg of msgs ?? []) {
      if (msg.direction === 'incoming') turnNum++;
      const icon = msg.direction === 'incoming' ? '👤' : '🤖';
      console.log(`    ${icon} ${msg.direction} [T${turnNum}]: ${msg.content.slice(0, 200)}${msg.content.length > 200 ? '...' : ''}`);

      const meta = msg.metadata as {
        capability?: string;
        action?: string;
        product_skus?: string[];
        reason?: string;
        extra?: { agent_trace?: { steps?: Array<{ kind: string; name?: string; args?: unknown; result?: unknown }>; flags?: Record<string, boolean> }; invalid_skus_dropped?: string[] };
      } | null;

      if (meta && msg.direction === 'outgoing_bot') {
        if (meta.action) console.log(`       action: ${meta.action}${meta.reason ? ` (${meta.reason})` : ''}`);
        if (meta.product_skus?.length) console.log(`       products: [${meta.product_skus.join(', ')}]`);
        const trace = meta.extra?.agent_trace;
        if (trace) {
          if (trace.flags) console.log(`       flags: ${JSON.stringify(trace.flags)}`);
          const toolCalls = (trace.steps ?? []).filter((s) => s.kind === 'tool_call');
          for (const tc of toolCalls) {
            const argSummary = tc.args !== undefined ? JSON.stringify(tc.args).slice(0, 200) : 'undefined';
            console.log(`       → ${tc.name}(${argSummary})`);
          }
        }
        if (meta.extra?.invalid_skus_dropped?.length) {
          console.log(`       ⚠ dropped hallucinated SKUs: ${meta.extra.invalid_skus_dropped.join(', ')}`);
        }
      }

      outLines.push(`### ${msg.direction === 'incoming' ? `Turn ${turnNum} — User` : 'Bot'}`);
      outLines.push(`\`\`\``);
      outLines.push(msg.content);
      outLines.push(`\`\`\``);
      if (meta && msg.direction === 'outgoing_bot') {
        outLines.push(`**Meta**: action=${meta.action ?? '?'}${meta.product_skus?.length ? `, products=[${meta.product_skus.join(', ')}]` : ''}${meta.reason ? `, reason=${meta.reason}` : ''}`);
        const trace = meta.extra?.agent_trace;
        if (trace) {
          if (trace.flags) outLines.push(`**Flags**: \`${JSON.stringify(trace.flags)}\``);
          const toolCalls = (trace.steps ?? []).filter((s) => s.kind === 'tool_call');
          if (toolCalls.length > 0) {
            outLines.push(`**Tool calls**:`);
            for (const tc of toolCalls) {
              const argStr = tc.args !== undefined ? JSON.stringify(tc.args).slice(0, 300) : 'undefined';
              outLines.push(`- \`${tc.name}(${argStr})\``);
              if (tc.result && typeof tc.result === 'object') {
                const r = tc.result as { data?: unknown };
                if (r.data !== undefined) {
                  const dataStr = JSON.stringify(r.data).slice(0, 600);
                  outLines.push(`  → ${dataStr}`);
                }
              }
            }
          }
        }
        if (meta.extra?.invalid_skus_dropped?.length) {
          outLines.push(`**Dropped SKUs**: ${meta.extra.invalid_skus_dropped.join(', ')}`);
        }
      }
      outLines.push('');
    }
  }

  const reportDir = path.join(process.cwd(), 'test-reports');
  if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });
  const outPath = path.join(reportDir, `manual-sessions-${Date.now()}.md`);
  fs.writeFileSync(outPath, outLines.join('\n'));
  console.log(`\n\n=== Report saved to ${outPath} ===`);
  process.exit(0);
})();
