/**
 * browse handler — for "show me your X" / "what do you have" intent.
 *
 * Returns a verified category URL with a single follow-up question.
 * Fully deterministic — no LLM, no token cost. Cannot hallucinate URLs
 * because all entries are checked against browse-map.ts.
 *
 * If no entry matches, returns null and the caller falls through to the
 * legacy handler (which itself should NOT invent URLs).
 */

import { BROWSE_PAGES } from '../../tenants/merital/browse-map';
import type { BrowseEntry } from '../../tenants/merital/browse-map';
import type { StoreConfig, ConversationTurn, RunAgentResult, AgentTrace, AgentStep } from '../types';
import { withHandlerSpan } from '@/lib/telemetry/span';

export function lookupBrowse(message: string): BrowseEntry | null {
  for (const entry of BROWSE_PAGES) {
    if (entry.patterns.some((p) => p.test(message))) return entry;
  }
  return null;
}

function renderBrowse(entry: BrowseEntry): string {
  const base = `הנה ${entry.title_he}:\n${entry.url}`;
  return entry.follow_up ? `${base}\n\n${entry.follow_up}` : base;
}

function buildResult(text: string, steps: AgentStep[], started: number): RunAgentResult {
  const trace: AgentTrace = {
    steps,
    totalTokens: 0,
    totalDurationMs: Date.now() - started,
    flags: {
      duplicate_query: false,
      no_results: false,
      stopped_at_max_steps: false,
      answered_without_search: true,
      escalated: false,
    },
    linkTokensFound: [],
    linkTokensInvalid: [],
  };
  return { text, trace, escalated: false, topSearchResultSku: null };
}

export async function runBrowseHandler(params: {
  message: string;
  history: ConversationTurn[];
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
}): Promise<(RunAgentResult & { browseId?: string }) | null> {
  return withHandlerSpan('handler:browse', { chatId: params.chatId, customerName: params.customerName, message: params.message }, async (span) => {
    const started = Date.now();
    const steps: AgentStep[] = [];

    const entry = lookupBrowse(params.message);
    steps.push({
      kind: 'tool_call',
      name: 'lookup_browse',
      args: { message: params.message },
      result: { ok: true, data: { matched: entry?.id ?? null } },
      durationMs: 0,
    });

    if (!entry) {
      console.log(`[browse] no match — fall through`);
      span.setAttribute('browse.matched', false);
      return null;
    }

    console.log(`[browse] matched id=${entry.id}`);
    span.setAttribute('browse.matched', true);
    span.setAttribute('browse.id', entry.id);
    span.setAttribute('browse.url', entry.url);

    const text = renderBrowse(entry);
    steps.push({ kind: 'final_text', text });
    return { ...buildResult(text, steps, started), browseId: entry.id };
  });
}
