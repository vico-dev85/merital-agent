/**
 * clarification handler — tiny micro-LLM disambiguator.
 *
 * When the rule classifier + LLM classifier + all specialized handlers can't
 * confidently route a message, this handler makes ONE small LLM call
 * (~400-600 tokens total) to produce a structured decision:
 *
 *   1. RESOLVED_INTENT — "I can classify this given the context" → re-route
 *      through productQA with the resolved intent
 *   2. CLARIFY — "I need ONE targeted question in Hebrew to disambiguate"
 *      → emit that question as the reply
 *   3. ESCALATE — "this is pushback / complaint / out-of-scope"
 *      → route through the escalation handler
 *
 * The design is narrow on purpose: the LLM is NOT asked to answer the
 * customer's question. It's only asked to DECIDE what kind of answer
 * is appropriate. That's why the prompt is small and the output is
 * structured — we're using an LLM as a typed function, not as an agent.
 *
 * This is the first of several "micro LLM" handlers we'll build for the
 * middle ground between rigid patterns and the heavy legacy agent. The
 * pattern will repeat for: product-elaboration (tell me more), comparison
 * (what's the difference), objection-handling, and multi-signal slot
 * refinement.
 */

import { generateObject } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { z } from 'zod';
import { withHandlerSpan } from '@/lib/telemetry/span';
import { MERITAL_TONE } from '../tone-guide';
import type { StoreConfig, ConversationTurn, RunAgentResult, AgentTrace, AgentStep } from '../types';

