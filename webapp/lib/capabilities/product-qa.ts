import { getTenantConfig } from '../agents/core/tenant-registry';
import { createServiceClient } from '../supabase/server';
import { TABLES } from '../supabase/schema';
import { classifyIntent } from '../agents/core/intent-classifier';
import { runPolicyHandler } from '../agents/core/handlers/policy-handler';
import { runProductNewHandler, detectDualNeedPriority } from '../agents/core/handlers/product-new-handler';
import { runProductFollowupHandler, AFFIRM_PRODUCT_REDIRECT } from '../agents/core/handlers/product-followup-handler';
import { runProductFollowupAgent } from '../agents/core/handlers/product-followup-agent';
import type { FollowupAgentOutput } from '../agents/core/handlers/product-followup-agent';
import { runGuideHandler } from '../agents/core/handlers/guide-handler';
import { runBrowseHandler } from '../agents/core/handlers/browse-handler';
import { runEscalationHandler } from '../agents/core/handlers/escalation-handler';
import { runClarificationHandler } from '../agents/core/handlers/clarification-handler';
import { runContinuationHandler } from '../agents/core/handlers/continuation-handler';
import type { CapabilityResult } from './types';
import type { ConversationContext } from '../conversation/state';
import type { RetrievedProduct, EscalationReason } from '../rag/types';

const CAPABILITY_NAME = 'productQA';
const DEFAULT_TENANT_ID = 'merital';

function mapEscalationReason(reason: string): EscalationReason {
  switch (reason) {
    case 'order_status': return 'order_status';
    case 'refund':
    case 'damaged_goods': return 'returns';
    case 'complaint': return 'complaint';
    case 'out_of_scope': return 'out_of_scope';
    case 'user_requested_human': return 'human_request';
    case 'unresolved_after_search':
    case 'price_negotiation':
    default:
      return 'low_confidence';
  }
}

async function fetchProductsBySkus(skus: string[]): Promise<RetrievedProduct[]> {
  if (skus.length === 0) return [];
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLES.products)
    .select('sku, title, short_description, description_plain, category, more_categories, tags, retail_price, sell_price, stock, permalink_url, image_urls')
    .in('sku', skus)
    .eq('is_active', true);

  if (error || !data) {
    console.warn('[productQA] fetchProductsBySkus error:', error);
    return [];
  }

  const bySku = new Map<string, RetrievedProduct>();
  for (const row of data) {
    bySku.set(row.sku, {
      sku: row.sku,
      title: row.title,
      short_description: row.short_description,
      description_plain: row.description_plain,
      category: row.category,
      more_categories: row.more_categories ?? [],
      tags: (row.tags as Record<string, string[]>) ?? {},
      retail_price: row.retail_price ? Number(row.retail_price) : null,
      sell_price: row.sell_price ? Number(row.sell_price) : null,
      stock: row.stock ?? null,
      permalink_url: row.permalink_url,
      image_urls: row.image_urls ?? [],
      similarity: 1.0,
    });
  }

  return skus.map((sku) => bySku.get(sku)).filter((p): p is RetrievedProduct => p !== undefined);
}


