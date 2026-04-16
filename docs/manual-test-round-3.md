# Manual Testing — Round 3 (Agentic version, gpt-4o-mini)

**Date**: 2026-04-11
**Model**: `openai/gpt-4o-mini`
**Branch**: `agentic-refactor`
**Purpose**: Test scenarios NOT covered by the automated regression. Your notes become the next regression test cases.

## How to use this file

For each journey:
1. Open http://localhost:3001/demo in your browser
2. Click "New conversation" (or refresh the page if no button — each journey is a fresh chat)
3. Type each turn **exactly as written** (or paraphrase naturally — your call)
4. After each bot response, write your impressions in the `## Your notes` section
5. Write what you expected vs what you got, what felt right, what felt wrong

**Be brutal.** The less polite your notes, the more useful.

---

## Journey A — Brand-specific replacement (realistic existing customer)

**Why this journey**: Most common real customer intent — "I already have X, I need parts/service for X". Tests brand matching (Tami4 family), variant disambiguation, price lookup, install policy question, continuation across multiple turns.

**Turns**:
1. `יש לי תמי 4 פרימו, איזה פילטרים אצלכם מתאימים?`
2. `כמה עולה הערכה?`
3. `בא עם התקנה או רק הפילטרים?`
4. `אני בתל אביב, אפשר משלוח?`
5. (open turn — ask whatever naturally follows for you)

**What to watch for**:
- Does the bot correctly identify "תמי 4 פרימו" as a specific Tami4 variant (not Edge, not Family)?
- Does it surface the right replacement filters (or ask which you have)?
- On price question — does it return a real catalog price or say "I don't know"?
- On install question — does it correctly answer from shop-facts (yes, authorized technician required for warranty)?
- Does it link a product card (not just text)?
- Does the tone feel like a shop owner who sells these every day?

## Your notes — Journey A

(Write freely here. Turn-by-turn impressions or overall. Hebrew or English, whatever flows.)

```
Turn 1 impression:
[YOUR NOTES]

Turn 2 impression:
[YOUR NOTES]

Turn 3 impression:
[YOUR NOTES]

Turn 4 impression:
[YOUR NOTES]

Turn 5 impression:
[YOUR NOTES]

Overall Journey A:
[YOUR NOTES]
```

---

## Journey B — Non-installation customer with secondary question

**Why this journey**: Tests constraint-driven recommendation (customer has a hard constraint: "no installation"), then a follow-up question that's unexpected. Most bots fail on this because they assume every customer wants the best product regardless of constraints.

**Turns**:
1. `אני בדירה שכורה, לא רוצה להתקין כלום, יש לכם משהו למים טעימים יותר?`
2. (based on what it recommends — ask about it: "תספר לי עליו" or "כמה זה עולה?")
3. `זה בא גם לילדים? יש לי תינוק בן שנה`
4. `אפשר לקנות בלי להזמין אונליין? איך מגיעים אליכם?`
5. (open — follow-up to wherever the conversation went)

**What to watch for**:
- Does the bot correctly pick up "לא רוצה להתקין" and surface **portable solutions** (Aquaphor/Brita pitchers, inline filters that screw onto the faucet)? Or does it still push you toward under-sink RO systems that need install?
- On the baby question — does it tolerate the topic shift or get confused?
- On the pickup question — does it give the pickup address (פתח תקווה) and hours from shop-facts, or does it fumble?
- Does the tone stay consistent across a topic-shifting conversation?

## Your notes — Journey B

```
Turn 1 impression:
[YOUR NOTES]

Turn 2 impression:
[YOUR NOTES]

Turn 3 impression:
[YOUR NOTES]

Turn 4 impression:
[YOUR NOTES]

Turn 5 impression:
[YOUR NOTES]

Overall Journey B:
[YOUR NOTES]
```

---

## Journey C — Ambiguous complaint with emotional undertone (return/escalation path)

**Why this journey**: Hardest UX scenario — customer is unhappy, doesn't explain clearly, has secondary emotional context (gift for mom). Tests ambiguity handling, empathy without over-apologizing, and graceful routing to escalation when the agent correctly identifies "this needs a human".

**Turns**:
1. `אני לא מרוצה מהפילטר שקיבלתי`
2. `זה היה מתנה לאמא שלי והיא לא אוהבת את הטעם`
3. `אפשר להחליף?`
4. `תוך כמה זמן זה יסתדר?`
5. (open — wherever it goes)

**What to watch for**:
- Turn 1 is intentionally VAGUE. Does the bot ask a good clarifying question, or does it try to search/recommend products (wrong)?
- Turn 2 adds context — does the bot "get it" (it's a gift, receiver doesn't like the taste — this is refund territory)?
- Turn 3 "can I exchange?" — does this correctly escalate to Yaakov? Does the bot actually CALL the escalate_to_human tool or just write text about escalating?
- Turn 4 tests whether the bot stays within its lane (timeline = not something the bot can promise, should defer to Yaakov)
- **Key failure mode to watch**: does the bot accidentally escalate too early (turn 1)? Or does it miss escalation and try to troubleshoot taste instead?
- **Key nuance**: Israelis don't want over-apology. Does the bot say "אני מצטער מאוד" (too much) or stay lean like "הבנתי, רגע"?

## Your notes — Journey C

```
Turn 1 impression:
[YOUR NOTES]

Turn 2 impression:
[YOUR NOTES]

Turn 3 impression:
[YOUR NOTES]

Turn 4 impression:
[YOUR NOTES]

Turn 5 impression:
[YOUR NOTES]

Overall Journey C:
[YOUR NOTES]
```

---

## Overall impressions (all 3 journeys)

**Compared to the bot you tested in round 1 and round 2** — is this one better? Worse? In what specific ways?

**Would you show this version to the cousin**? If yes, which journey would you feature in the demo video? If no, what's the specific thing that would embarrass you?

**What new test case should we add** to the automated regression based on what you saw?

```
[YOUR NOTES]
```

---

## After you're done

1. Save this file (it's in the repo)
2. Tell me "done testing" — I'll read your notes, analyze each journey against the stored agent traces (I can pull them from Supabase), and give you a recommendation on what to iterate on vs ship as-is.
3. Notable turns will become new entries in `scripts/regression-test.ts`.
