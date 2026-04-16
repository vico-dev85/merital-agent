/**
 * escalation handler — strict deterministic, 0 tokens.
 *
 * Customer asked for a human ("אני רוצה לדבר עם נציג", "אפשר נציג", etc).
 * We:
 *   1. Reply with a templated, short, professional message
 *   2. Mark the conversation as escalated
 *   3. Silence the bot for 24h so a real human can take over without race
 *
 * This handler does NOT make an LLM call. It does NOT generate the message
 * dynamically. The message is a constant template so the bot's escalation
 * behavior is predictable and never drifts.
 *
 * Future: add a notification channel to actually ping Yaakov.
 * For now, the customer gets a clean handoff and the bot stops responding.
 */

import type { StoreConfig, ConversationTurn, RunAgentResult, AgentTrace, AgentStep } from '../types';
import { withHandlerSpan } from '@/lib/telemetry/span';

const ESCALATION_TEMPLATE =
  'אני מעביר את הפנייה ליעקב, הוא יחזור אליך בהקדם.\nאם זה דחוף אפשר גם להתקשר ל-055-966-1561.';

export async function runEscalationHandler(params: {
  message: string;
  history: ConversationTurn[];
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
}): Promise<RunAgentResult> {
  return withHandlerSpan('handler:escalation', { chatId: params.chatId, customerName: params.customerName, message: params.message }, async (span) => {
    const started = Date.now();
    const steps: AgentStep[] = [];

    span.setAttribute('escalation.template', true);
    span.setAttribute('escalation.reason', 'user_requested_human');

    const text = ESCALATION_TEMPLATE;
    steps.push({ kind: 'final_text', text });

    const trace: AgentTrace = {
      steps,
      totalTokens: 0,
      totalDurationMs: Date.now() - started,
      flags: {
        duplicate_query: false,
        no_results: false,
        stopped_at_max_steps: false,
        answered_without_search: true,
        escalated: true,
      },
      linkTokensFound: [],
      linkTokensInvalid: [],
    };

    return {
      text,
      trace,
      escalated: true,
      escalationReason: 'user_requested_human',
      escalationSummary: `Customer asked for a human: "${params.message.slice(0, 200)}"`,
      topSearchResultSku: null,
    };
  });
}