export async function productQA(
  message: string,
  context: ConversationContext
): Promise<CapabilityResult> {
  const startTotal = Date.now();

  try {
    const config = getTenantConfig(DEFAULT_TENANT_ID);

    // ─── Phase 0: Pre-classifier browse check ────────────────────────────
    // The browse handler is pure regex — runs before any LLM call, costs 0.
    // We check it unconditionally here so that new browse entries (info pages,
    // filter-finder, etc.) can match even when the intent classifier would
    // route to policy or product_new. If browse matches, short-circuit.
    // Follow-up context guard: don't intercept with browse when the customer
    // is clearly continuing a conversation (active_context set, short message).
    const linkedSkus = (context.active_context as any)?.linked_product_skus;
    const isFollowup =
      Array.isArray(linkedSkus) && linkedSkus.length > 0 &&
      message.trim().split(/\s+/).length <= 6;
    // Comparison questions ("מה ההבדל בין X ל-Y?") are for the policy handler's
    // get_category_guide tool — don't let browse intercept them.
    const isComparison = /(?:מה\s*ה?הבדל|הבדל\s*בין|מה\s*עדיף|מה\s*יותר\s*טוב)/i.test(message);
    if (!isFollowup && !isComparison) {
      const earlyBrowse = await runBrowseHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
      });
      if (earlyBrowse) {
        const totalMs = Date.now() - startTotal;
        return {
          action: 'answer',
          text: earlyBrowse.text,
          products: [],
          capability: CAPABILITY_NAME,
          metadata: {
            tenant: config.id,
            model: 'none',
            agent_trace: earlyBrowse.trace,
            handler: 'browse',
            intent: 'browse',
            intent_from_llm: false,
            browse_id: (earlyBrowse as any).browseId ?? null,
            total_ms: totalMs,
          },
        };
      }
    }

    // ─── Phase 1: Intent classifier + specialized handlers ──────────────
    // Route policy questions through a focused small-prompt handler.
    // Everything else falls through to the existing monolithic agent.
    const intentResult = await classifyIntent(message, context.history);
    console.log(`[productQA] intent=${intentResult.intent} (${intentResult.fromLLM ? 'llm' : 'rule'}, ${intentResult.latencyMs}ms)`);

    // Greeting that slipped past trySmalltalk (e.g. 3-word opener like "אהלן שלום מריטל")
    if (intentResult.intent === 'greeting') {
      return { action: 'answer', text: 'היי! במה אפשר לעזור?', products: [], capability: CAPABILITY_NAME };
    }

    // Route escalation intent through the deterministic escalation handler.
    // 0 tokens. Returns a templated handoff message + marks conversation
    // as escalated. NEVER uses the LLM — escalation must be predictable.
    if (intentResult.intent === 'escalation') {
      const result = await runEscalationHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
      });
      const totalMs = Date.now() - startTotal;
      return {
        action: 'escalate',
        text: result.text,
        reason: 'human_request',
        capability: CAPABILITY_NAME,
        metadata: {
          tenant: config.id,
          model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
          agent_trace: result.trace,
          handler: 'escalation',
          intent: intentResult.intent,
          intent_from_llm: intentResult.fromLLM,
          escalation_summary: result.escalationSummary,
          total_ms: totalMs,
        },
      };
    }

    if (intentResult.intent === 'order') {
      const orderText = 'הזמנות נשלחות תוך 3–5 ימי עסקים. אם ההזמנה כבר נשלחה, תקבל/י הודעה עם מספר מעקב לנייד.\n\nרוצה שאעביר ליעקב לבדוק את הסטטוס הספציפי שלך?';
      return {
        action: 'answer',
        text: orderText,
        products: [],
        capability: CAPABILITY_NAME,
        metadata: {
          tenant: config.id,
          model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
          handler: 'order',
          intent: intentResult.intent,
          intent_from_llm: intentResult.fromLLM,
          total_ms: Date.now() - startTotal,
        },
      };
    }

    if (intentResult.intent === 'policy') {
      const result = await runPolicyHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
      });

      const totalMs = Date.now() - startTotal;
      const metadata = {
        tenant: config.id,
        model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
        agent_trace: result.trace,
        handler: 'policy',
        intent: intentResult.intent,
        intent_from_llm: intentResult.fromLLM,
        total_ms: totalMs,
      };

      if (result.escalated) {
        return {
          action: 'escalate',
          text: result.text || 'אני מעביר את הפנייה ליעקב, הוא יחזור אליך בהקדם.',
          reason: mapEscalationReason(result.escalationReason ?? 'unresolved_after_search'),
          capability: CAPABILITY_NAME,
          metadata: { ...metadata, escalation_summary: result.escalationSummary },
        };
      }

      return {
        action: 'answer',
        text: result.text,
        products: [],
        capability: CAPABILITY_NAME,
        metadata,
      };
    }

    // Route product_new intent through specialized handler with structured decisions.
    // Tami4 replacement is now encoded in the decision map (slot-based lookup).
    if (intentResult.intent === 'product_new') {
      const result = await runProductNewHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
        activeContext: context.active_context,
      });

      // Fetch the actual product rows for the card layer
      const productSkus = result.productSkus ?? [];
      const products = productSkus.length > 0
        ? await fetchProductsBySkus(productSkus)
        : [];

      const totalMs = Date.now() - startTotal;
      const metadata = {
        tenant: config.id,
        model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
        agent_trace: result.trace,
        handler: 'product_new',
        intent: intentResult.intent,
        intent_from_llm: intentResult.fromLLM,
        decision: result.decision,
        recommendation: result.recommendation,
        confirmed_install_constraint: result.confirmedInstallConstraint ?? null,
        confirmed_home_type: result.confirmedHomeType ?? null,
        constraint_question_asked: result.constraintQuestionAsked ?? false,
        total_ms: totalMs,
      };

      return {
        action: 'answer',
        text: result.text,
        products,
        capability: CAPABILITY_NAME,
        metadata,
        followupMessages: result.followupMessages,
      };
    }

    // Route browse intent through the deterministic browse handler. It maps
    // "show me your X" / "what categories do you have" to a verified
    // category URL from browse-map.ts. Returns null if no map entry matched.
    // On null: redirect to product_new (deterministic, grounded) rather than
    // falling through to the legacy agent (which can hallucinate products/promos).
    if (intentResult.intent === 'browse') {
      const browse = await runBrowseHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
      });
      if (browse) {
        const totalMs = Date.now() - startTotal;
        return {
          action: 'answer',
          text: browse.text,
          products: [],
          capability: CAPABILITY_NAME,
          metadata: {
            tenant: config.id,
            model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
            agent_trace: browse.trace,
            handler: 'browse',
            intent: intentResult.intent,
            intent_from_llm: intentResult.fromLLM,
            browse_id: (browse as { browseId?: string }).browseId ?? null,
            total_ms: totalMs,
          },
        };
      }
      // Browse map had no entry for this message. Fall through to product_new
      // so the slot extractor can pick up the use_case and return a grounded
      // recommendation instead of risking legacy-agent hallucination.
      console.log(`[productQA] browse miss — redirecting to product_new`);
      const browseAsNew = await runProductNewHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
        activeContext: context.active_context,
      });
      const productSkusBrowse = browseAsNew.productSkus ?? [];
      const productsBrowse = productSkusBrowse.length > 0 ? await fetchProductsBySkus(productSkusBrowse) : [];
      const totalMsBrowse = Date.now() - startTotal;
      return {
        action: 'answer',
        text: browseAsNew.text,
        products: productsBrowse,
        capability: CAPABILITY_NAME,
        followupMessages: browseAsNew.followupMessages,
        metadata: {
          tenant: config.id,
          model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
          agent_trace: browseAsNew.trace,
          handler: 'browse_miss→product_new',
          intent: intentResult.intent,
          intent_from_llm: intentResult.fromLLM,
          decision: browseAsNew.decision,
          recommendation: browseAsNew.recommendation,
          total_ms: totalMsBrowse,
        },
      };
    }

    // Route guide intent through the strict deterministic guide handler.
    // It looks up against a verified guide map and ONLY returns confident
    // matches. No LLM, no paraphrasing, no invented URLs. If no confident
    // match exists, returns an honest "couldn't find one" + escalate offer.
    if (intentResult.intent === 'guide') {
      const guide = await runGuideHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
        activeGuideId: typeof context.active_context.active_guide_id === 'string'
          ? context.active_context.active_guide_id : null,
        activeSku: typeof context.active_context.confirmed_product_sku === 'string'
          ? context.active_context.confirmed_product_sku
          : typeof context.active_context.candidate_product_sku === 'string'
          ? context.active_context.candidate_product_sku
          : typeof context.active_context.active_product_sku === 'string'
          ? context.active_context.active_product_sku
          : null,
      });
      const totalMs = Date.now() - startTotal;
      return {
        action: 'answer',
        text: guide.text,
        products: [],
        capability: CAPABILITY_NAME,
        metadata: {
          tenant: config.id,
          model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
          agent_trace: guide.trace,
          handler: 'guide',
          intent: intentResult.intent,
          intent_from_llm: intentResult.fromLLM,
          guide_id: (guide as { guideId?: string }).guideId ?? null,
          total_ms: totalMs,
        },
      };
    }

    // Route product_followup intent.
    //
    // PRIMARY PATH: agent-loop — LLM receives pre-resolved product context and
    // returns a structured action (send_link / answer / escalate / clarify /
    // search_new). Handles conversation judgment. Product selection for
    // search_new still routes through the decision map via runProductNewHandler.
    //
    // FALLBACK PATH: legacy deterministic handler — stays in the codebase as a
    // safety net. Used when the agent returns null or throws.
    if (intentResult.intent === 'product_followup') {
      // ── Agent path ──────────────────────────────────────────────────────────
      let agentOutput: FollowupAgentOutput | null = null;
      try {
        agentOutput = await runProductFollowupAgent({
          message,
          history: context.history,
          config,
          chatId: context.chat_id,
          customerName: context.customer_name,
          activeContext: context.active_context,
        });
      } catch (agentErr) {
        console.warn('[productQA] followup-agent threw, falling back to legacy handler:', agentErr);
      }

      if (agentOutput) {
        const linkedSkus = Array.isArray(context.active_context.linked_product_skus)
          ? (context.active_context.linked_product_skus as string[]) : [];
        const candidateSku =
          typeof context.active_context.candidate_product_sku === 'string'
            ? context.active_context.candidate_product_sku
            : typeof context.active_context.active_product_sku === 'string'
              ? context.active_context.active_product_sku
              : null;

        // search_new → product selection stays deterministic via decision map
        if (agentOutput.action === 'search_new' && agentOutput.search_query) {
          const [budgetPart] = agentOutput.search_query.split('|');
          const isAlternatives = budgetPart === 'alternatives';
          const newMessage = isAlternatives ? message : `${message} [${budgetPart}]`;
          const excludeSkus = isAlternatives
            ? Array.from(new Set([...(candidateSku ? [candidateSku] : []), ...linkedSkus]))
            : [];
          console.log(`[productQA] followup-agent search_new: query="${agentOutput.search_query}"`);
          const newResult = await runProductNewHandler({
            message: newMessage,
            history: context.history,
            config,
            chatId: context.chat_id,
            customerName: context.customer_name,
            refinementMode: true,
            ...(excludeSkus.length > 0 ? { excludeSkus } : {}),
            activeContext: context.active_context,
          });
          const newSkus = newResult.productSkus ?? [];
          const newProducts = newSkus.length > 0 ? await fetchProductsBySkus(newSkus) : [];

          // Fix F: budget_down recycling guard — if the cheapest product found is
          // exactly the product the customer is already looking at, don't send it again.
          const isBudgetDown = budgetPart === 'budget=cheap';
          const activeSku = candidateSku ?? (context.active_context.confirmed_product_sku as string | undefined) ?? null;
          const returnedSku = newSkus[0] ?? null;
          if (isBudgetDown && returnedSku && activeSku && returnedSku === activeSku) {
            const noCheaperText = 'זה הכי זול שיש לנו בקטגוריה הזו.';
            return {
              action: 'answer',
              text: noCheaperText,
              products: [],
              capability: CAPABILITY_NAME,
              metadata: {
                tenant: config.id,
                model: 'openai/gpt-4o-mini',
                handler: 'followup_agent→budget_down_no_cheaper',
                intent: intentResult.intent,
                intent_from_llm: intentResult.fromLLM,
                total_ms: Date.now() - startTotal,
              },
            };
          }

          return {
            action: 'answer',
            text: newResult.text,
            products: newProducts,
            capability: CAPABILITY_NAME,
            metadata: {
              tenant: config.id,
              model: 'openai/gpt-4o-mini',
              agent_trace: newResult.trace,
              handler: 'followup_agent→product_new',
              intent: intentResult.intent,
              intent_from_llm: intentResult.fromLLM,
              followup_pattern: agentOutput.followup_pattern ?? null,
              decision: newResult.decision,
              total_ms: Date.now() - startTotal,
            },
          };
        }

        // escalate
        if (agentOutput.action === 'escalate') {
          const escResult = await runEscalationHandler({
            message,
            history: context.history,
            config,
            chatId: context.chat_id,
            customerName: context.customer_name,
          });
          return {
            action: 'escalate',
            text: escResult.text,
            reason: mapEscalationReason(agentOutput.escalation_reason ?? 'unresolved_after_search'),
            capability: CAPABILITY_NAME,
            metadata: {
              tenant: config.id,
              model: 'openai/gpt-4o-mini',
              handler: 'followup_agent→escalation',
              intent: intentResult.intent,
              intent_from_llm: intentResult.fromLLM,
              followup_pattern: agentOutput.followup_pattern ?? null,
              total_ms: Date.now() - startTotal,
            },
          };
        }

        // send_link / answer / clarify
        const agentSku = agentOutput.product_sku ?? null;
        const agentProducts = agentSku ? await fetchProductsBySkus([agentSku]) : [];
        return {
          action: 'answer',
          text: agentOutput.text,
          products: agentProducts,
          capability: CAPABILITY_NAME,
          metadata: {
            tenant: config.id,
            model: 'openai/gpt-4o-mini',
            handler: 'product_followup_agent',
            intent: intentResult.intent,
            intent_from_llm: intentResult.fromLLM,
            followup_pattern: agentOutput.followup_pattern ?? null,
            followup_action: agentOutput.action,
            total_ms: Date.now() - startTotal,
          },
        };
      }

      // ── Legacy fallback (agent returned null or threw) ───────────────────────
      const followup = await runProductFollowupHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
        activeContext: context.active_context,
      });
      if (followup) {
        const productSkus = followup.productSkus ?? [];
        const products = productSkus.length > 0
          ? await fetchProductsBySkus(productSkus)
          : [];
        const totalMs = Date.now() - startTotal;
        return {
          action: 'answer',
          text: followup.text,
          products,
          capability: CAPABILITY_NAME,
          metadata: {
            tenant: config.id,
            model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
            agent_trace: followup.trace,
            handler: 'product_followup_legacy',
            intent: intentResult.intent,
            intent_from_llm: intentResult.fromLLM,
            followup_pattern: (followup as { followupPattern?: string | null }).followupPattern ?? null,
            total_ms: totalMs,
          },
        };
      }
      // Affirm-redirect: customer affirmed BUT named a different product type
      // (e.g. "אני לוקח את הסט השנתי" when active product is FPB single filter).
      // Skip continuation entirely — it can't look up a different product from DB.
      // Go straight to product_new so the decision map picks up the new product.
      if (AFFIRM_PRODUCT_REDIRECT.test(message)) {
        console.log('[productQA] affirm-redirect → product_new');
        const redir = await runProductNewHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name, activeContext: context.active_context });
        const redirSkus = redir.productSkus ?? [];
        const redirProducts = redirSkus.length > 0 ? await fetchProductsBySkus(redirSkus) : [];
        return { action: 'answer', text: redir.text, products: redirProducts, capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini', agent_trace: redir.trace, handler: 'affirm_redirect→product_new', intent: intentResult.intent, intent_from_llm: intentResult.fromLLM, decision: redir.decision, recommendation: redir.recommendation, total_ms: Date.now() - startTotal } };
      }

      // Followup handler missed — the customer asked something in-context that
      // doesn't fit a deterministic pattern (comparison, feature Q, affirmation
      // variant, guide follow-up, policy follow-up in an active product lane).

      // Dual-need priority: customer mentioned both scale + drinking water, now
      // asks "where to start with limited budget?". Skip continuation (which
      // would flatten to one product) and go to product_new which has the staged
      // dual-need response.
      if (detectDualNeedPriority(message, context.history)) {
        console.log('[productQA] dual-need priority detected → product_new');
        const dnResult = await runProductNewHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name, activeContext: context.active_context });
        const dnSkus = dnResult.productSkus ?? [];
        const dnProducts = dnSkus.length > 0 ? await fetchProductsBySkus(dnSkus) : [];
        return { action: 'answer', text: dnResult.text, products: dnProducts, capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini', agent_trace: dnResult.trace, handler: 'dual_need_priority', intent: intentResult.intent, intent_from_llm: intentResult.fromLLM, total_ms: Date.now() - startTotal } };
      }

      // Use the continuation handler (LLM + context) before falling to product_new.
      console.log('[productQA] product_followup miss — trying continuation handler');

      // Fetch active product info for the continuation handler
      const contActiveSku =
        typeof context.active_context.active_product_sku === 'string'
          ? context.active_context.active_product_sku
          : null;
      let contTitle: string | null = null;
      let contPrice: number | null = null;
      let contUrl: string | null = null;
      let contCategory: string | null = null;
      if (contActiveSku) {
        const [contRow] = await fetchProductsBySkus([contActiveSku]);
        if (contRow) {
          contTitle = contRow.title;
          contPrice = (contRow.sell_price || contRow.retail_price) ?? null;
          contUrl = contRow.permalink_url
            ? `https://www.${config.domain}/${contRow.permalink_url.startsWith('page/') ? contRow.permalink_url : `p/${contRow.permalink_url}`}`
            : null;
          contCategory = contRow.category ?? null;
        }
      }

      const contResult = await runContinuationHandler({
        message,
        history: context.history,
        activeProductTitle: contTitle,
        activeProductPrice: contPrice,
        activeProductUrl: contUrl,
        activeProductCategory: contCategory,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
      });

      if (contResult?.action === 'answer') {
        const contProducts = contActiveSku ? await fetchProductsBySkus([contActiveSku]) : [];
        return {
          action: 'answer',
          text: contResult.text,
          products: contProducts,
          capability: CAPABILITY_NAME,
          metadata: {
            tenant: config.id,
            model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
            handler: 'continuation',
            intent: intentResult.intent,
            intent_from_llm: intentResult.fromLLM,
            total_ms: Date.now() - startTotal,
          },
        };
      }
      if (contResult?.action === 'route_policy') {
        console.log('[productQA] continuation → route_policy');
        const r = await runPolicyHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name });
        const totalMs = Date.now() - startTotal;
        const meta = { tenant: config.id, model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini', agent_trace: r.trace, handler: 'continuation→policy', intent: intentResult.intent, intent_from_llm: intentResult.fromLLM, total_ms: totalMs };
        if (r.escalated) return { action: 'escalate', text: r.text || 'אני מעביר את הפנייה ליעקב.', reason: mapEscalationReason(r.escalationReason ?? 'unresolved_after_search'), capability: CAPABILITY_NAME, metadata: { ...meta, escalation_summary: r.escalationSummary } };
        return { action: 'answer', text: r.text, products: [], capability: CAPABILITY_NAME, metadata: meta };
      }

      // route_product_new or null — genuine topic switch or constraint refinement
      console.log('[productQA] continuation → route_product_new');
      const refine = await runProductNewHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name, activeContext: context.active_context });
      const refineSkus = refine.productSkus ?? [];
      const refineProducts = refineSkus.length > 0 ? await fetchProductsBySkus(refineSkus) : [];
      return {
        action: 'answer',
        text: refine.text,
        products: refineProducts,
        capability: CAPABILITY_NAME,
        metadata: {
          tenant: config.id,
          model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
          agent_trace: refine.trace,
          handler: 'continuation→product_new',
          intent: intentResult.intent,
          intent_from_llm: intentResult.fromLLM,
          decision: refine.decision,
          recommendation: refine.recommendation,
          total_ms: Date.now() - startTotal,
        },
      };
    }
    // ────────────────────────────────────────────────────────────────────

    // Fetch active product context for the clarification handler.
    const storedActiveSku =
      typeof context.active_context.active_product_sku === 'string'
        ? context.active_context.active_product_sku
        : null;

    let activeProductTitle: string | null = null;
    let activeProductPrice: number | null = null;
    if (storedActiveSku) {
      const [active] = await fetchProductsBySkus([storedActiveSku]);
      if (active) {
        activeProductTitle = active.title;
        // sell_price=0 should fall back to retail_price (many DB rows have this)
        activeProductPrice = (active.sell_price || active.retail_price) ?? null;
      }
    }

    // ─── Clarification handler (micro-LLM) ───────────────────────────
    // When all specialized handlers miss, a small LLM call (~500 tokens) either:
    //   - re-classifies the message into a known intent (we re-route below)
    //   - emits a single targeted Hebrew clarifying question (we reply)
    //   - flags it as escalation (we route to escalation handler)
    const lastBotAction =
      typeof context.active_context.last_bot_action === 'string'
        ? context.active_context.last_bot_action
        : null;
    const clarifyResult = await runClarificationHandler({
      message,
      history: context.history,
      activeProductTitle,
      activeProductPrice,
      lastBotAction,
      config,
      chatId: context.chat_id,
      customerName: context.customer_name,
    });

    if (clarifyResult.status === 'clarify' && clarifyResult.asRunAgentResult) {
      const totalMs = Date.now() - startTotal;
      return {
        action: 'answer',
        text: clarifyResult.asRunAgentResult.text,
        products: [],
        capability: CAPABILITY_NAME,
        metadata: {
          tenant: config.id,
          model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
          agent_trace: clarifyResult.asRunAgentResult.trace,
          handler: 'clarification',
          intent: intentResult.intent,
          intent_from_llm: intentResult.fromLLM,
          clarification_reason: clarifyResult.reasoning,
          total_ms: totalMs,
        },
      };
    }
    if (clarifyResult.status === 'escalate') {
      const escResult = await runEscalationHandler({
        message,
        history: context.history,
        config,
        chatId: context.chat_id,
        customerName: context.customer_name,
      });
      const totalMs = Date.now() - startTotal;
      return {
        action: 'escalate',
        text: escResult.text,
        reason: 'complaint',
        capability: CAPABILITY_NAME,
        metadata: {
          tenant: config.id,
          model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
          agent_trace: escResult.trace,
          handler: 'escalation',
          intent: 'escalation',
          intent_from_llm: false,
          escalation_reason_source: 'clarification_handler',
          clarification_reasoning: clarifyResult.reasoning,
          total_ms: totalMs,
        },
      };
    }
    // resolved_intent → re-route to the right deterministic handler
    if (clarifyResult.status === 'resolved_intent' && clarifyResult.intent) {
      const resolvedIntent = clarifyResult.intent;
      console.log(`[productQA] resolved_intent=${resolvedIntent} — re-routing`);
      const m = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';

      if (resolvedIntent === 'product_new') {
        const r = await runProductNewHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name, activeContext: context.active_context });
        const skus = r.productSkus ?? [];
        const products = skus.length > 0 ? await fetchProductsBySkus(skus) : [];
        return { action: 'answer', text: r.text, products, capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: m, agent_trace: r.trace, handler: 'product_new', intent: resolvedIntent, intent_from_llm: true, decision: r.decision, recommendation: r.recommendation, total_ms: Date.now() - startTotal } };
      }

      if (resolvedIntent === 'policy') {
        const r = await runPolicyHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name });
        const totalMs = Date.now() - startTotal;
        const meta = { tenant: config.id, model: m, agent_trace: r.trace, handler: 'policy', intent: resolvedIntent, intent_from_llm: true, total_ms: totalMs };
        if (r.escalated) return { action: 'escalate', text: r.text || 'אני מעביר את הפנייה ליעקב, הוא יחזור אליך בהקדם.', reason: mapEscalationReason(r.escalationReason ?? 'unresolved_after_search'), capability: CAPABILITY_NAME, metadata: { ...meta, escalation_summary: r.escalationSummary } };
        return { action: 'answer', text: r.text, products: [], capability: CAPABILITY_NAME, metadata: meta };
      }

      if (resolvedIntent === 'escalation') {
        const r = await runEscalationHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name });
        return { action: 'escalate', text: r.text, reason: 'human_request' as const, capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: m, agent_trace: r.trace, handler: 'escalation', intent: resolvedIntent, intent_from_llm: true, total_ms: Date.now() - startTotal } };
      }

      if (resolvedIntent === 'guide') {
        const r = await runGuideHandler({
          message,
          history: context.history,
          config,
          chatId: context.chat_id,
          customerName: context.customer_name,
          activeGuideId: typeof context.active_context.active_guide_id === 'string'
            ? context.active_context.active_guide_id : null,
          activeSku: typeof context.active_context.confirmed_product_sku === 'string'
            ? context.active_context.confirmed_product_sku
            : typeof context.active_context.candidate_product_sku === 'string'
            ? context.active_context.candidate_product_sku
            : typeof context.active_context.active_product_sku === 'string'
            ? context.active_context.active_product_sku
            : null,
        });
        return { action: 'answer', text: r.text, products: [], capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: m, agent_trace: r.trace, handler: 'guide', intent: resolvedIntent, intent_from_llm: true, guide_id: (r as { guideId?: string }).guideId ?? null, total_ms: Date.now() - startTotal } };
      }

      if (resolvedIntent === 'browse') {
        const browse = await runBrowseHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name });
        if (browse) return { action: 'answer', text: browse.text, products: [], capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: m, agent_trace: browse.trace, handler: 'browse', intent: resolvedIntent, intent_from_llm: true, total_ms: Date.now() - startTotal } };
        const r = await runProductNewHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name, activeContext: context.active_context });
        const skus = r.productSkus ?? [];
        const products = skus.length > 0 ? await fetchProductsBySkus(skus) : [];
        return { action: 'answer', text: r.text, products, capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: m, agent_trace: r.trace, handler: 'browse_miss→product_new', intent: resolvedIntent, intent_from_llm: true, total_ms: Date.now() - startTotal } };
      }

      if (resolvedIntent === 'product_followup') {
        const followup = await runProductFollowupHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name, activeContext: context.active_context });
        if (followup) {
          const skus = followup.productSkus ?? [];
          const products = skus.length > 0 ? await fetchProductsBySkus(skus) : [];
          return { action: 'answer', text: followup.text, products, capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: m, agent_trace: followup.trace, handler: 'product_followup', intent: resolvedIntent, intent_from_llm: true, total_ms: Date.now() - startTotal } };
        }
        // followup handler missed → continuation handler (same path as above)
        const snActiveSku = typeof context.active_context.active_product_sku === 'string' ? context.active_context.active_product_sku : null;
        let snTitle: string | null = null; let snPrice: number | null = null; let snUrl: string | null = null; let snCategory: string | null = null;
        if (snActiveSku) {
          const [snRow] = await fetchProductsBySkus([snActiveSku]);
          if (snRow) { snTitle = snRow.title; snPrice = (snRow.sell_price || snRow.retail_price) ?? null; snUrl = snRow.permalink_url ? `https://www.${config.domain}/${snRow.permalink_url.startsWith('page/') ? snRow.permalink_url : `p/${snRow.permalink_url}`}` : null; snCategory = snRow.category ?? null; }
        }
        const snCont = await runContinuationHandler({ message, history: context.history, activeProductTitle: snTitle, activeProductPrice: snPrice, activeProductUrl: snUrl, activeProductCategory: snCategory, config, chatId: context.chat_id, customerName: context.customer_name });
        if (snCont?.action === 'answer') {
          const snProducts = snActiveSku ? await fetchProductsBySkus([snActiveSku]) : [];
          return { action: 'answer', text: snCont.text, products: snProducts, capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: m, handler: 'continuation_safetynet', intent: resolvedIntent, intent_from_llm: true, total_ms: Date.now() - startTotal } };
        }
        if (snCont?.action === 'route_policy') {
          const r = await runPolicyHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name });
          const meta = { tenant: config.id, model: m, agent_trace: r.trace, handler: 'continuation_safetynet→policy', intent: resolvedIntent, intent_from_llm: true, total_ms: Date.now() - startTotal };
          if (r.escalated) return { action: 'escalate', text: r.text || 'אני מעביר את הפנייה ליעקב.', reason: mapEscalationReason(r.escalationReason ?? 'unresolved_after_search'), capability: CAPABILITY_NAME, metadata: { ...meta, escalation_summary: r.escalationSummary } };
          return { action: 'answer', text: r.text, products: [], capability: CAPABILITY_NAME, metadata: meta };
        }
        // route_product_new or null → fall through to safety-net product_new
        const snRefine = await runProductNewHandler({ message, history: context.history, config, chatId: context.chat_id, customerName: context.customer_name, activeContext: context.active_context });
        const snSkus = snRefine.productSkus ?? []; const snProds = snSkus.length > 0 ? await fetchProductsBySkus(snSkus) : [];
        return { action: 'answer', text: snRefine.text, products: snProds, capability: CAPABILITY_NAME, metadata: { tenant: config.id, model: m, agent_trace: snRefine.trace, handler: 'continuation_safetynet→product_new', intent: resolvedIntent, intent_from_llm: true, total_ms: Date.now() - startTotal } };
      }
    }
    // ────────────────────────────────────────────────────────────────────

    // Safety net: this point is only reached when the clarification handler
    // returns resolved_intent=product_followup AND the followup handler also
    // misses, or another edge case the handler set doesn't cover.
    // Escalate rather than fail silently or hallucinate.
    console.warn('[productQA] safety-net escalation — no handler matched');
    const safetyEsc = await runEscalationHandler({
      message,
      history: context.history,
      config,
      chatId: context.chat_id,
      customerName: context.customer_name,
    });

    return {
      action: 'escalate',
      text: safetyEsc.text,
      reason: 'low_confidence',
      capability: CAPABILITY_NAME,
      metadata: {
        tenant: config.id,
        model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
        agent_trace: safetyEsc.trace,
        handler: 'escalation',
        intent: intentResult.intent,
        intent_from_llm: intentResult.fromLLM,
        total_ms: Date.now() - startTotal,
      },
    };
  } catch (err) {
    console.error('[productQA] error:', err);
    return {
      action: 'escalate',
      text: 'אירעה שגיאה טכנית. אני מעביר את הפנייה ליעקב.',
      reason: 'low_confidence',
      capability: CAPABILITY_NAME,
      metadata: {
        error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
      },
    };
  }
}
