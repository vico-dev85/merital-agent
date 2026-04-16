/**
 * RAG fallback handler — fires when the decision map returns 'fallback'
 * (use_case unknown or confidence too low for a deterministic recommendation).
 *
 * Instead of a canned "I need one more detail" message, this handler:
 *   1. Embeds the customer's message with Cohere
 *   2. Retrieves the top-25 candidate products via pgvector cosine similarity
 *   3. Re-ranks with Cohere Rerank → top 3 products
 *   4. Makes ONE small LLM call (~600 tokens total) with only those 3 products
 *   5. Returns a grounded Hebrew answer that recommends one of the retrieved products
 *
 * Token budget: ~150 system + ~300 products + ~100 history + ~50 message = ~600 tokens.
 * Compare: legacy agent-loop = 14,500 tokens.
 *
 * Returns null when:
 *   - Vector search finds 0 results
 *   - LLM call fails
 * In both cases the caller falls back to the canned clarification message.
 */

import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { embedSingleQuery } from '@/lib/cohere/embed';
import { rerankCohere } from '@/lib/cohere/rerank';
import { createServiceClient } from '@/lib/supabase/server';
import { withHandlerSpan } from '@/lib/telemetry/span';
import { MERITAL_TONE } from '../tone-guide';
import type { StoreConfig, ConversationTurn, RunAgentResult, AgentTrace, AgentStep } from '../types';

const TOP_K_VECTOR = 25;
const TOP_N_RERANK = 3;

