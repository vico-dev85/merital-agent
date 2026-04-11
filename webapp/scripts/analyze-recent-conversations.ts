// Pull all turns from the last N hours, group by conversation, decode the
// stored metadata, auto-flag suspicious turns, and write a markdown report
// to test-reports/. Designed for the "user runs many conversations in the
// demo, I analyze later" workflow.
//
// Usage:
//   npx tsx scripts/analyze-recent-conversations.ts              # default: last 2 hours
//   npx tsx scripts/analyze-recent-conversations.ts --hours 6    # last 6 hours
//   npx tsx scripts/analyze-recent-conversations.ts --chat demo- # only chat_ids starting with "demo-"

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import * as fs from 'node:fs';
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

const args = process.argv.slice(2);
const hoursArg = args.indexOf('--hours');
const hours = hoursArg >= 0 ? parseInt(args[hoursArg + 1] || '2', 10) : 2;
const chatArg = args.indexOf('--chat');
const chatPrefix = chatArg >= 0 ? args[chatArg + 1] : null;

interface MessageRow {
  id: number;
  conversation_id: number;
  direction: 'incoming' | 'outgoing_bot' | 'outgoing_human';
  content: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

interface ConversationRow {
  id: number;
  chat_id: string;
  channel: string;
  created_at: string;
  history: unknown;
  active_context: Record<string, unknown>;
}

interface TurnAnalysis {
  turnIndex: number;
  timestamp: string;
  userMessage: string;
  botAction: string | null;
  botCapability: string | null;
  botText: string | null;
  botSkus: string[];
  botSkuTitles: string[];
  understanding: {
    intent?: string;
    specificity?: string;
    refers_to_previous?: boolean;
    product_type?: string;
    rewritten_query?: string;
    needs_clarification?: boolean;
    should_escalate?: boolean;
    escalation_reason?: string | null;
    brand_hints?: string[];
  } | null;
  retrievedTop5: Array<{ sku: string; title: string; score: number }>;
  pinnedSku: string | null;
  tagFilter: unknown;
  queryTokens: string[];
  escalationReason?: string;
  debug: {
    timings_ms?: { understand?: number; retrieve?: number; decide?: number; total?: number };
    raw_llm_decision?: { action?: string; product_skus?: string[] } | null;
    post_processing?: {
      auto_attached?: string[];
      link_request_detected?: boolean;
      link_request_force_attached?: string[];
      stripped_already_linked?: string[];
      final_skus?: string[];
      changed_from_raw?: boolean;
    };
    error?: string | null;
  } | null;
  flags: string[];
}

interface ConversationAnalysis {
  chatId: string;
  conversationId: number;
  startTime: string;
  turns: TurnAnalysis[];
  flagCount: number;
}

// Heuristic: does the reply text mention a specific product name that isn't in product_skus?
function detectEmptyMentionBug(
  replyText: string,
  retrievedSkus: string[],
  retrievedTitles: string[],
  attachedSkus: string[]
): { flagged: boolean; mentionedTitle: string | null } {
  if (attachedSkus.length > 0) return { flagged: false, mentionedTitle: null };
  if (!replyText) return { flagged: false, mentionedTitle: null };

  // Check if any retrieved product's distinctive word appears in the reply
  const lower = replyText.toLowerCase();
  const generic = new Set([
    'מים', 'בר', 'פילטר', 'מסנן', 'מערכת', 'סינון', 'טיהור', 'חדש', 'מקורי',
    'מיני', 'הפוכה', 'תואם', 'ערכת', 'סט', 'מנורת', 'מנורה', 'אוסמוזה',
  ]);
  for (let i = 0; i < retrievedTitles.length; i++) {
    const sku = retrievedSkus[i];
    if (attachedSkus.includes(sku)) continue;
    const words = retrievedTitles[i]
      .split(/[\s\-\/():,.]+/)
      .filter((w) => w.length >= 4 && !generic.has(w));
    for (const w of words) {
      if (lower.includes(w.toLowerCase())) {
        return { flagged: true, mentionedTitle: retrievedTitles[i] };
      }
    }
  }
  return { flagged: false, mentionedTitle: null };
}

function trunc(s: string | null | undefined, n = 120): string {
  if (!s) return '';
  return s.length > n ? s.slice(0, n) + '…' : s;
}

(async () => {
  const supabase = createServiceClient();
  const sinceIso = new Date(Date.now() - hours * 3600 * 1000).toISOString();

  console.log(`Pulling messages since ${sinceIso}${chatPrefix ? ` for chat_ids LIKE '${chatPrefix}%'` : ''}...`);

  // Fetch messages in the time window
  const { data: messages, error: msgErr } = await supabase
    .from(TABLES.messages)
    .select('id, conversation_id, direction, content, metadata, created_at')
    .gte('created_at', sinceIso)
    .order('conversation_id', { ascending: true })
    .order('created_at', { ascending: true });

  if (msgErr) {
    console.error(`Failed to fetch messages: ${msgErr.message}`);
    process.exit(1);
  }

  if (!messages || messages.length === 0) {
    console.log('No messages in that window.');
    process.exit(0);
  }

  // Fetch conversations to get chat_id + active_context
  const conversationIds = [...new Set(messages.map((m) => m.conversation_id))];
  const { data: conversations, error: convErr } = await supabase
    .from(TABLES.conversations)
    .select('id, chat_id, channel, created_at, history, active_context')
    .in('id', conversationIds);

  if (convErr) {
    console.error(`Failed to fetch conversations: ${convErr.message}`);
    process.exit(1);
  }

  const convMap = new Map<number, ConversationRow>();
  for (const c of conversations || []) {
    convMap.set(c.id, c as ConversationRow);
  }

  // Apply chat_id prefix filter if given
  let filteredMessages = messages as MessageRow[];
  if (chatPrefix) {
    filteredMessages = filteredMessages.filter((m) => {
      const conv = convMap.get(m.conversation_id);
      return conv && conv.chat_id.startsWith(chatPrefix);
    });
  }

  // Group by conversation_id
  const byConv = new Map<number, MessageRow[]>();
  for (const m of filteredMessages) {
    if (!byConv.has(m.conversation_id)) byConv.set(m.conversation_id, []);
    byConv.get(m.conversation_id)!.push(m);
  }

  // Analyze each conversation
  const analyses: ConversationAnalysis[] = [];
  for (const [convId, msgs] of byConv.entries()) {
    const conv = convMap.get(convId);
    if (!conv) continue;

    // Pair incoming + outgoing_bot messages into turns
    const turns: TurnAnalysis[] = [];
    let turnIndex = 0;
    for (let i = 0; i < msgs.length; i++) {
      const msg = msgs[i];
      if (msg.direction !== 'incoming') continue;
      turnIndex++;

      const next = msgs[i + 1];
      const botMsg =
        next && next.direction === 'outgoing_bot' ? next : null;

      const meta = (botMsg?.metadata ?? {}) as Record<string, any>;
      const extra = (meta.extra ?? {}) as Record<string, any>;
      const understanding = extra.understanding ?? null;
      const retrievedSkus: string[] = extra.retrieved_skus ?? [];
      const retrievedTitles: string[] = extra.retrieved_titles ?? [];
      const retrievedScores: number[] = extra.retrieved_scores ?? [];

      const top5: Array<{ sku: string; title: string; score: number }> = [];
      for (let j = 0; j < Math.min(5, retrievedSkus.length); j++) {
        top5.push({
          sku: retrievedSkus[j],
          title: retrievedTitles[j] ?? '',
          score: retrievedScores[j] ?? 0,
        });
      }

      const botSkus: string[] = meta.product_skus ?? [];
      const botSkuTitles: string[] = [];
      for (const sku of botSkus) {
        const idx = retrievedSkus.indexOf(sku);
        botSkuTitles.push(idx >= 0 ? retrievedTitles[idx] : '(not in retrieval)');
      }

      const flags: string[] = [];

      // Flag 1: empty product_skus on answer, but text mentions a retrieved product
      if (
        botMsg &&
        meta.action === 'answer' &&
        botSkus.length === 0 &&
        botMsg.content
      ) {
        const det = detectEmptyMentionBug(
          botMsg.content,
          retrievedSkus,
          retrievedTitles,
          botSkus
        );
        if (det.flagged) {
          flags.push(
            `🚨 EMPTY_SKUS_BUT_MENTIONS_PRODUCT: text references "${trunc(
              det.mentionedTitle,
              60
            )}"`
          );
        }
      }

      // Flag 2: bot returned a SKU not in retrieval (hallucinated)
      for (const sku of botSkus) {
        if (!retrievedSkus.includes(sku)) {
          flags.push(`🚨 HALLUCINATED_SKU: ${sku} not in retrieval top 10`);
        }
      }

      // Flag 3: product_type=any on a follow-up turn (context loss)
      if (
        understanding?.refers_to_previous === true &&
        understanding?.product_type === 'any'
      ) {
        flags.push(
          `⚠️ CONTEXT_LOSS: refers_to_previous=true but product_type reset to "any"`
        );
      }

      // Flag 4: low retrieval confidence but answered anyway
      if (
        meta.action === 'answer' &&
        retrievedScores.length > 0 &&
        retrievedScores[0] < 0.5
      ) {
        flags.push(
          `⚠️ LOW_RETRIEVAL_CONFIDENCE: top score ${retrievedScores[0].toFixed(3)}`
        );
      }

      // Flag 5: should_escalate=true but we also returned a product answer
      if (
        understanding?.should_escalate === true &&
        meta.action === 'answer'
      ) {
        flags.push(`⚠️ ESCALATE_BUT_ANSWERED: understand said escalate`);
      }

      // Flag 6: clarification action with empty clarification_question
      if (meta.action === 'clarify' && !botMsg?.content) {
        flags.push(`🚨 EMPTY_CLARIFICATION_TEXT`);
      }

      turns.push({
        turnIndex,
        timestamp: msg.created_at,
        userMessage: msg.content,
        botAction: (meta.action as string) ?? null,
        botCapability: (meta.capability as string) ?? null,
        botText: botMsg?.content ?? null,
        botSkus,
        botSkuTitles,
        understanding,
        retrievedTop5: top5,
        pinnedSku: extra.pinned_sku ?? null,
        tagFilter: extra.tag_filter ?? null,
        queryTokens: extra.query_tokens ?? [],
        escalationReason: meta.reason,
        debug: extra.debug ?? null,
        flags,
      });

      if (botMsg) i++; // consume the bot message
    }

    if (turns.length === 0) continue;

    analyses.push({
      chatId: conv.chat_id,
      conversationId: conv.id,
      startTime: conv.created_at,
      turns,
      flagCount: turns.reduce((a, t) => a + t.flags.length, 0),
    });
  }

  // Write markdown report
  const lines: string[] = [];
  const now = new Date().toISOString();
  lines.push(`# Conversation Analysis — ${now}`);
  lines.push('');
  lines.push(`**Window**: last ${hours} hours (since ${sinceIso})`);
  if (chatPrefix) lines.push(`**Filter**: chat_id starts with \`${chatPrefix}\``);
  lines.push('');
  lines.push(`**Summary**`);
  lines.push(`- Conversations: ${analyses.length}`);
  lines.push(
    `- Total turns: ${analyses.reduce((a, c) => a + c.turns.length, 0)}`
  );
  lines.push(
    `- Conversations with flags: ${analyses.filter((c) => c.flagCount > 0).length}`
  );
  lines.push(
    `- Total flags: ${analyses.reduce((a, c) => a + c.flagCount, 0)}`
  );
  lines.push('');

  // Flag tally
  const flagTally: Record<string, number> = {};
  for (const c of analyses) {
    for (const t of c.turns) {
      for (const f of t.flags) {
        const key = f.split(':')[0];
        flagTally[key] = (flagTally[key] || 0) + 1;
      }
    }
  }
  if (Object.keys(flagTally).length > 0) {
    lines.push('**Flag frequency**');
    for (const [k, v] of Object.entries(flagTally).sort((a, b) => b[1] - a[1])) {
      lines.push(`- ${k}: ${v}`);
    }
    lines.push('');
  }

  // Per-conversation detail
  for (const conv of analyses) {
    lines.push('---');
    lines.push('');
    lines.push(
      `## ${conv.chatId.slice(-12)} — ${conv.turns.length} turns, ${conv.flagCount} flags`
    );
    lines.push('');

    for (const t of conv.turns) {
      lines.push(
        `### Turn ${t.turnIndex}: "${trunc(t.userMessage, 100)}"`
      );
      lines.push('');
      lines.push(`- **Action**: \`${t.botAction ?? '?'}\` (${t.botCapability ?? '?'})`);
      if (t.botText) {
        lines.push(`- **Text**: ${trunc(t.botText, 180)}`);
      }
      if (t.botSkus.length > 0) {
        lines.push(`- **Attached SKUs**:`);
        for (let i = 0; i < t.botSkus.length; i++) {
          lines.push(`  - \`${t.botSkus[i]}\` ${trunc(t.botSkuTitles[i], 60)}`);
        }
      } else if (t.botAction === 'answer') {
        lines.push(`- **Attached SKUs**: *(none)*`);
      }
      if (t.understanding) {
        const u = t.understanding;
        lines.push(
          `- **Understanding**: intent=\`${u.intent}\` spec=\`${u.specificity}\` type=\`${u.product_type}\` refers=\`${u.refers_to_previous}\``
        );
        if (u.rewritten_query && u.rewritten_query !== t.userMessage) {
          lines.push(`  - rewritten: *"${u.rewritten_query}"*`);
        }
        if (u.brand_hints && u.brand_hints.length > 0) {
          lines.push(`  - brands: ${u.brand_hints.join(', ')}`);
        }
      }
      if (t.retrievedTop5.length > 0) {
        lines.push(`- **Retrieval top ${t.retrievedTop5.length}**:`);
        for (const r of t.retrievedTop5) {
          lines.push(
            `  - [${r.score.toFixed(3)}] \`${r.sku}\` ${trunc(r.title, 60)}`
          );
        }
      }
      if (t.pinnedSku) {
        lines.push(`- **Pinned**: \`${t.pinnedSku}\``);
      }
      if (t.escalationReason) {
        lines.push(`- **Escalation reason**: ${t.escalationReason}`);
      }

      // Debug trace section (NEW)
      if (t.debug) {
        const d = t.debug;
        const timings = d.timings_ms || {};
        const timingStr = Object.entries(timings)
          .map(([k, v]) => `${k}=${v}ms`)
          .join(' ');
        if (timingStr) lines.push(`- **Timings**: ${timingStr}`);
        if (d.raw_llm_decision) {
          const raw = d.raw_llm_decision;
          if (raw.action === 'answer') {
            lines.push(
              `- **Raw LLM decision**: answer, product_skus=[${(raw.product_skus ?? []).join(', ') || '*empty*'}]`
            );
          } else {
            lines.push(`- **Raw LLM decision**: ${raw.action}`);
          }
        }
        if (d.post_processing) {
          const pp = d.post_processing;
          const changes: string[] = [];
          if (pp.auto_attached && pp.auto_attached.length > 0) {
            changes.push(`auto-attached [${pp.auto_attached.join(', ')}]`);
          }
          if (pp.link_request_detected) changes.push('link-request detected');
          if (pp.link_request_force_attached && pp.link_request_force_attached.length > 0) {
            changes.push(`link-force [${pp.link_request_force_attached.join(', ')}]`);
          }
          if (pp.stripped_already_linked && pp.stripped_already_linked.length > 0) {
            changes.push(`stripped-already-linked [${pp.stripped_already_linked.join(', ')}]`);
          }
          if (changes.length > 0) {
            lines.push(`- **Post-processing**: ${changes.join('; ')}`);
          }
        }
        if (d.error) {
          lines.push(`- **🚨 ERROR**: ${trunc(d.error, 200)}`);
        }
      }

      if (t.flags.length > 0) {
        lines.push('- **Flags**:');
        for (const f of t.flags) lines.push(`  - ${f}`);
      }
      lines.push('');
    }
  }

  const outPath = `test-reports/conversation-analysis-${Date.now()}.md`;
  fs.mkdirSync('test-reports', { recursive: true });
  fs.writeFileSync(outPath, lines.join('\n'));

  console.log(`\nAnalyzed ${analyses.length} conversations with ${analyses.reduce((a, c) => a + c.turns.length, 0)} turns`);
  console.log(`Total flags: ${analyses.reduce((a, c) => a + c.flagCount, 0)}`);
  console.log(`Report: ${outPath}`);
  process.exit(0);
})();
