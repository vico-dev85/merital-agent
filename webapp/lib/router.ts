import type { CapabilityResult } from './capabilities/types';
import type { ConversationContext } from './conversation/state';
import { tryEscalationRules } from './capabilities/escalation-rules';
import { trySmalltalk } from './capabilities/smalltalk';
import { productQA } from './capabilities/product-qa';

// Top-level router. Takes an incoming message + loaded conversation state,
// returns a CapabilityResult that the webhook caller will deliver and persist.
//
// Order of operations matters:
//   1. Kill switch — if the human has taken over this chat, the bot stays silent
//   2. Rule-based escalation — catches obvious order/return/human-request cases before we burn LLM cost
//   3. Rule-based smalltalk — greetings and thanks, zero LLM cost
//   4. productQA (RAG + LLM) — everything else, the real brain
//
// Adding a new capability later (v1.1 policyQA, v2 orderStatus) means inserting another
// try-function into this sequence. No refactoring of existing capabilities required.
export async function route(
  message: string,
  context: ConversationContext
): Promise<CapabilityResult> {
  // 1. Kill switch
  if (context.bot_silent_until && new Date() < context.bot_silent_until) {
    return {
      action: 'silent',
      reason: 'bot_silent_until_active',
    };
  }

  // 2. Rule-based escalation
  const escalation = tryEscalationRules(message);
  if (escalation) return escalation;

  // 3. Rule-based smalltalk
  const smalltalk = trySmalltalk(message);
  if (smalltalk) return smalltalk;

  // 4. The main brain
  return productQA(message, context);
}