function resolveModel() {
  const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  const [provider, ...rest] = id.split('/');
  const model = rest.join('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown model provider: ${id}`);
}

type CandidateRow = {
  sku: string;
  title: string;
  one_line_he: string | null;
  short_description: string | null;
  sell_price: number | null;
  retail_price: number | null;
  permalink_url: string | null;
  product_type: string | null;
  tags: Record<string, string[]> | null;
  similarity: number;
};

// Signals that the customer wants REPLACEMENT PARTS, not a new system.
// When matched, force product_type_filter='replacement_part' in pgvector search.
const PARTS_SIGNALS =
  /(?:להחלפה|ערכת\s*החלפה|חלקי\s*חילוף|מחסנית|ממברנ|קרטרידג|cartridge|החלפת?\s*(?:פילטר|מסנן|סנן)|סט\s*שנתי|חלף|חלפים|חידוש|ערכה\s*ל)/i;

// Family → tag compatibility filter.
// Products tagged for a DIFFERENT system are excluded when a family is active.
const FAMILY_TAG_FILTERS: Record<string, { tagKey: string; requiredValue: string }> = {
  tami4_primo:     { tagKey: 'תואם', requiredValue: 'תמי4' },
  tami4_family:    { tagKey: 'תואם', requiredValue: 'תמי4' },
  tami4_bubblebar: { tagKey: 'תואם', requiredValue: 'תמי4' },
  tami4_edge:      { tagKey: 'תואם', requiredValue: 'תמי4' },
  tami4_generic:   { tagKey: 'תואם', requiredValue: 'תמי4' },
  rop_domo:        { tagKey: 'תואם', requiredValue: 'אוסמוזה הפוכה' },
  aquaphor:        { tagKey: 'תואם', requiredValue: 'אוסמוזה הפוכה' },
  noga:            { tagKey: 'מותג', requiredValue: 'Noga Water' },
  microfilter:     { tagKey: 'מותג', requiredValue: 'מיקרופילטר / Microfilter' },
  amiad_sapir:     { tagKey: 'תואם', requiredValue: 'עמיעד' },
  amiad_generic:   { tagKey: 'תואם', requiredValue: 'עמיעד' },
  olympic:         { tagKey: 'תואם', requiredValue: 'מיני בר' },
  klearbar:        { tagKey: 'תואם', requiredValue: 'מיני בר' },
};

// Soft tag filter: only exclude products explicitly tagged for a DIFFERENT system.
// Products with no tags pass through (we don't want to over-filter).
function isCompatibleWithFamily(
  tags: Record<string, string[]> | null | undefined,
  familyId: string
): boolean {
  const filter = FAMILY_TAG_FILTERS[familyId];
  if (!filter) return true; // unknown family → don't filter
  if (!tags || Object.keys(tags).length === 0) return true; // no tags → allow

  const tagValues = tags[filter.tagKey];
  if (!tagValues || tagValues.length === 0) return true; // tag key absent → allow

  // Block only if explicitly tagged for a DIFFERENT system (not the required one)
  return tagValues.some(
    (v) => v.includes(filter.requiredValue) || filter.requiredValue.includes(v)
  );
}

type ScoredProduct = {
  sku: string;
  title: string;
  oneLine: string;
  price: number | null;
  url: string;
  score: number;
};

const SYSTEM_PROMPT = `You are a knowledgeable shop assistant at Merital, an Israeli water-filtration store, answering on WhatsApp.
The customer sent a question that our catalog router couldn't automatically categorize.
I ran a semantic search and found the products below. Use them to give a grounded, helpful answer.

${MERITAL_TONE}

CRITICAL RULES:
- Recommend the FIRST product in the list as your primary answer unless it clearly doesn't fit — it is the most relevant result from the search.
- NEVER invent a product not in this list. If none fit the customer's need, say so honestly and ask ONE targeted question.
- Include the product link on its own line at the end of your reply (copy it exactly as given).
- Do NOT use asterisks (*) or markdown formatting of any kind — plain text only.
- Do NOT say "I searched", "according to our catalog", or anything meta about the process.`;

function buildContextBlock(
  products: ScoredProduct[],
  history: ConversationTurn[],
  message: string
): string {
  const productLines = products.map((p, i) =>
    `${i + 1}. ${p.title}\n   ${p.oneLine}${p.price ? `\n   מחיר: ₪${p.price}` : ''}\n   ${p.url}`
  ).join('\n\n');

  const historyLines = history.slice(-2)
    .map(t => `${t.role === 'user' ? 'לקוח' : 'נציג'}: ${t.content.slice(0, 100)}`)
    .join('\n');

  return [
    'מוצרים רלוונטיים מהקטלוג (ממוינים לפי רלוונטיות):',
    '',
    productLines,
    '',
    history.length > 0 ? `שיחה אחרונה:\n${historyLines}\n` : '',
    `שאלת הלקוח: ${message}`,
  ].filter(Boolean).join('\n');
}

export async function runRagFallbackHandler(params: {
  message: string;
  history: ConversationTurn[];
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
  /** Family identified from the customer's message — narrows search to compatible parts. */
  activeFamilyId?: string | null;
  /** Caller can force a product_type filter (bypasses the message-signal heuristic). */
  forceProductTypeFilter?: string | null;
}): Promise<(RunAgentResult & { productSkus?: string[] }) | null> {
  return withHandlerSpan(
    'handler:rag_fallback',
    { chatId: params.chatId, customerName: params.customerName, message: params.message },
    async (span) => {
      const started = Date.now();
      const steps: AgentStep[] = [];

      // Infer product_type filter from the message:
      // - Caller-forced filter takes precedence (e.g. owns+parts fast-path)
      // - Replacement/parts signals → 'replacement_part' (avoids surfacing new systems)
      // - Otherwise → null (no filter, let rerank decide)
      const productTypeFilter = params.forceProductTypeFilter !== undefined
        ? params.forceProductTypeFilter
        : (PARTS_SIGNALS.test(params.message) ? 'replacement_part' : null);
      if (productTypeFilter) {
        console.log(`[rag-fallback] parts-signal detected → product_type_filter=${productTypeFilter}`);
      }
      if (params.activeFamilyId) {
        console.log(`[rag-fallback] activeFamilyId=${params.activeFamilyId}`);
      }

      // ── Step 1: Embed the query ──────────────────────────────────────────
      let queryEmbedding: number[];
      try {
        queryEmbedding = await embedSingleQuery(params.message);
      } catch (err) {
        console.error('[rag-fallback] embed failed:', err);
        return null;
      }

      steps.push({
        kind: 'tool_call',
        name: 'embed_query',
        args: { query: params.message },
        result: { ok: true, data: { dim: queryEmbedding.length } },
        durationMs: 0,
      });

      // ── Step 2: pgvector similarity search ──────────────────────────────
      const supabase = createServiceClient();
      const { data, error } = await supabase.rpc('merital_search_products', {
        query_embedding: queryEmbedding,
        top_k: TOP_K_VECTOR,
        product_type_filter: productTypeFilter,
      });

      if (error || !data) {
        console.error('[rag-fallback] pgvector RPC error:', error);
        return null;
      }

      let candidates = (data ?? []) as CandidateRow[];
      if (candidates.length === 0) {
        span.setAttribute('rag.status', 'no_vector_results');
        return null;
      }

      // ── Step 2b: Family tag post-filter (soft) ───────────────────────────
      // When the customer mentioned a specific system (e.g. "I have a MicroFilter M9"),
      // exclude products tagged for incompatible systems. Falls back to unfiltered if
      // fewer than 3 candidates remain after filtering.
      if (params.activeFamilyId) {
        const filtered = candidates.filter((c) =>
          isCompatibleWithFamily(c.tags, params.activeFamilyId!)
        );
        if (filtered.length >= 3) {
          console.log(
            `[rag-fallback] family filter (${params.activeFamilyId}): ${candidates.length} → ${filtered.length}`
          );
          candidates = filtered;
        } else {
          console.log(
            `[rag-fallback] family filter too aggressive (${filtered.length} left) — keeping unfiltered`
          );
        }
      }

      span.setAttribute('rag.vector_candidates', candidates.length);
      steps.push({
        kind: 'tool_call',
        name: 'vector_search',
        args: { query: params.message, top_k: TOP_K_VECTOR },
        result: { ok: true, data: { count: candidates.length } },
        durationMs: 0,
      });

      // ── Step 3: Cohere Rerank ────────────────────────────────────────────
      const rerankInputs = candidates.map(c => ({
        id: c.sku,
        text: `${c.title}. ${c.one_line_he ?? c.short_description ?? ''}`.trim(),
      }));

      let reranked: Array<{ id: string; score: number }>;
      try {
        reranked = await rerankCohere(params.message, rerankInputs, TOP_N_RERANK);
      } catch (err) {
        console.warn('[rag-fallback] rerank failed, using vector order:', err);
        reranked = candidates.slice(0, TOP_N_RERANK).map(c => ({
          id: c.sku,
          score: c.similarity,
        }));
      }

      const bySku = new Map(candidates.map(c => [c.sku, c]));
      const topProducts: ScoredProduct[] = reranked
        .map(r => {
          const c = bySku.get(r.id);
          if (!c) return null;
          return {
            sku: c.sku,
            title: c.title,
            oneLine: c.one_line_he ?? c.short_description ?? '',
            price: c.sell_price || c.retail_price || null,
            url: c.permalink_url ? `https://www.${params.config.domain}/${c.permalink_url.startsWith('page/') ? c.permalink_url : `p/${c.permalink_url}`}` : '',
            score: r.score,
          };
        })
        .filter((p): p is ScoredProduct => p !== null && p.url !== '');

      if (topProducts.length === 0) {
        span.setAttribute('rag.status', 'no_reranked_with_url');
        return null;
      }

      console.log(`[rag-fallback] top products: ${topProducts.map(p => `${p.sku}(${p.score.toFixed(3)})`).join(', ')}`);
      span.setAttribute('rag.top_sku', topProducts[0].sku);
      span.setAttribute('rag.top_score', topProducts[0].score);

      steps.push({
        kind: 'tool_call',
        name: 'rerank',
        args: { query: params.message, top_n: TOP_N_RERANK },
        result: { ok: true, data: { skus: topProducts.map(p => p.sku) } },
        durationMs: 0,
      });

      // ── Step 4: Micro-LLM call ───────────────────────────────────────────
      const contextBlock = buildContextBlock(topProducts, params.history, params.message);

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
            functionId: `${params.config.id}-rag-fallback`,
            metadata: {
              'langfuse.session.id': params.chatId,
              'langfuse.user.id': params.customerName ?? params.chatId,
              handler: 'rag_fallback',
              top_sku: topProducts[0].sku,
              top_score: topProducts[0].score,
            },
          },
        });
        text = result.text.trim();
      } catch (err) {
        console.error('[rag-fallback] LLM call failed:', err);
        return null;
      }

      if (!text) {
        span.setAttribute('rag.status', 'empty_llm_response');
        return null;
      }

      console.log(`[rag-fallback] top_sku=${topProducts[0].sku} reply_length=${text.length}`);
      steps.push({ kind: 'final_text', text });

      const trace: AgentTrace = {
        steps,
        totalTokens: 0,
        totalDurationMs: Date.now() - started,
        flags: {
          duplicate_query: false,
          no_results: false,
          stopped_at_max_steps: false,
          answered_without_search: false,
          escalated: false,
        },
        linkTokensFound: [],
        linkTokensInvalid: [],
      };

      return {
        text,
        trace,
        escalated: false,
        topSearchResultSku: topProducts[0].sku,
        productSkus: [topProducts[0].sku],
      };
    }
  );
}
