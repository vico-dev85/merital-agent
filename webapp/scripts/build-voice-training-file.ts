// Pull recent manual demo conversations and format them into a voice training file
// optimized for user commenting/rewriting.
// Usage:
//   npx tsx scripts/build-voice-training-file.ts [hours=6] [session_num=1]

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

const hoursBack = Number(process.argv[2] ?? 6);
const sessionNum = Number(process.argv[3] ?? 1);

type Metadata = {
  capability?: string;
  action?: string;
  product_skus?: string[];
  reason?: string;
  extra?: {
    tenant?: string;
    model?: string;
    agent_trace?: {
      steps?: Array<{ kind: string; name?: string; args?: unknown; result?: unknown; durationMs?: number }>;
      flags?: Record<string, boolean>;
      totalDurationMs?: number;
      totalTokens?: number;
    };
    invalid_skus_dropped?: string[];
    force_link_injected?: boolean;
    total_ms?: number;
  };
} | null;

function summarizeToolCall(step: { name?: string; args?: unknown; result?: unknown }): string {
  const name = step.name ?? '?';
  const args = step.args !== undefined ? JSON.stringify(step.args) : '?';
  const argsShort = args.length > 100 ? args.slice(0, 97) + '...' : args;
  let resultSummary = '';
  if (step.result && typeof step.result === 'object') {
    const r = step.result as { ok?: boolean; data?: unknown; error?: string };
    if (r.ok === false) {
      resultSummary = ` → error: ${r.error}`;
    } else if (r.data && typeof r.data === 'object') {
      const d = r.data as { status?: string; results?: Array<{ id: string; title_he?: string; score?: number }> };
      if (d.status) {
        resultSummary = ` → status=${d.status}`;
      }
      if (d.results && Array.isArray(d.results)) {
        const tops = d.results.slice(0, 5).map((r) => `${r.id}(${r.score?.toFixed(2) ?? '?'})`).join(', ');
        resultSummary += ` top: [${tops}]`;
      }
    }
  }
  return `\`${name}(${argsShort})\`${resultSummary}`;
}

function analyzeBotResponse(content: string, meta: Metadata): string[] {
  const notes: string[] = [];
  const wordCount = content.trim().split(/\s+/).length;
  notes.push(`${wordCount} words`);

  if (/^\d+\.\s/m.test(content) || /^[-•*]\s/m.test(content)) {
    notes.push('⚠️ contains numbered/bulleted list');
  }
  if (content.split(/\n/).length >= 5) {
    notes.push('⚠️ multi-line (5+ lines)');
  }
  if (/אני מתנצל|אני מצטער/.test(content)) {
    notes.push('⚠️ contains apology phrase');
  }
  if (/מעביר (?:את זה )?ל?יעקב|אעביר ליעקב/.test(content) && meta?.action !== 'escalate') {
    notes.push('🚨 wrote "passing to Yaakov" but did NOT call escalate_to_human tool');
  }
  if (meta?.action === 'escalate') {
    notes.push('✓ escalate_to_human tool called');
  }
  if (meta?.product_skus && meta.product_skus.length > 0) {
    notes.push(`products linked: [${meta.product_skus.join(', ')}]`);
  } else if (meta?.action === 'answer') {
    notes.push('no product card (products:[])');
  }

  const trace = meta?.extra?.agent_trace;
  if (trace?.flags) {
    const activeFlags = Object.entries(trace.flags).filter(([, v]) => v).map(([k]) => k);
    if (activeFlags.length > 0) notes.push(`flags: ${activeFlags.join(', ')}`);
  }
  if (meta?.extra?.invalid_skus_dropped?.length) {
    notes.push(`🚨 dropped hallucinated SKUs: ${meta.extra.invalid_skus_dropped.join(', ')}`);
  }
  if (meta?.extra?.force_link_injected) {
    notes.push('✓ force-link guardrail fired (explicit link request)');
  }

  return notes;
}

