# Merital Bot

A RAG-powered WhatsApp assistant for **merital.co.il**, an Israeli water filtration e-commerce store.

## What it does (when built)

- Answers customer questions on WhatsApp about products, compatibility, replacements
- Searches the store's product catalog using vector embeddings
- Links customers to the right product pages
- Hands off to a human (the store owner) when it doesn't know or when the customer needs real support
- Runs in parallel with the owner's existing WhatsApp Business app — owner can still reply manually anytime

## Status

**Pre-build scoping phase.** No code yet. Awaiting answers from the customer on 5 critical questions before architecture is finalized.

## Where to start (for Claude Code or any human)

1. **Read `CLAUDE.md`** — full project context, customer, tech stack, constraints, hard rules
2. **Read `docs/open-questions.md`** — what we don't know yet (these answers shape the build)
3. **Read `docs/customer-context.md`** — who the customer is and the relationship dynamics
4. **Read `docs/site-research.md`** — what we already learned about merital.co.il
5. **Read `docs/greenapi-delivery.md`** — why we're using GreenAPI instead of Meta Cloud API
6. **Read `plan/mvp-roadmap.md`** — phased build plan once scoping is done

## Relationship to ChatFlow

This is a sibling project to **ChatFlow** (`../chatflow-project/`). About 70% of ChatFlow's code is reusable here — see "What's reusable from ChatFlow" in `CLAUDE.md`. They share the same founder. Long-term, this might become "ChatFlow for e-commerce" or stay as a one-off custom build, depending on whether other e-commerce prospects materialize.

## Customer relationship in one sentence

The customer is the founder's cousin. He's tech-savvy, owns a competing CRM product, is offering to be the first paying customer **if the bot is genuinely good**. Don't impress him with polish — impress him with answers that actually help his real customers.
