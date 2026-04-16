import { createServiceClient } from '../supabase/server';
import { TABLES } from '../supabase/schema';
import type { ConversationTurn } from '../rag/types';
import type { CapabilityResult } from '../capabilities/types';

export type Channel = 'whatsapp' | 'demo';

export interface ConversationContext {
  chat_id: string;
  channel: Channel;
  customer_phone: string | null;
  customer_name: string | null;
  history: ConversationTurn[];
  active_context: Record<string, unknown>;
  escalated_at: Date | null;
  bot_silent_until: Date | null;
}

// Maximum number of turns to keep in rolling history (keeps prompts bounded).
const HISTORY_LIMIT = 20;

// Load a conversation from Supabase, or return a fresh empty context if none exists yet.
export async function loadConversation(
  chat_id: string,
  channel: Channel,
  customer_phone: string | null = null,
  customer_name: string | null = null
): Promise<ConversationContext> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLES.conversations)
    .select('*')
    .eq('chat_id', chat_id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load conversation ${chat_id}: ${error.message}`);
  }

  if (!data) {
    return {
      chat_id,
      channel,
      customer_phone,
      customer_name,
      history: [],
      active_context: {},
      escalated_at: null,
      bot_silent_until: null,
    };
  }

  return {
    chat_id: data.chat_id,
    channel: (data.channel as Channel) ?? channel,
    customer_phone: data.customer_phone ?? customer_phone,
    customer_name: data.customer_name ?? customer_name,
    history: (data.history as ConversationTurn[]) ?? [],
    active_context: (data.active_context as Record<string, unknown>) ?? {},
    escalated_at: data.escalated_at ? new Date(data.escalated_at) : null,
    bot_silent_until: data.bot_silent_until ? new Date(data.bot_silent_until) : null,
  };
}

// Persist a completed turn: append user message + bot reply to history, log to messages table,
// log escalation if applicable, update active_context with any changes.
// Called once per router.route() invocation.
export async function saveConversationTurn(
  ctx: ConversationContext,
  userMessage: string,
  result: CapabilityResult
): Promise<void> {
  const supabase = createServiceClient();

  const newHistory: ConversationTurn[] = [
    ...ctx.history,
    { role: 'user', content: userMessage },
  ];

  let assistantText: string | null = null;
  if (result.action === 'answer' || result.action === 'clarify' || result.action === 'escalate') {
    assistantText = result.text;
    newHistory.push({ role: 'assistant', content: assistantText });
  }

  const trimmedHistory = newHistory.slice(-HISTORY_LIMIT);

  // Update active_context based on the turn's shape.
  // Simplified for agentic architecture: the agent sees linked_product_skus in
  // its system prompt and judges whether to re-link. We don't clear
  // active_product_sku on "no products" turns because the agent might be
  // answering a follow-up about shipping/warranty/etc. for the same active product.
  let updatedContext = { ...ctx.active_context };

  if (result.action === 'answer' && result.products.length > 0) {
    const prevLinked = Array.isArray(updatedContext.linked_product_skus)
      ? (updatedContext.linked_product_skus as string[])
      : [];
    const newSkus = result.products.map((p) => p.sku);
    const mergedLinked = Array.from(new Set([...prevLinked, ...newSkus]));

    updatedContext = {
      ...updatedContext,
      // active_product_sku kept for backward-compat (analytics, Langfuse metadata)
      active_product_sku: result.products[0].sku,
      // candidate_product_sku = probabilistic LLM inference result (medium trust)
      candidate_product_sku: result.products[0].sku,
      linked_product_skus: mergedLinked,
      last_retrieval_count: result.products.length,
    };
  } else if (result.action === 'answer' && result.provisionalActiveProductSku) {
    // Provisional: agent searched successfully but didn't emit a card.
    // Update active_product_sku ONLY (not linked_product_skus) so follow-up
    // turns can recall the product without treating it as "already shown".
    updatedContext = {
      ...updatedContext,
      active_product_sku: result.provisionalActiveProductSku,
    };
  }
  // For answer-without-products-and-without-provisional, clarify, or escalate — leave active_context untouched.

  // Persist conversation lane (family + slot + use_case + guide) from productQA metadata
  if (result.action !== 'silent' && result.metadata) {
    if (result.metadata.active_family_id !== undefined) {
      updatedContext.active_family_id = result.metadata.active_family_id;
    }
    if (result.metadata.active_slot !== undefined) {
      updatedContext.active_slot = result.metadata.active_slot;
    }
    // Persist use_case so budget follow-ups stay in the same lane (e.g. coffee_machine RAG)
    const dec = result.metadata.decision as { use_case?: string } | undefined;
    if (dec?.use_case && dec.use_case !== 'unknown') {
      updatedContext.active_use_case = dec.use_case;
    }
    // Persist guide_id so confirmation follow-ups can reaffirm the exact guide
    if (result.metadata.guide_id) {
      updatedContext.active_guide_id = result.metadata.guide_id;
    }
    // Persist confirmed install constraint and home type when explicitly stated by customer.
    // These are set by product-new-handler and override slot extractor inference on future turns.
    // No schema migration needed — active_context is a flat JSONB blob.
    if (result.metadata.confirmed_install_constraint) {
      updatedContext.confirmed_install_constraint = result.metadata.confirmed_install_constraint;
    }
    if (result.metadata.confirmed_home_type) {
      updatedContext.confirmed_home_type = result.metadata.confirmed_home_type;
    }
    if (result.metadata.constraint_question_asked) {
      updatedContext.constraint_question_asked = true;
    }
    // Fix B: promote candidate → confirmed on explicit customer affirm.
    // confirmed_product_sku has higher trust than candidate_product_sku and is
    // preferred by product-followup-handler for all subsequent link/affirm/price turns.
    if (result.metadata.followup_pattern === 'affirm') {
      const candidateSku = (updatedContext.candidate_product_sku ?? updatedContext.active_product_sku) as string | undefined;
      if (candidateSku) {
        updatedContext.confirmed_product_sku = candidateSku;
      }
    }
  }

  const now = new Date();
  const escalated_at_str =
    result.action === 'escalate'
      ? now.toISOString()
      : ctx.escalated_at?.toISOString() ?? null;

  const { data: upserted, error: upsertErr } = await supabase
    .from(TABLES.conversations)
    .upsert(
      {
        chat_id: ctx.chat_id,
        channel: ctx.channel,
        customer_phone: ctx.customer_phone,
        customer_name: ctx.customer_name,
        history: trimmedHistory,
        active_context: updatedContext,
        escalated_at: escalated_at_str,
        bot_silent_until: ctx.bot_silent_until?.toISOString() ?? null,
      },
      { onConflict: 'chat_id' }
    )
    .select('id')
    .single();

  if (upsertErr || !upserted) {
    throw new Error(`Failed to upsert conversation: ${upsertErr?.message ?? 'no row returned'}`);
  }

  const conversationId = upserted.id as number;

  // Log incoming message
  const { error: userMsgErr } = await supabase.from(TABLES.messages).insert({
    conversation_id: conversationId,
    direction: 'incoming',
    content: userMessage,
    metadata: {},
  });
  if (userMsgErr) {
    throw new Error(`Failed to log incoming message: ${userMsgErr.message}`);
  }

  // Log bot reply (if any)
  if (assistantText && result.action !== 'silent') {
    const metadata: Record<string, unknown> = {
      capability: result.capability,
      action: result.action,
    };
    if (result.action === 'answer') {
      metadata.product_skus = result.products.map((p) => p.sku);
    }
    if (result.action === 'escalate') {
      metadata.reason = result.reason;
    }
    if (result.metadata) {
      metadata.extra = result.metadata;
    }

    const { error: botMsgErr } = await supabase.from(TABLES.messages).insert({
      conversation_id: conversationId,
      direction: 'outgoing_bot',
      content: assistantText,
      metadata,
    });
    if (botMsgErr) {
      throw new Error(`Failed to log bot message: ${botMsgErr.message}`);
    }
  }

  // Log escalation (for analytics and Phase 6 tuning data)
  if (result.action === 'escalate') {
    const { error: escErr } = await supabase.from(TABLES.escalations).insert({
      conversation_id: conversationId,
      chat_id: ctx.chat_id,
      reason: result.reason,
      customer_message: userMessage,
    });
    if (escErr) {
      throw new Error(`Failed to log escalation: ${escErr.message}`);
    }
  }
}
