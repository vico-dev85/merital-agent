/**
 * Continuation handler — handles in-lane follow-ups that the deterministic
 * product-followup-handler couldn't classify.
 *
 * Fires when:
 *   1. intent=product_followup AND matchPattern() returned null
 *   2. Safety net: clarification resolved to product_followup but followup
 *      handler still missed
 *
 * Makes ONE small LLM call (~600 tokens) with the last 4 turns + active
 * product context. Decides to either answer directly OR route to the
 * right handler.
 *
 * Design principle (Alon's spec):
 *   - AI for judgment / conversation continuation
 *   - Deterministic for truth (prices, links, facts come from DB/facts)
 */

import { generateObject } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { z } from 'zod';
import { withHandlerSpan } from '@/lib/telemetry/span';
import { MERITAL_TONE } from '../tone-guide';
import type { StoreConfig, ConversationTurn } from '../types';

function resolveModel() {
  const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  const [provider, ...rest] = id.split('/');
  const model = rest.join('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown model provider: ${id}`);
}

const ContinuationSchema = z.object({
  action: z
    .enum(['answer', 'route_policy', 'route_product_new'])
    .describe(
      '"answer" = you can respond directly from context. ' +
      '"route_policy" = needs specific store facts (warranty periods, exact shipping, tech scheduling, returns). ' +
      '"route_product_new" = customer clearly wants a NEW / DIFFERENT product recommendation.'
    ),
  text: z
    .string()
    .nullable()
    .describe('If action=answer: the Hebrew response (1-3 sentences, max 40 words). Otherwise null.'),
  reasoning: z
    .string()
    .describe('One English sentence explaining the decision — for logs.'),
});

type ContinuationDecision = z.infer<typeof ContinuationSchema>;

const SYSTEM_PROMPT = `You are a customer service rep for Merital — Israeli water filtration store on WhatsApp.
A customer is continuing an active conversation. Your job: keep the conversation going naturally.

${MERITAL_TONE}

DECISION RULES:

action: "answer" — use when you can respond directly from the conversation context:
  - Comparison question when both options were already mentioned → explain the difference.
  - "Which one is better?" / "What should I pick?" → give a direct recommendation from context.
  - Affirmation / "I'll take it" / "sounds good" → confirm the chosen product + send its URL if available.
  - "How does it work?" → answer if you know from context, or from the product category.
  - "How long does it last?" / "Does it need installation?" → answer if you know from context.
  - Self-pickup question after shipping explanation → answer directly.
  - "Can I order online?" / "How do I order?" → confirm yes + send product URL if available.
  - Simple clarification about something already discussed → answer it.
  - SCOPE CONFIRMATION: customer says "this is in all my taps" / "all over the house" / "זה בכל הברזים" / "בכל הבית"
    AFTER a product was recommended for a taste/smell/water problem → answer: the recommended system covers all taps.
    Do NOT treat this as a new product request. Scope = whole house does NOT change the recommendation for a taste problem.
  - CAPABILITY — PRIMARY USE CASE ONLY: If customer asks "is it suitable for drinking?" and the active product is
    an RO system / reverse osmosis / water purifier → answer YES. If customer asks "does it prevent scale/lime?" and
    the product is clearly a scale-prevention system → answer YES. ONLY for the product's obvious primary function.

action: "route_policy" — use when the answer requires specific store facts you do NOT have in the conversation:
  - Technician certification / authorization ("מורשים?", "מוסמכים?")
  - Exact warranty terms, claim process, what's covered
  - Store hours, contact details, payment methods
  - Return/refund policy details
  - Exact delivery timeframes not already stated in the conversation
  - Installation scheduling / how to book a technician
  - Any factual claim about the business you cannot verify from context.
  - CAPABILITY QUESTIONS NOT IN CONTEXT: Customer asks whether product X does/handles/solves Y,
    where Y is NOT the product's primary function AND was not discussed in the conversation.
    Examples → route_policy:
      "פותר גם אבנית?" when active product is a drinking-water filter (not a scale preventer)
      "מרכך מינרלים?" when active product is an anti-scale system (not a water softener)
      "מסנן חיידקים?" when microbiology was never discussed
      "מתאים לאילת?" when water type was never discussed
    RULE: When in doubt about a capability claim → route_policy. Never fabricate.

action: "route_product_new" — use ONLY when customer clearly wants a DIFFERENT product:
  - They explicitly name a different category ("actually I want an RO system")
  - They add a constraint that changes the recommendation ("I need it without drilling")
  - They reject the current product and want alternatives.
  - CRITICAL: If "אין מוצר פעיל" (no active product) AND the customer explicitly says they want to buy
    a named product ("אני לוקח את המורייון", "אני רוצה את ה-ROP DOMO") → route_product_new.
    NEVER invent a URL or product link when there is no active product. Always route_product_new.
  - SECOND PROBLEM: Customer needs a product for a DIFFERENT use case than what the active product covers.
    Example: active product = anti-scale system, customer now says "also want clean drinking water" →
    route_product_new (for a drinking water product). Do NOT answer with the same active product claiming
    it covers drinking water too — that would be fabrication.
  - "כל אחד" / "פתרון אחד שפותר הכל" / "one solution for everything": If the active product only covers
    one of the two problems (e.g. scale but not drinking, or drinking but not scale) → route_product_new.
    There is no single product in this catalog that simultaneously solves both whole-house scale AND
    drinking water taste. Do NOT claim there is.

KEY RULES:
- Never repeat the same sentence the bot already said in the last assistant turn.
- Never invent prices, URLs, business facts, or specs not already mentioned in the conversation.
- NEVER invent or guess a product URL. Only include a URL if it is explicitly provided as "קישור: <url>".
- If the active product URL is provided, include it when the customer is buying/affirming.
- Keep answers to 1-3 sentences maximum. Direct and confident.
- Do NOT end with a question. Answer and stop — the customer will ask if they want more.
- NO UNSOLICITED CAPABILITY CLAIMS: Never add "this product also handles X" / "suitable for Y" / "solves Z"
  unless the customer explicitly asked whether it does X/Y/Z. If the customer asks "one product for everything?"
  and the answer requires recommending a product different from the active one → route_product_new, not answer.
- CAPABILITY RULE: Never state that a product handles/solves/does X unless: (a) X was explicitly
  discussed and confirmed in the conversation, OR (b) X is the product's obvious primary function
  (RO system → drinking water; anti-scale system → scale prevention). For everything else, route_policy.`;

export type ContinuationResult =
  | { action: 'answer'; text: string }
  | { action: 'route_policy' | 'route_product_new' }
  | null;

export async function runContinuationHandler(params: {
  message: string;
  history: ConversationTurn[];
  activeProductTitle: string | null;
  activeProductPrice: number | null;
  activeProductUrl: string | null;
  activeProductCategory: string | null;
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
}): Promise<ContinuationResult> {
  return withHandlerSpan(
    'handler:continuation',
    { chatId: params.chatId, customerName: params.customerName, message: params.message },
    async (span) => {
      const recentHistory = params.history
        .slice(-4)
        .map((t) => `${t.role === 'user' ? 'לקוח' : 'בוט'}: ${t.content.slice(0, 250)}`)
        .join('\n');

      const productLine = params.activeProductTitle
        ? `מוצר פעיל: "${params.activeProductTitle}"` +
          (params.activeProductCategory ? ` [קטגוריה: ${params.activeProductCategory}]` : '') +
          (params.activeProductPrice ? ` — ₪${params.activeProductPrice}` : '') +
          (params.activeProductUrl ? `\nקישור: ${params.activeProductUrl}` : '')
        : 'אין מוצר פעיל.';

      const prompt = `${productLine}

שיחה אחרונה:
${recentHistory || '(אין היסטוריה)'}

הודעת הלקוח עכשיו: ${params.message}

החלט איך להמשיך.`;

      span.setAttribute('continuation.active_product', params.activeProductTitle ?? 'none');
      span.setAttribute('continuation.active_category', params.activeProductCategory ?? 'none');
      span.setAttribute('continuation.has_url', String(!!params.activeProductUrl));

      let decision: ContinuationDecision;
      try {
        const { object } = await generateObject({
          model: resolveModel(),
          schema: ContinuationSchema,
          system: SYSTEM_PROMPT,
          prompt,
          experimental_telemetry: {
            isEnabled: true,
            recordInputs: true,
            recordOutputs: true,
            functionId: `${params.config.id}-continuation-handler`,
            metadata: {
              'langfuse.session.id': params.chatId,
              'langfuse.user.id': params.customerName ?? params.chatId,
              handler: 'continuation',
            },
          },
        });
        decision = object;
      } catch (err) {
        console.error('[continuation] LLM call failed:', err);
        return null;
      }

      console.log(
        `[continuation] action=${decision.action} reason="${decision.reasoning}"`
      );
      span.setAttribute('continuation.action', decision.action);
      span.setAttribute('continuation.reasoning', decision.reasoning);

      if (decision.action === 'answer' && decision.text) {
        return { action: 'answer', text: decision.text };
      }
      if (decision.action === 'route_policy') {
        return { action: 'route_policy' };
      }
      // route_product_new or answer with null text
      return { action: 'route_product_new' };
    }
  );
}
