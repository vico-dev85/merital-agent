# Merital Bot — RAG WhatsApp Assistant for an Israeli Water Filtration Store

## What this project is

A WhatsApp bot built specifically for **merital.co.il**, an Israeli e-commerce store selling water filtration products (filters, reverse osmosis systems, scale prevention, water bars). The bot uses RAG over the store's product catalog to answer customer questions and link them to the right product pages.

This is the **first paying customer opportunity** for ChatFlow (the parent project). It's customer-specific but built to be generalizable later.

## Current status

**Phase 0: Pre-build scoping.** Awaiting answers from the customer (the founder's cousin) on 4 critical questions before any code is written. See `docs/open-questions.md`.

**No code has been written yet for this project.** Do NOT start building until:
1. Customer has answered the open questions
2. Catalog access method is decided (Algolia / CSV export / scrape)
3. GreenAPI account access is confirmed
4. Customer has agreed on rough scope and timeline

## Customer

- **Business**: merital.co.il, water filtration / purification e-commerce
- **Owner**: cousin of ChatFlow's founder (relationship: family, also runs his own CRM product separately)
- **Tech sophistication**: HIGH — owns/built his own CRM product with RAG. Knows what good looks like. Will give brutally honest feedback.
- **Pain today**: customers ask product questions on WhatsApp, owner has only basic WhatsApp Business auto-replies, no LLM, manual answering
- **Decision criteria**: "If it's good, I'll be your first customer" — verbal commitment, no contract yet
- **Risk**: he has a competing product, family dynamics, won't be impressed by superficial polish

See `docs/customer-context.md` for details.

## The store (merital.co.il)

- **Platform**: CashCow (Israeli e-commerce SaaS, store_id 7108) — no public API found
- **Catalog size**: ~270 URLs in sitemap, estimated 100-200 actual products
- **Languages**: Hebrew primary, English brand names, Russian as alt language
- **URL patterns**: `/p/[hebrew]`, `/c/[hebrew]`, `/page/[hebrew]`
- **Sitemap**: `https://www.merital.co.il/crowlers/sitemap` (note the typo in "crowlers")
- **Already on site**: Algolia-powered search (potential data shortcut), WhatsApp chat widget (number 055-966-1561)
- **Product page structure**: title, price, FAQ accordion, **no JSON-LD**, **no labeled tech specs**
- **Sample product**: ROP DOMO 500 reverse osmosis, ₪1,549, SKU `LW066GTE9R`

See `docs/site-research.md` for full breakdown.

## Tech stack (planned)

- **Framework**: Next.js (App Router, TypeScript strict) — same as ChatFlow webapp
- **Database**: Supabase (likely a new project, separate from ChatFlow's shared one — to be decided)
- **Vector store**: Supabase `pgvector` extension (no new infra needed)
- **LLM**: OpenAI gpt-4o-mini (cousin's choice may differ — confirm)
- **Embeddings**: OpenAI text-embedding-3-small (~$0.50 one-time for 200 products)
- **WhatsApp delivery**: **GreenAPI** (third-party WhatsApp Web gateway, NOT Meta Cloud API)
- **Deployment**: TBD — could deploy to ChatFlow's existing VPS or a new one. Cousin's preference matters here.

## Why GreenAPI, not Meta Cloud API

The founder's Meta Business Account is currently restricted (review pending). The cousin uses GreenAPI for his own product and recommended it. Trade-offs:

| Concern | Meta Cloud API | GreenAPI |
|---|---|---|
| Founder's Meta block | Blocker | Irrelevant |
| Cousin's number migration | Required | Not needed |
| Setup time | 1-2 weeks | Same day |
| TOS status | Official | Gray area, ban risk exists |
| Cost | $50-100/mo BSP + per-msg | $5-30/mo flat |
| Cousin keeps WhatsApp Business app | No | Yes — bot runs in parallel |

**Risk to manage**: GreenAPI is technically against WhatsApp TOS. Real businesses have been banned. The customer must understand and accept this. Document it in any service agreement.

See `docs/greenapi-delivery.md` for integration details.

## What's reusable from ChatFlow

ChatFlow lives at `../chatflow-project/webapp/`. About **70% of its code transfers directly**. When building, lift these files/patterns:

| From ChatFlow | What it does | Lift it |
|---|---|---|
| `webapp/lib/supabase/client.ts`, `server.ts` | Supabase client setup | Direct copy, possibly new project URL |
| `webapp/lib/business/types.ts` | BusinessConfig type pattern | Adapt for products |
| `webapp/lib/business/router.ts` | Smart router (bypass LLM for 60% of messages) | Direct copy, adapt patterns |
| `webapp/lib/ai/engine.ts` | OpenAI wrapper | Direct copy |
| `webapp/app/api/bot/route.ts` | Bot orchestration pipeline | Adapt — replace state machine with RAG retrieval |
| `webapp/lib/whatsapp/` | Cloud API webhook skeleton | **Replace with GreenAPI** — different shape but same idea |
| `webapp/middleware.ts` | Maintenance mode + image whitelist | Direct copy if needed |
| Hebrew RTL CSS patterns from `webapp/app/globals.css` | Owner dashboard styling | Extract relevant pieces |

The state machine (`states.ts`) does NOT transfer — that's appointment-flow specific. The RAG retrieval logic replaces it entirely.

## What is NOT in scope (do not build)

- Appointment booking (this is e-commerce, not a salon)
- Customer memory layer (interesting later, not for v1)
- Owner notifications via WhatsApp (later phase)
- Self-service onboarding (this is a custom build for one customer)
- Multi-tenant routing (single customer to start, may add later if other prospects ask)
- Payment integration (his existing CashCow checkout handles this)
- Generic "ChatFlow for e-commerce" product (build for HIM first, generalize only after he's paying and using it)

## Hard rules

- **Do NOT promise WhatsApp until GreenAPI is tested on his number end-to-end.** Skeleton code is not the same as working delivery.
- **Do NOT over-engineer multi-tenant infrastructure.** This is one customer. Hardcode his store config for now.
- **Do NOT build features the customer didn't ask for.** RAG over products + Q&A + product links + handoff to human for orders/returns. That's it for v1.
- **Do NOT invent product data.** If a product description is thin, the bot says "I have these models, here are links" — it does NOT make up specs.
- **Bot must handle Hebrew naturally.** Test prompts with real Hebrew water-filtration questions before shipping.
- **Bot must NOT respond if the human (cousin) just replied manually within the last N seconds.** Race condition detection is required.
- **Do NOT touch the cousin's existing CRM or website code.** We integrate, we don't modify his stuff.
- **Be honest about GreenAPI risks** in any document the customer sees.

## Brand and tone (when bot speaks)

- **Hebrew RTL**, plain language, customer-service tone (not salon-secretary tone — different vertical)
- Speaks to a customer browsing for a water filter, often with a specific compatibility question
- **No "AI" or "chatbot" framing** — just helpful answers
- **Use the store's actual product names** (with Hebrew + English brand variants)
- **When uncertain, escalate to human, not hallucinate**
- Tone: helpful, technical-but-accessible, like a knowledgeable shop assistant

## Open questions blocking the build

See `docs/open-questions.md` — 5 questions for the cousin. Most important:

1. **Catalog access**: CSV export from CashCow admin?
2. **Top customer questions** (the 5 most common ones today)
3. **Catalog quality** (do descriptions have specs, or just marketing?)
4. **GreenAPI account** (does he already have one we can use?)
5. **Manual reply frequency** (race condition planning)

## Reference docs in this folder

- `README.md` — quick orientation
- `docs/customer-context.md` — who the cousin is, what he wants, sensitivities
- `docs/site-research.md` — everything we know about merital.co.il technically
- `docs/greenapi-delivery.md` — GreenAPI architecture, risks, integration plan
- `docs/open-questions.md` — what we still need from the customer
- `plan/mvp-roadmap.md` — phased build plan with rough estimates

## Important: this is NOT the standard Next.js you might know

When implementation starts, the framework will likely be Next.js 16+ which has breaking changes from older versions. **Read the Next.js docs in `node_modules/next/dist/docs/` before writing route handlers, middleware, or any framework-specific code.** Heed deprecation notices. ChatFlow's webapp has the same caveat — see its `webapp/AGENTS.md`.
