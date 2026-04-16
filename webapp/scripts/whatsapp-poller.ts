/**
 * WhatsApp Bot Poller — connects the Merital bot to GreenAPI.
 *
 * Polls for new messages, processes them through the bot pipeline,
 * sends replies back via GreenAPI.
 *
 * Usage: npx tsx scripts/whatsapp-poller.ts
 * Stop:  Ctrl+C
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

// Initialize Langfuse tracing BEFORE importing the agent
import { initLangfuse } from '../lib/telemetry/langfuse-init';

// Startup banner — if you don't see this in the terminal after running the
// poller command, the process didn't actually restart. Build version is the
// current timestamp so it changes on every start; if you see the SAME version
// in two separate "starts" it means the process is the same one.
const POLLER_BUILD = `2026-04-14-no-menu-conversational-${new Date().toISOString()}`;
console.log('═══════════════════════════════════════════════════════════');
console.log(`  Merital WhatsApp poller — BUILD: ${POLLER_BUILD}`);
console.log(`  Routing: intent classifier → policy / product_new /`);
console.log(`           product_followup / guide / browse / escalation`);
console.log(`  Greeting: conversational (no menu)`);
console.log('═══════════════════════════════════════════════════════════');

initLangfuse();

import {
  receiveNotification,
  deleteNotification,
  sendMessage,
  sendTyping,
  markRead,
  extractTextFromNotification,
  getInstanceState,
  setInstanceSettings,
  isDecryptionError,
  type GreenApiNotification,
} from '../lib/whatsapp/greenapi-client';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import type { CapabilityResult } from '../lib/capabilities/types';

const OWN_WID = process.env.GREENAPI_OWN_WID;
const BOT_SILENT_AFTER_MANUAL_SEC = process.env.BOT_SILENT_SEC ? parseInt(process.env.BOT_SILENT_SEC) : 300;
const manualReplySentAt = new Map<string, number>();

function isOwnMessage(notif: GreenApiNotification): boolean {
  if (!OWN_WID) return false;
  return notif.body.senderData?.sender === OWN_WID;
}

function isManualReplyFromPhone(notif: GreenApiNotification): boolean {
  // Only outgoingMessageReceived = sent from the phone app (human).
  // outgoingAPIMessageReceived = sent by our bot via API — do NOT silence on this.
  return notif.body.typeWebhook === 'outgoingMessageReceived';
}


function isBotSilenced(chatId: string): boolean {
  const lastManual = manualReplySentAt.get(chatId);
  if (!lastManual) return false;
  return (Date.now() / 1000 - lastManual) < BOT_SILENT_AFTER_MANUAL_SEC;
}

function formatBotReply(result: Exclude<CapabilityResult, { action: 'silent' }>): string {
  let text = result.text;

  // Convert markdown bold **text** to WhatsApp bold *text*
  text = text.replace(/\*\*([^*]+)\*\*/g, '*$1*');

  // Convert markdown links [text](url) to plain "text: url" for WhatsApp
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1:\n$2');

  // Remove [[PRODUCT:SKU]] tokens that didn't get stripped
  text = text.replace(/\[\[PRODUCT:[^\]]+\]\]/g, '');

  // Strip URLs with placeholder text like <מוסף SKU כאן> or <insert-sku>
  text = text.replace(/https?:\/\/[^\s]*<[^>]+>[^\s]*/g, '');
  // Also strip markdown links that have placeholder URLs
  text = text.replace(/\[([^\]]+)\]\([^)]*<[^>]+>[^)]*\)/g, '$1');

  // Remove markdown headers (### / ## / #)
  text = text.replace(/^#{1,3}\s+.*/gm, '');

  // Strip Arabic/Russian text that gpt-4o-mini sometimes injects into Hebrew
  text = text.replace(/[\u0600-\u06FF\u0750-\u077F]+[^.!?\n]*/g, '');

  // Strip any remaining non-Hebrew/Latin/digit noise (keep Hebrew, Latin, digits, punctuation, emoji)
  text = text.replace(/[^\u0590-\u05FF\u0020-\u007Ea-zA-Z0-9₪%\n.,!?:;()\-—–•*@/'"→←↑↓\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '');

  // Remove markdown numbered list indicators that look weird
  // Keep the number but remove the dot+space pattern that feels robotic
  // "1. **item**" → "1. item" (bold already converted above)

  // Append product cards as plain text with URLs.
  // Dedupe: skip any product whose URL is already in the text body. The new
  // handlers (product-new, product-followup) emit a tight text with the URL
  // inline, so blindly appending a card for the same product would duplicate.
  // Also dedupe by SKU to avoid emitting the same product twice when both the
  // primary and an alternative point at the same row.
  if (result.action === 'answer' && result.products && result.products.length > 0) {
    const seenSkus = new Set<string>();
    const cards: string[] = [];
    for (const p of result.products as any[]) {
      if (seenSkus.has(p.sku)) continue;
      seenSkus.add(p.sku);
      const url = p.permalink_url ? `https://www.merital.co.il/p/${p.permalink_url}` : '';
      // Skip if the URL is already somewhere in the text body
      if (url && text.includes(url)) continue;
      // Also skip if the title is already mentioned + a price formatting nearby
      // (handles the case where the URL formatting differs slightly)
      if (text.includes(p.title) && /₪\d/.test(text)) continue;
      const price = p.sell_price || p.retail_price;
      const priceStr = price ? ` — ₪${price}` : '';
      const urlPart = url ? `\n${url}` : '';
      cards.push(`${p.title}${priceStr}${urlPart}`);
    }
    if (cards.length > 0) {
      text += '\n\n' + cards.join('\n\n');
    }
  }

  // Remove slangy/informal openers
  text = text.replace(/^(?:שמע|תשמע|תראה|אחי|גבר)[,!.\s]*/i, '');

  // Fix common grammar issues
  text = text.replace(/אתה\s+צריכים/g, 'אתה צריך');
  text = text.replace(/אתה\s+רוצים/g, 'אתה רוצה');
  text = text.replace(/אתה\s+יכולים/g, 'אתה יכול');

  // Clean up excessive newlines
  text = text.replace(/\n{3,}/g, '\n\n').trim();

  return text;
}

async function handleIncomingMessage(notif: GreenApiNotification) {
  const chatId = notif.body.senderData?.chatId;
  const senderName = notif.body.senderData?.senderName ?? 'unknown';
  const messageText = extractTextFromNotification(notif);

  if (!chatId) return;

  // Decryption-error detection (SWE001 / SWE003 / "Waiting for this message")
  // Happens when GreenAPI's E2E encryption hasn't synced with the phone.
  // Recovery path is on the phone side (reopen WhatsApp app) — we log it
  // and skip processing so we don't reply with garbage.
  if (isDecryptionError(messageText)) {
    console.warn(`[poller] ⚠ DECRYPTION ERROR from ${chatId}: "${messageText?.slice(0, 100)}"`);
    console.warn(`[poller] → skipping message — admin should open WhatsApp on the phone to force sync`);
    // Intentionally do NOT reply — the bot would answer a corrupt message
    // and confuse the customer. Let the real text come through on the retry.
    return;
  }

  if (!messageText) {
    const msgType = notif.body.messageData?.typeMessage;
    if (msgType && msgType !== 'textMessage' && msgType !== 'extendedTextMessage') {
      await markRead(chatId);
      await sendMessage(chatId, 'אני לא רואה תמונות — רק טקסט. תאר בכתב מה אתה צריך ואני אנסה לעזור, או אעביר ליעקב.');
      console.log(`[poller] non-text message (${msgType}) from ${chatId} — sent text-only notice`);
    }
    return;
  }

  if (chatId.endsWith('@g.us')) {
    console.log(`[poller] skipping group message from ${chatId}`);
    return;
  }

  if (isBotSilenced(chatId)) {
    console.log(`[poller] bot silenced for ${chatId} (manual reply recently)`);
    return;
  }

  console.log(`[poller] ← ${senderName} (${chatId}): ${messageText.slice(0, 80)}`);

  // Show blue ticks immediately. Typing indicator is handled by GreenAPI's
  // autoTyping=30 instance setting — no need to manually trigger it.
  await markRead(chatId);

  try {
    const ctx = await loadConversation(chatId, 'whatsapp');
    if (ctx.customer_name !== senderName && senderName !== 'unknown') {
      ctx.customer_name = senderName;
    }

    // ─── Order tracking fast-path ─────────────────────────────────────
    const isOrderIntent = /מעקב|סטטוס\s*הזמנה|איפה\s*ה(?:חבילה|הזמנה)|tracking/i.test(messageText);
    if (isOrderIntent) {
      const trackingMsg = `📦 *מעקב הזמנות*

בקרוב תוכל לעקוב אחרי ההזמנה שלך ישירות מכאן עם קישור למעקב אישי באתר מריטל.

כרגע, לבירור סטטוס הזמנה:
שלח את מספר הטלפון שהזמנת ממנו או מספר הזמנה, ויעקב יחזור אליך תוך 24 שעות.

📞 אפשר גם להתקשר: 055-966-1561`;
      await sendMessage(chatId, trackingMsg);
      await saveConversationTurn(ctx, messageText, {
        action: 'answer',
        text: trackingMsg,
        products: [],
        capability: 'order_tracking_placeholder',
      });
      console.log(`[poller] order tracking placeholder sent to ${chatId}`);
      return;
    }

    // autoTyping=30 in GreenAPI instance settings handles typing automatically
    const result = await route(messageText, ctx);
    await saveConversationTurn(ctx, messageText, result);

    if (result.action === 'silent') {
      console.log(`[poller] (silent — bot suppressed for ${chatId})`);
      return;
    }

    const reply = formatBotReply(result as Exclude<typeof result, { action: 'silent' }>);
    console.log(`[poller] → ${chatId}: ${reply.slice(0, 80)}...`);
    await sendMessage(chatId, reply);

    // Send follow-up messages (link card + "I'm here") for first-time product recommendations.
    // Each message has its own delay so they arrive as separate bubbles.
    const followups = (result as any).followupMessages as Array<{ text: string; delayMs: number }> | undefined;
    if (followups?.length) {
      for (const { text, delayMs } of followups) {
        await new Promise((r) => setTimeout(r, delayMs));
        console.log(`[poller] → ${chatId} (followup): ${text.slice(0, 80)}`);
        await sendMessage(chatId, text);
      }
    }

    if (result.action === 'escalate') {
      console.log(`[poller] ⚠ ESCALATED: ${result.reason} — ${chatId}`);
    }
  } catch (err) {
    console.error(`[poller] error processing message from ${chatId}:`, err);
    await sendMessage(chatId, 'אירעה שגיאה טכנית. יעקב יחזור אליך בקרוב.');
  }
}

// ── Settings enforcement ─────────────────────────────────────────────────
// One-time startup call to ensure GreenAPI is configured for our use case:
//  • incomingWebhook=yes       — required or we get zero notifications
//  • delaySendMessagesMilliseconds=800 — prevents WhatsApp rate-limiting that
//    can cause session resets and E2E encryption sync loss
//  • markIncomingMessagesReaded=yes — blue ticks for the customer
//  • autoTyping=30             — typing indicator handled by GreenAPI
//  • stateWebhook=yes          — so we receive stateInstanceChanged events
//  • outgoingAPIMessageWebhook=yes — so we can see our own sends
//  • outgoingMessageWebhook=yes — so we detect manual replies from the phone
async function enforceStartupSettings(): Promise<void> {
  const ok = await setInstanceSettings({
    incomingWebhook: 'yes',
    outgoingWebhook: 'no',
    outgoingAPIMessageWebhook: 'yes',
    outgoingMessageWebhook: 'yes',
    stateWebhook: 'yes',
    deviceWebhook: 'no',
    delaySendMessagesMilliseconds: 800,
    markIncomingMessagesReaded: 'yes',
    autoTyping: 30,
  });
  if (ok) {
    console.log('[poller] ✅ GreenAPI settings enforced (incomingWebhook=yes, delay=800ms, autoTyping=30)');
  } else {
    console.warn('[poller] ⚠ setSettings failed — continuing with existing settings');
  }
}

// ── Background health monitor ────────────────────────────────────────────
// Polls instance state every 30s. If state degrades from 'authorized', logs
// a warning and keeps polling (doesn't exit — GreenAPI often self-recovers).
// If state stays unhealthy for 3+ consecutive checks, alerts loudly.
let consecutiveUnhealthy = 0;
async function healthMonitor() {
  while (true) {
    try {
      const state = await getInstanceState();
      if (state === 'authorized') {
        if (consecutiveUnhealthy > 0) {
          console.log(`[poller health] ✅ instance recovered to authorized after ${consecutiveUnhealthy} unhealthy checks`);
          consecutiveUnhealthy = 0;
        }
      } else {
        consecutiveUnhealthy++;
        console.warn(`[poller health] ⚠ instance state=${state} (consecutive_unhealthy=${consecutiveUnhealthy})`);
        if (consecutiveUnhealthy >= 3) {
          console.error(`[poller health] 🔴 CRITICAL: instance has been ${state} for ${consecutiveUnhealthy * 30}s`);
          console.error(`[poller health] 🔴 action needed: re-scan QR code, check phone connection, disable battery optimization`);
        }
      }
    } catch (err) {
      console.warn('[poller health] check failed:', (err as Error).message);
    }
    await new Promise((r) => setTimeout(r, 30000));
  }
}

async function pollLoop() {
  console.log('[poller] checking GreenAPI instance state...');
  const state = await getInstanceState();
  console.log(`[poller] instance state: ${state}`);
  if (state !== 'authorized') {
    console.error(`[poller] instance not authorized (state=${state}). Link your phone via QR first.`);
    process.exit(1);
  }

  await enforceStartupSettings();

  console.log('[poller] ✅ connected. polling for messages...');
  console.log('[poller] press Ctrl+C to stop\n');

  // Start background health monitor (runs in parallel with the poll loop)
  healthMonitor().catch((err) => console.error('[poller health] monitor crashed:', err));

  while (true) {
    try {
      const notif = await receiveNotification();
      if (!notif) continue;

      const { typeWebhook } = notif.body;

      if (typeWebhook === 'incomingMessageReceived') {
        await handleIncomingMessage(notif);
      } else if (typeWebhook === 'stateInstanceChanged') {
        // GreenAPI tells us the instance state changed (authorized →
        // starting, starting → authorized, etc). Log it so we have a
        // timeline when debugging session instability.
        const newState = (notif.body as any).stateInstance ?? 'unknown';
        console.warn(`[poller] 🔔 stateInstanceChanged → ${newState}`);
      } else if (isManualReplyFromPhone(notif)) {
        const chatId = notif.body.senderData?.chatId;
        if (chatId) {
          manualReplySentAt.set(chatId, Date.now() / 1000);
          console.log(`[poller] manual reply detected in ${chatId} — bot silenced for ${BOT_SILENT_AFTER_MANUAL_SEC}s`);
        }
      }

      await deleteNotification(notif.receiptId);
    } catch (err) {
      console.error('[poller] poll error:', err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

pollLoop();
