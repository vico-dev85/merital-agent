import { createServiceClient } from '../supabase/server';
import { TABLES } from '../supabase/schema';
import { isFollowUpTurn } from '../rag/follow-up';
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

  // Update active_context based on the turn's shape:
  //
  //   1. Answer with products → set active_product_sku to the first product,
  //      accumulate all shown SKUs in linked_product_skus (prevents card spam).
  //
  //   2. Answer without products + NOT a follow-up → TOPIC SWITCH. Clear
  //      active_product_sku so the next turn doesn't drag the old product back.
  //      This fixes the "asked about kitchen faucets, bot kept talking about
  //      mini bar" bug.
  //
  //   3. Follow-up turn (any action) → leave active_product_sku alone.
  //
  //   4. Clarify/escalate actions → leave active_product_sku alone.
  const followUp = isFollowUpTurn(userMessage);
  let updatedContext = { ...ctx.active_context };

  if (result.action === 'answer' && result.products.length > 0) {
    const prevLinked = Array.isArray(updatedContext.linked_product_skus)
      ? (updatedContext.linked_product_skus as string[])
      : [];
    const newSkus = result.products.map((p) => p.sku);
    const mergedLinked = Array.from(new Set([...prevLinked, ...newSkus]));

    // Clear last_clarification_asked since we've moved past the clarification
    const { last_clarification_asked: _c1, ...rest1 } = updatedContext;
    updatedContext = {
      ...rest1,
      active_product_sku: result.products[0].sku,
      linked_product_skus: mergedLinked,
      last_retrieval_count: result.products.length,
    };
  } else if (result.action === 'answer' && result.products.length === 0 && !followUp) {
    // Topic switched but no new product focus — clear stale active_product_sku
    // AND any pending clarification context.
    const { active_product_sku: _dropped, last_clarification_asked: _c2, ...rest } =
      updatedContext;
    updatedContext = rest;
  } else if (result.action === 'clarify') {
    // Remember what we just asked so the next turn's understandQuery knows not to re-ask.
    updatedContext = {
      ...updatedContext,
      last_clarification_asked: result.text,
    };
  } else if (result.action === 'answer' && result.products.length === 0 && followUp) {
    // Follow-up with no products attached — clear clarification if any (we responded).
    const { last_clarification_asked: _c3, ...rest } = updatedContext;
    updatedContext = rest;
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
