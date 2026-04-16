# Merital Bot — Focused Questions After Reading the State Document
## Only what I still need to prescribe the right fix

The state document is excellent and already answers 70% of what I'd normally ask.
These remaining questions target the HOW — because the document clearly explains WHAT breaks but not how the system is wired underneath.

---

## A. The Pipeline (most critical section)

1. **What happens when a message arrives?** Walk me through the exact steps, in order. Is it:
   - Single LLM call (message + history + system prompt → response)?
   - Or multi-step (extract intent → retrieve products → reason → generate response)?
   - Or something else?

2. **Is there a separate extraction/classification step before the main LLM call?** 
   - If yes: what does it extract? (intent, need category, constraints?) What model runs it? What's the prompt?
   - If no: the main LLM is doing everything in one pass — correct?

3. **What does the "conversation state" in Supabase actually look like?** 
   - Is it just the message transcript (last N messages)?
   - Or is there structured JSON state (like `{primary_need: "drinking_water", budget: "medium", confirmed_product: "X"}`)?
   - Show me an actual row or schema if possible.

4. **How does product knowledge get into the LLM context?**
   - Is the full catalog in the system prompt?
   - Is it RAG (embedding search → inject relevant products)?
   - Is it rule-based routing (intent → hardcoded product block)?
   - Something else?

## B. The System Prompt

5. **Can you share the actual system prompt?** (The full text, not a summary.)
   - This is the single most important thing I need to see.
   - If it's very long, the top priority sections are: personality/tone instructions, product knowledge format, and any "do not" rules.

6. **Is there one system prompt or multiple?** (e.g., different prompts for different "lanes" like Tami4 vs general drinking water vs scale prevention)

7. **How long is the system prompt in tokens?** (Rough estimate is fine — is it 500 tokens? 2,000? 8,000? 20,000?)

## C. The LLM

8. **Which model?** (Claude Sonnet, Claude Haiku, GPT-4o, GPT-4o-mini, etc.)

9. **What temperature setting?**

10. **Is there any tool use / function calling?** (e.g., the LLM can call a "lookup_product" tool, or a "check_policy" tool) Or is everything injected into context upfront?

## D. The Extraction Bug (Section 3.4 of the doc)

11. **The "assistant-framing contamination" problem — is this happening because:**
   - The raw transcript (including assistant messages) is fed to an extractor that can't distinguish between "assistant asked X" and "customer confirmed X"?
   - Or because the LLM sees its own previous question in the history and treats the customer's next message as an answer to that specific question, even when it isn't?
   - Or some other mechanism?

12. **Has anyone tried explicitly separating confirmed facts from hypotheses in the state?** If yes, what happened?

## E. Product Data

13. **How many products/SKUs total?**

14. **What does a single product entry look like?** (Show me one example — fields, format, level of detail, compatibility info)

15. **Is there a product-to-problem mapping?** (e.g., "scale prevention for whole house → product X, Y" / "drinking water for Tami4 owner → product A, B") Or does the LLM figure this out from descriptions?

## F. What I Do NOT Need

These were in my original questionnaire but the state document already answered them:
- ❌ Whether it handles Hebrew (it does, imperfectly)
- ❌ Whether there's human handoff (there is)
- ❌ Whether conversations are logged (they are, in Supabase)
- ❌ What the failure modes are (document covers this thoroughly)
- ❌ Whether it's been tested with real users (it has, in supervised mode)
- ❌ What the deployment status is (supervised trial, not live)
- ❌ What the tone problems are (document covers this)

---

## Priority Order

If the builder can only answer 3 things, these are the ones:
1. **The system prompt** (question 5)
2. **The pipeline walkthrough** (question 1)
3. **The conversation state schema** (question 3)

Everything else I can work around. These three I cannot.