function resolveModel() {
  const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  const [provider, ...rest] = id.split('/');
  const model = rest.join('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown model: ${id}`);
}

const ClarificationSchema = z.object({
  resolution: z
    .enum(['resolved_intent', 'clarify', 'escalate'])
    .describe('How to route this message'),
  resolved_intent: z
    .enum([
      'product_new',
      'product_followup',
      'policy',
      'guide',
      'browse',
      'escalation',
      'greeting',
    ])
    .nullable()
    .describe('If resolution is resolved_intent, which intent'),
  clarifying_question: z
    .string()
    .nullable()
    .describe('If resolution is clarify, the Hebrew question to ask (max 15 words, direct, non-salesy)'),
  reasoning: z
    .string()
    .describe('One sentence explaining the decision — for debugging'),
});

type ClarificationDecision = z.infer<typeof ClarificationSchema>;

const SYSTEM_PROMPT = `You are a conversation router for Merital — a Hebrew WhatsApp water-filtration shop bot.

${MERITAL_TONE}


A customer message arrived that the primary routing layer could not confidently classify. Your job is to produce ONE of three outputs, in JSON:

1. RESOLVED_INTENT — use when the conversation CONTEXT makes the intent clear even though the message alone is ambiguous.
   - Pick the intent from: product_new, product_followup, policy, guide, browse, escalation, greeting
   - Example: active product is "Tami4 filter ₪89", last bot action was product_recommended, customer says "זה לא תקלה זה החלפה רגילה" → resolved_intent: product_followup (they're saying yes they want the filter, it's a routine replacement, not a broken unit)
   - Example: last bot action was policy_answered about shipping, customer says "אז מה עושים עכשיו?" → resolved_intent: product_new (they want a product after the policy context)

2. CLARIFY — use ONLY when the message is genuinely unresolvable without one specific fact, and no context helps at all.
   - This should be RARE. Most messages can be resolved with context.
   - "יש לכם X?" → resolved_intent: browse or product_new (NOT clarify)
   - "צריך X?" with active product → resolved_intent: product_followup
   - Only clarify for truly ambiguous messages like "יש לי בעיה" with zero context
   - Provide the exact Hebrew question, direct, maximum 12 words, no sales language

3. ESCALATE — use when the message is a complaint, hostile language, or truly out-of-scope.
   - Example: "אני לא מרוצה" / "השירות שלכם דפוק" / "רוצה החזר" → escalate

CRITICAL RULES:
- You are NOT answering the customer. You are ROUTING.
- Prefer RESOLVED_INTENT when context provides enough signal. CLARIFY only when genuinely uncertain.
- Never invent product names, prices, or URLs.
- Reasoning must be one short sentence, in English, for logs.

Return the JSON object.`;

// ── Main handler ──────────────────────────────────────────────────────────
type ClarifyCtx = {
  message: string;
  history: ConversationTurn[];
  activeProductTitle: string | null;
  activeProductPrice: number | null;
  lastBotAction: string | null;
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
};

export type ClarificationResult = {
  status: 'resolved_intent' | 'clarify' | 'escalate';
  intent?: ClarificationDecision['resolved_intent'];
  question?: string;
  reasoning: string;
  // Compatible shape for the caller to emit as a reply if status=clarify
  asRunAgentResult?: RunAgentResult;
};

export async function runClarificationHandler(
  params: ClarifyCtx
): Promise<ClarificationResult> {
  return withHandlerSpan(
    'handler:clarification',
    { chatId: params.chatId, customerName: params.customerName, message: params.message },
    async (span) => {
      const started = Date.now();
      const steps: AgentStep[] = [];

      // Build the narrow context block. Only what the LLM needs to route.
      const recentHistory = params.history
        .slice(-4)
        .map((t) => `${t.role}: ${t.content.slice(0, 150)}`)
        .join('\n');

      const activeProductLine = params.activeProductTitle
        ? `Active product in conversation: "${params.activeProductTitle}"${params.activeProductPrice ? ` (₪${params.activeProductPrice})` : ''}`
        : 'No active product in conversation.';

      const lastActionLine = `Last bot action: ${params.lastBotAction ?? 'unknown'}`;

      const prompt = `${activeProductLine}
${lastActionLine}

Recent conversation:
${recentHistory || '(no history — first turn)'}

Current customer message: ${params.message}

Decide how to route this message.`;

      span.setAttribute('clarify.active_product', params.activeProductTitle ?? 'none');
      span.setAttribute('clarify.last_bot_action', params.lastBotAction ?? 'unknown');

      let decision: ClarificationDecision;
      try {
        const { object } = await generateObject({
          model: resolveModel(),
          schema: ClarificationSchema,
          system: SYSTEM_PROMPT,
          prompt,
          experimental_telemetry: {
            isEnabled: true,
            recordInputs: true,
            recordOutputs: true,
            functionId: `${params.config.id}-clarification-handler`,
            metadata: {
              'langfuse.session.id': params.chatId,
              'langfuse.user.id': params.customerName ?? params.chatId,
              handler: 'clarification',
            },
          },
        });
        decision = object;
      } catch (err) {
        console.error('[clarification] LLM call failed:', err);
        // Graceful fallback — if the micro-LLM fails, escalate.
        return {
          status: 'escalate',
          reasoning: 'clarification LLM call errored',
        };
      }

      console.log(
        `[clarification] resolution=${decision.resolution}` +
          (decision.resolved_intent ? ` intent=${decision.resolved_intent}` : '') +
          ` reason="${decision.reasoning}"`
      );
      span.setAttribute('clarify.resolution', decision.resolution);
      span.setAttribute('clarify.reasoning', decision.reasoning);
      if (decision.resolved_intent) span.setAttribute('clarify.intent', decision.resolved_intent);

      steps.push({
        kind: 'tool_call',
        name: 'clarification_decide',
        args: {
          message: params.message,
          active_product: params.activeProductTitle,
          last_bot_action: params.lastBotAction,
        },
        result: { ok: true, data: decision },
        durationMs: 0,
      });

      // ── Shape the result for each resolution ─────────────────────────
      if (decision.resolution === 'resolved_intent' && decision.resolved_intent) {
        return {
          status: 'resolved_intent',
          intent: decision.resolved_intent,
          reasoning: decision.reasoning,
        };
      }

      if (decision.resolution === 'clarify' && decision.clarifying_question) {
        const text = decision.clarifying_question;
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
            escalated: false,
          },
          linkTokensFound: [],
          linkTokensInvalid: [],
        };
        return {
          status: 'clarify',
          question: text,
          reasoning: decision.reasoning,
          asRunAgentResult: {
            text,
            trace,
            escalated: false,
            topSearchResultSku: null,
          },
        };
      }

      // escalate fallback
      return {
        status: 'escalate',
        reasoning: decision.reasoning,
      };
    }
  );
}
