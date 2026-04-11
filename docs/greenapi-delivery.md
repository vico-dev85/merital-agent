# GreenAPI: WhatsApp Delivery for Merital Bot

## Why GreenAPI, not Meta Cloud API

**Customer's preference.** The cousin uses GreenAPI for his own product. He's already accepted the trade-offs and recommended this path. Don't try to convince him otherwise.

**Founder's circumstance.** ChatFlow's founder has a Meta Business Account that's currently restricted (review pending). Going through Meta Cloud API would either be blocked entirely or require routing through a Business Solution Provider (BSP) like Twilio/360dialog at $50-100/month + per-message fees.

**Practical fit.** For a small e-commerce store with one number, GreenAPI is fundamentally a better fit than Cloud API. The bot runs in parallel with the owner's existing WhatsApp Business app, the owner doesn't have to migrate his number, and there's no Meta paperwork.

## What GreenAPI is, technically

A third-party WhatsApp gateway service that uses the **WhatsApp Web protocol** to interact with WhatsApp accounts. Specifically:

1. You sign up for a GreenAPI account → you get an "instance" with an API URL, API ID, and API token
2. You pair the instance to a real WhatsApp account by scanning a QR code (just like adding WhatsApp Web on a browser)
3. Once paired, GreenAPI's servers maintain the session and:
   - Receive incoming messages and forward them to your webhook URL as HTTP POSTs
   - Accept HTTP POSTs from your server to send messages back
4. The paired number's owner can still use WhatsApp on their phone simultaneously — both the phone and GreenAPI receive every message

## How it differs from Meta Cloud API

| Aspect | Meta Cloud API | GreenAPI |
|---|---|---|
| Approval needed | Meta Business verification + app review | None |
| Account tier | Must use WhatsApp Business APIs | Works with regular WhatsApp accounts |
| Number migration | Required (Business App → Cloud API, one-way) | Not needed — number stays where it is |
| Templates | Required for re-engagement outside 24h window | Not needed — send anything anytime |
| Setup time | 1-2 weeks | Same day |
| TOS status | Official, supported | Gray area, technically against TOS |
| Cost | $50-100/mo BSP + per-message | $5-30/mo flat |
| Reliability | High, official SLA | Medium, no SLA |
| Owner can still use phone manually | No (Cloud API replaces the app) | Yes |

## Risks (must be communicated to customer)

These are real and must be in any service agreement:

1. **TOS violation risk.** GreenAPI uses WhatsApp Web, which is intended for personal browser use. Using it programmatically at scale is technically against WhatsApp's Terms of Service. Real businesses HAVE been banned. It's not common, but not rare either.

2. **Number ban risk.** If WhatsApp's automated systems detect bot-like patterns (high message volume, rapid responses, identical message templates), the number can be permanently banned. The cousin loses his business contact channel.

3. **Mitigation**: use a number he can afford to lose. Don't use his personal cell. If his current business number is critical, consider a dedicated number for the bot.

4. **No official support when WhatsApp protocol changes.** GreenAPI catches up in hours-to-days. During that window, the bot may stop working with no warning.

5. **Session disconnects.** Every few weeks, WhatsApp Web pairings can drop. Someone (cousin or you) has to scan a fresh QR code. Worth automating an alert when this happens.

6. **Race conditions with manual replies.** If the cousin replies on his phone AND the bot also replies, the customer gets two responses. The bot needs logic to detect this and stay silent.

## Architecture

### Inbound (customer → bot)

```
Customer sends WhatsApp message to merital number
  ↓
GreenAPI WhatsApp Web session receives it
  ↓
GreenAPI POSTs the message to our webhook: /api/webhook/greenapi
  ↓
Webhook handler:
  - Validates the message is from a real customer (not the cousin himself)
  - Validates the cousin hasn't already replied to this message manually
  - Extracts the text and metadata
  - Calls the bot pipeline (RAG retrieval → LLM → response text)
  - Sends the response back via GreenAPI HTTP API
```

### Outbound (bot → customer)

```
Bot generates response text + optional product link
  ↓
HTTP POST to GreenAPI sendMessage endpoint with text + recipient
  ↓
GreenAPI WhatsApp Web session sends the message
  ↓
Customer receives it on WhatsApp, looks like it came from the cousin's number
```

### Race-condition handling (critical)

This is the most subtle part of the integration:

```
Webhook receives an incoming message
  ↓
Wait N seconds (e.g., 30) before responding
  ↓
During the wait window: poll GreenAPI for any outgoing messages from the cousin to the same customer
  ↓
If the cousin already replied → DO NOT send bot response. Log it.
If the cousin did NOT reply → send the bot response
```

**N is a tunable parameter** that should default to 20-30 seconds. Long enough to give the cousin a chance, short enough that customers don't feel ignored.

### Multi-tenant note

For Merital v1, this is **single-tenant**. Hardcode the cousin's GreenAPI instance ID, his store config, his Supabase project. Do NOT build multi-tenant routing yet. Add it ONLY when a second customer signs up.

## What we have to build

| Component | What | Reuse from ChatFlow? |
|---|---|---|
| GreenAPI webhook receiver | New route at `/api/webhook/greenapi` | No — different payload format from Meta |
| GreenAPI sender client | HTTP client wrapping the GreenAPI sendMessage endpoint | No — different from `webapp/lib/whatsapp/client.ts` |
| Race-condition detector | Logic that polls GreenAPI for cousin's manual replies before bot responds | New |
| Webhook payload types | TypeScript types for GreenAPI's notification format | New — see GreenAPI docs |
| Auth setup | API ID + API token in `.env.local` | New env vars |
| Reconnect alert | Notify if GreenAPI session disconnects | New (low priority for v1) |

## What we need from the cousin

1. **Does he have an existing GreenAPI account / instance?** If yes, can we use it (cleanest) or do we create a new one for this project?
2. **Which phone number** is the bot going to be plugged into? (Probably 055-966-1561 from his site widget — confirm.)
3. **API credentials** (API ID, API token, instance URL)
4. **Is he OK with the GreenAPI risks documented above?** Get verbal "yes" before any work begins.
5. **How often does he reply manually**, vs let the bot handle? This shapes the race-condition timing.

## Cost estimate (running cost, monthly)

| Item | Cost |
|---|---|
| GreenAPI instance (developer tier or basic) | $5-15/mo |
| GreenAPI message overage (if applicable) | $0-15/mo |
| OpenAI gpt-4o-mini (call cost — depends on volume) | $5-30/mo |
| OpenAI embeddings (re-indexing only) | <$1/mo |
| Supabase free tier | $0/mo |
| Server hosting (could share with ChatFlow VPS) | $0/mo (shared) or $10/mo (dedicated) |
| **Total** | **$15-70/mo** |

This is the cost to RUN the bot. **Pricing to the customer is a separate question** — see the pricing discussion notes (when written).

## Useful GreenAPI references

(Add real links once verified during build phase)

- GreenAPI docs: green-api.com (verify exact URL during build)
- Webhook payload format: see their API reference for `incomingMessageReceived` event
- Send message endpoint: `POST /waInstance{instanceId}/sendMessage/{token}`
- Pairing process: scan QR via the dashboard or programmatically

These are placeholder pointers — confirm by reading the actual GreenAPI docs at build time.