(async () => {
  const supabase = createServiceClient();
  const since = new Date(Date.now() - hoursBack * 60 * 60 * 1000).toISOString();

  const { data: convs, error: convErr } = await supabase
    .from(TABLES.conversations)
    .select('id, chat_id, channel, active_context, escalated_at, created_at, updated_at')
    .gte('updated_at', since)
    .order('updated_at', { ascending: true });

  if (convErr) {
    console.error('conv error:', convErr);
    process.exit(1);
  }

  const manual = (convs ?? []).filter((c) => !c.chat_id.startsWith('regression-'));
  console.log(`Found ${manual.length} manual demo conversations in last ${hoursBack}h`);

  if (manual.length === 0) {
    console.log('No manual conversations to export. Run some tests in the demo first.');
    process.exit(0);
  }

  const lines: string[] = [];
  lines.push(`# Voice Training Session ${sessionNum} — ${new Date().toISOString().slice(0, 10)}`);
  lines.push('');
  lines.push('**Instructions**: Read each bot response. For the ones that feel WRONG or could be BETTER, fill in the rating + comment + rewrite. Skip turns that were fine — blank entries are treated as "acceptable baseline".');
  lines.push('');
  lines.push('**When done**: tell me "integrate notes" and I will update the agent\'s voice + fix any retrieval/tool issues flagged in the trace summaries.');
  lines.push('');
  lines.push('**Legend for trace summaries**:');
  lines.push('- `✓` = good / expected behavior');
  lines.push('- `⚠️` = soft warning (might be OK, worth a look)');
  lines.push('- `🚨` = likely bug or mismatch');
  lines.push('');
  lines.push('---');
  lines.push('');

  let convIdx = 0;
  for (const conv of manual) {
    convIdx++;
    const { data: msgs } = await supabase
      .from(TABLES.messages)
      .select('direction, content, metadata, created_at')
      .eq('conversation_id', conv.id)
      .order('created_at', { ascending: true });

    if (!msgs || msgs.length === 0) continue;

    const started = new Date(conv.created_at).toISOString().slice(11, 16);
    const turnCount = msgs.filter((m) => m.direction === 'incoming').length;

    lines.push(`## Conversation ${convIdx}`);
    lines.push(`**Chat ID**: \`${conv.chat_id}\` | **Started**: ${started} | **Turns**: ${turnCount}${conv.escalated_at ? ' | **Escalated**' : ''}`);
    lines.push('');

    let turn = 0;
    for (let i = 0; i < msgs.length; i++) {
      const msg = msgs[i];
      if (msg.direction === 'incoming') {
        turn++;
        lines.push(`### Turn ${turn}`);
        lines.push('');
        lines.push(`**👤 You**: ${msg.content}`);
        lines.push('');
      } else if (msg.direction === 'outgoing_bot') {
        const meta = msg.metadata as Metadata;
        const notes = analyzeBotResponse(msg.content, meta);

        lines.push(`**🤖 Bot**:`);
        lines.push('> ' + msg.content.split('\n').join('\n> '));
        lines.push('');

        const trace = meta?.extra?.agent_trace;
        const toolCalls = (trace?.steps ?? []).filter((s) => s.kind === 'tool_call');

        lines.push('**🔍 Trace summary**:');
        lines.push(`- Action: \`${meta?.action ?? '?'}\`${meta?.reason ? ` (reason: ${meta.reason})` : ''}`);
        if (toolCalls.length === 0) {
          lines.push(`- Tools called: _none_`);
        } else {
          lines.push('- Tools called:');
          for (const tc of toolCalls) {
            lines.push(`  - ${summarizeToolCall(tc)}`);
          }
        }
        for (const note of notes) {
          lines.push(`- ${note}`);
        }
        lines.push('');

        lines.push('**Rating**: [ ] BAD · [ ] OK · [ ] GOOD');
        lines.push('');
        lines.push('**Comment**: ');
        lines.push('');
        lines.push('**How you\'d say it**: ');
        lines.push('');
        lines.push('---');
        lines.push('');
      }
    }

    lines.push('');
  }

  lines.push('## Standing preferences (global — apply to all responses)');
  lines.push('');
  lines.push('Add general rules that should apply to every response, not just a specific turn. Example formatting:');
  lines.push('- Never use plural "אנחנו", always first-person "אני"');
  lines.push('- Always end with a question unless it\'s a goodbye');
  lines.push('- Never list more than 2 products at once');
  lines.push('');
  lines.push('Your rules:');
  lines.push('- ');
  lines.push('- ');
  lines.push('- ');
  lines.push('');

  const reportDir = path.join(process.cwd(), '..', 'docs');
  const outPath = path.join(reportDir, `voice-training-session-${sessionNum}.md`);
  fs.writeFileSync(outPath, lines.join('\n'));

  console.log(`\n=== Training file written to ${outPath} ===`);
  console.log(`Total conversations: ${convIdx}`);
  process.exit(0);
})();
