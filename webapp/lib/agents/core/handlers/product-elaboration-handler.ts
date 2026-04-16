/**
 * product_elaboration handler — second micro-LLM handler in the series.
 *
 * Fires when the customer is in a clear product lane and asks for more
 * information about the active product ("תספר לי עוד", "למה זה עדיף",
 * "מה מיוחד בזה"). Instead of falling to legacy, this handler makes one
 * small LLM call (~300-500 tokens) with ONLY the active product's
 * database row as context and produces a short grounded Hebrew answer.
 *
 * The key architectural point: the system prompt is narrow and gives the
 * LLM nothing but the product it's supposed to talk about. It cannot
 * invent cross-product comparisons, cannot switch to a different product,
 * cannot invent features not in the description.
 *
 * Follows the same pattern as clarification-handler.ts. This is the second
 * of the "micro LLM" family — small, focused, structured output, narrow
 * context, zero agent-loop drift.
 */

import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { createServiceClient } from '@/lib/supabase/server';
import { TABLES } from '@/lib/supabase/schema';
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

type ProductRow = {
  sku: string;
  title: string;
  sell_price: number | null;
  retail_price: number | null;
  permalink_url: string | null;
  description: string | null;
  stock: number | null;
};

async function fetchProduct(sku: string): Promise<ProductRow | null> {
  const sb = createServiceClient();
  const { data } = await sb
    .from(TABLES.products)
    .select('sku, title, sell_price, retail_price, permalink_url, description, stock')
    .eq('sku', sku)
    .eq('is_active', true)
    .maybeSingle();
  return (data as ProductRow | null) ?? null;
}

const SYSTEM_PROMPT = `You are a knowledgeable rep at Merital, an Israeli water-filtration shop, answering on WhatsApp. The customer is asking for more details about a product they've already been shown.

${MERITAL_TONE}

GROUNDING RULES:
- Only use facts from the product data provided. NEVER invent specs, certifications, or comparisons.
- Do NOT change the price. Do NOT recommend a different product.
- If the customer asks something you cannot answer from the product data, say so honestly and offer to check with Yaakov.

Output: just the reply text, in Hebrew. Nothing else.`;

type ElaborationContext = {
  message: string;
  history: ConversationTurn[];
  activeProductSku: string;
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
};

export async function runProductElaborationHandler(
  params: ElaborationContext
): Promise<(RunAgentResult & { productSkus?: string[] }) | null> {
  return withHandlerSpan(
    'handler:product_elaboration',
    { chatId: params.chatId, customerName: params.customerName, message: params.message },
    async (span) => {
      const started = Date.now();
      const steps: AgentStep[] = [];

      // Load the active product row. If it doesn't exist → bail.
      const product = await fetchProduct(params.activeProductSku);
      if (!product) {
        span.setAttribute('elaboration.error', 'active_product_not_found');
        return null;
      }

      const price = product.sell_price || product.retail_price;
      const desc = product.description?.slice(0, 600) ?? '(no description available)';

      // Narrow context block — ONLY the active product
      const contextBlock = `Product data:
Title: ${product.title}
Price: ${price ? `₪${price}` : 'not available'}
Description: ${desc}
Stock: ${product.stock ?? 'unknown'}

Recent conversation (for tone):
${params.history.slice(-2).map((t) => `${t.role}: ${t.content.slice(0, 120)}`).join('\n')}

Customer's question: ${params.message}`;

      span.setAttribute('elaboration.sku', product.sku);
      span.setAttribute('elaboration.has_description', Boolean(product.description));

      let text: string;
      try {
        const result = await generateText({
          model: resolveModel(),
          system: SYSTEM_PROMPT,
          prompt: contextBlock,
          experimental_telemetry: {
            isEnabled: true,
            recordInputs: true,
            recordOutputs: true,
            functionId: `${params.config.id}-elaboration-handler`,
            metadata: {
              'langfuse.session.id': params.chatId,
              'langfuse.user.id': params.customerName ?? params.chatId,
              handler: 'product_elaboration',
              sku: product.sku,
            },
          },
        });
        text = result.text.trim();
      } catch (err) {
        console.error('[elaboration] LLM call failed:', err);
        return null;
      }

      if (!text) {
        span.setAttribute('elaboration.error', 'empty_llm_response');
        return null;
      }

      console.log(`[elaboration] sku=${product.sku} reply_length=${text.length}`);
      steps.push({
        kind: 'tool_call',
        name: 'elaborate_on_active_product',
        args: { sku: product.sku, message: params.message },
        result: { ok: true, data: { text_length: text.length } },
        durationMs: 0,
      });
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
        text,
        trace,
        escalated: false,
        topSearchResultSku: product.sku,
        productSkus: [product.sku],
      };
    }
  );
}
