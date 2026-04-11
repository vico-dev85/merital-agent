# Customer Context

## Who

**Relationship**: Cousin of ChatFlow's founder. Family.

**Business**: Owns merital.co.il — an Israeli e-commerce store selling water filtration products (filters, reverse osmosis systems, scale prevention, water bars, faucets, replacement kits). Multiple brands: Noga, IPS KalyxX, ROP DOMO, GrindMaster, etc.

**Other thing he owns**: A separate CRM/chatbot product he built himself that has RAG and is not focused on appointments. Details unclear — he runs/sells this independently. **Treat it as a competing product.** Don't probe. Don't ask to integrate with it. Don't share ChatFlow's roadmap with him.

## Tech sophistication

**HIGH.** He built his own CRM product with RAG. He understands embeddings, vector search, prompt engineering, the gap between "demo" and "production." He will:

- Notice corner-cutting
- Test the bot with hard questions designed to break it
- Compare the bot to what he himself could build
- Gently call out hallucinations or vague answers
- Be patient with bugs because he knows the territory
- NOT be impressed by superficial polish — only by answers that actually help

## What he wants (verbal, not yet written)

A WhatsApp bot for his store that:

1. Knows about all his products via RAG over the catalog
2. Answers customer product questions in Hebrew
3. Sends links to relevant product pages
4. Replaces his current basic WhatsApp Business auto-replies
5. Hands off to him for things it can't answer (orders, returns, complaints)

## Current customer experience he's replacing

- He has WhatsApp Business app on his phone
- A few basic auto-replies set up (probably "thanks, we'll get back to you")
- He manually answers most messages
- His on-site search is Algolia-powered (so customers can search products on the website itself, but on WhatsApp he gets the same questions over and over)

## Decision criteria

He said: **"If it's good, I'll be your first customer."**

That's a verbal commitment, no contract, no price agreed. Until something is shipped and tested, it's an intent — not a deal.

## Constraints he hasn't said but probably matters

- He's running an active business — the bot must NOT mess with his existing WhatsApp customer relationships. If it sends a wrong answer, that's his customer who got the wrong answer, not a hypothetical prospect.
- He has his own CRM product to maintain. He's busy. **Don't expect lots of his time for setup or feedback iteration.** Get it right with minimal back-and-forth.
- He's family. The deal is real but the social cost of failure is also real. Be honest about what we can and can't do.

## Sensitivities to avoid

- **Don't probe his CRM product.** Not your business. If he brings it up, listen.
- **Don't compare ChatFlow to his product** out loud. Even if you think yours is better. Even if you think his is better.
- **Don't share ChatFlow's roadmap** with him. He's a competitor in adjacent space.
- **Don't promise WhatsApp delivery** until GreenAPI is tested on his actual number, end-to-end.
- **Don't quote a price** until the catalog access and scope are confirmed. A wrong price (too high → rejection, too low → resentment) burns family relationships.
- **Don't assume his product descriptions are good.** They might be thin marketing copy. The bot's quality depends on this — if data is thin, the bot will be mediocre, and that's a content problem he must solve, not a software problem.

## What he's already shown willingness to accept

- **GreenAPI over Meta Cloud API** — he uses it himself for his own product. He knows the gray-area risks. Don't waste time talking him out of it.
- **Hebrew-first** — his store and customers are Israeli.

## What we don't know yet

See `open-questions.md`. The 5 critical things to learn from him before any architecture decisions are final:

1. Catalog access method (CSV / admin login / Algolia keys / nothing)
2. Top 5 customer questions (real ones from his phone)
3. Catalog quality (specs vs marketing)
4. GreenAPI account (does he have one we can use)
5. Manual reply frequency (race condition planning)

## Suggested opening line for the next conversation with him

> "I looked at your site — water filtration, ~150 products, on CashCow. I want to scope this properly before I give you a real plan and price. Can I ask you some questions?"

That frames it as professional due diligence, not interrogation.

## Key risks in the relationship

| Risk | Likelihood | Impact |
|---|---|---|
| He decides yours is worse than what he could build himself | Medium | Loses the deal, awkward family dynamic |
| Bot ships, makes a wrong answer to a real customer | Medium | Damages his business AND your reputation |
| WhatsApp number gets banned (GreenAPI TOS risk) | Low-Medium | He loses his business contact channel — major |
| He pays once, never engages again | Low | Lose long-term relationship value |
| Family conflict over money | Low | Worse than losing any other customer |

The right move is **slow, careful, brutally honest, no over-promising.**
