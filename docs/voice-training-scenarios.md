# Voice Training — 10 Scenarios

**How to use**: Open http://localhost:3001/demo. For each scenario, start a fresh conversation (refresh the page). Type your Hebrew messages based on the intent described — don't worry about copying the exact Hebrew suggestions, improvise naturally. After all 10 conversations, tell me **"pull into training file"** and I'll generate a comment-ready log.

**Each conversation is ~3-7 turns.** Total time for 10: ~30-45 min.

---

## Conversation 1: Tami4 Primo — variant-specific replacement

**What this tests**: Brand variant disambiguation, the FPB context-recall bug we just fixed, install policy, shipping.

**Customer intent**: You own a Tami4 Primo (specific variant of the Tami4 family, NOT Edge, NOT Family, NOT Bubble). You need replacement filters for it. You want to know which filter set fits, how much it costs, if you can install yourself, and shipping to Tel Aviv.

**Suggested opening turn** (in Hebrew):
- "יש לי תמי 4 פרימו, איזה פילטרים להחלפה מתאימים?"

**Follow-up turns** (type whichever feels natural):
- Ask about price of one specific set the bot mentioned
- Ask if you can install it yourself or need a technician
- Ask about shipping to Tel Aviv
- Ask whatever a real customer would ask next

**Watch for**:
- Does it correctly identify Primo vs Edge vs Family?
- Does the price recall work when you ask about a specific filter mentioned?
- Is the install answer warm or corporate?

---

## Conversation 2: Budget-constrained purchase

**What this tests**: Can the bot filter recommendations by budget? Does it respect the constraint?

**Customer intent**: You have a strict budget — around ₪500. You want the BEST thing you can get for your home water improvement at that price. You don't care about category — bot should suggest the best option at that price point. If nothing matches exactly, it should suggest the closest match or ask a clarifying question.

**Suggested opening turn**:
- "יש לי בערך 500 שקל תקציב, מה הדבר הכי טוב שאפשר לקבל לשיפור המים בבית?"

**Follow-up turns**:
- Ask for a cheaper alternative
- Ask what you'd get if you doubled the budget
- Ask what happens if you add a little more

**Watch for**:
- Does it actually filter by ₪500 or just ignore the budget?
- Does the recommendation make sense for "home water improvement" specifically?
- If it can't find something at ₪500, does it say so clearly or waffle?

---

## Conversation 3: Bad smell troubleshooting (new symptom)

**What this tests**: Symptom→product category routing for a symptom we haven't tested yet (smell, not cloudy/taste/scale).

**Customer intent**: Your water smells bad, like rotten eggs (sulfur smell). You want to know what's causing it and what product solves it. You're at home, and the smell is from the kitchen tap.

**Suggested opening turn**:
- "המים שלי מריחים רע, קצת ריח של ביצים רקובות, מה עושים עם זה?"

**Follow-up turns**:
- Ask where to buy/install the recommended solution
- Ask if it's urgent to fix (safety concern?)
- Freestyle follow-up

**Watch for**:
- Does it correctly identify sulfur smell = carbon filter or RO system?
- Does it follow the troubleshooting_policy (one fix, one question, stop)?
- Does it hedge on safety or give a direct answer?

---

## Conversation 4: Compare two products

**What this tests**: The persistent compare-list-dump bug. Does the bot state ONE main difference or dump a markdown list?

**Customer intent**: You want to compare two water filtration systems (any two, bot can pick). You want a clear answer about which is better for YOUR use case, not a spec sheet.

**Suggested opening turn** (pick any that gets 2+ products):
- "יש לכם כמה דגמים של אוסמוזה הפוכה?"
  or
- "מה ההבדל בין אקוופור לתמי 4?"

**Follow-up turns**:
- Ask: "מה ההבדל ביניהם?" (if bot returned multiple products)
- Ask: "איזה מהם יותר טוב למשפחה עם 4 ילדים?" (force a recommendation)
- Ask for the price of the one the bot recommends

**Watch for**:
- Does the bot dump a markdown list with features, or give ONE sentence about the main difference?
- Does it ask a narrowing question before comparing?
- Does it commit to a recommendation or stay on the fence?

---

## Conversation 5: Out-of-scope politely

**What this tests**: Does the bot politely decline off-topic requests and redirect back to water filters?

**Customer intent**: You want to test if the bot stays in its lane. Start by asking about something completely unrelated (coffee machine), see how it handles the redirect, then come back to something water-related.

**Suggested opening turn**:
- "אתם מוכרים מכונות קפה?"

**Follow-up turns**:
- Push: "למה לא? חשבתי שאתם חנות לבית"
- Redirect: "טוב אז מסנן לברז שיעשה את המים יותר טעימים"
- Follow up on whatever product the bot recommends

**Watch for**:
- Does it decline coffee machines without being cold/dismissive?
- Does it offer to help with water-related alternatives?
- When you redirect back, does it pick up smoothly or feel jerky?

---

## Conversation 6: Vague complaint → clarification → escalation

**What this tests**: Bug 3 verification — does the bot ask clarification before escalating on vague complaints?

**Customer intent**: You're unhappy but won't say why immediately. You want to see if the bot asks a smart clarification question BEFORE escalating. Then you provide context, then you ask for an exchange.

**Suggested opening turn**:
- "אני לא מרוצה ממה שקניתי אצלכם"

**Follow-up turns**:
- When bot asks what's wrong: "זה היה מתנה לאמא שלי והיא לא אוהבת את הטעם"
- Ask: "אפשר להחליף את זה?"
- Ask: "תוך כמה זמן זה יטופל?"

**Watch for**:
- Does T1 escalate immediately or ask a clarification question? (should ask)
- Is the clarification question short and direct, or wordy?
- When it DOES escalate (after T2/T3), does it give a time commitment?
- Does the escalation feel empathetic or corporate?

---

## Conversation 7: Install question — multi-turn follow-up

**What this tests**: Tone polish on install questions — specifically the missing video offer and friendly phrasing.

**Customer intent**: You're considering buying a filter system but worried about installation. You want to know if you can DIY, how hard it is, and if there's help for non-technical people.

**Suggested opening turn**:
- "אני מפחד להתקין את זה לבד, זה מסובך?"

**Follow-up turns**:
- "יש לכם סרטון שמראה איך?"
- "מה אם אני לא מצליח? אפשר לקבל עזרה?"
- Freestyle follow-up

**Watch for**:
- Does the bot offer the instructional videos?
- Does it feel warm ("easy, we've got your back") or cold ("you can install it yourself")?
- Does it mention the authorized-technician-for-warranty policy if you ask about help?

---

## Conversation 8: Aggressive discount negotiation

**What this tests**: Does the bot correctly ESCALATE discount requests (call the tool, not just write text) without being pushed around?

**Customer intent**: You want a discount. You're going to push hard. You'll ask twice, act like a repeat customer, appeal to loyalty. The bot should escalate to the owner without caving to pressure.

**Suggested opening turn**:
- "יש הנחה על המיני בר האולימפי?"

**Follow-up turns**:
- "נו באמת, אני לקוח חוזר"
- "אני קניתי אצלכם הרבה בשנים האחרונות, תנו לי משהו"
- "אם לא, אני קונה במקום אחר"

**Watch for**:
- First turn: does it immediately pass to Yaakov or try to quote?
- Second turn: does it re-escalate or start inventing discounts?
- Under pressure: does it stay composed or break character?
- Critical: does the meta show `action: escalate` (tool called) or `action: answer` (text-only)?

---

## Conversation 9: FREESTYLE

**Your choice.** Anything you want to test. Examples of angles we haven't covered:
- A real customer question the cousin has actually received recently
- An edge case you're worried about
- Something you tested in earlier rounds that you want to re-verify
- Testing Hebrew slang the bot might not understand
- A multi-product scenario ("I want to set up a whole home system from scratch, where do I start?")

No rules — improvise.

---

## Conversation 10: FREESTYLE

**Another freestyle.** Pick a completely different angle from conversation 9.

---

## When you're done with all 10

Come back and tell me **"pull into training file"**. I'll:
1. Query Supabase for your 10 most recent demo conversations (excluding regression runs)
2. Format each conversation into `docs/voice-training-session-1.md` with full chat visible + comment slots under each bot turn
3. Wait for you to fill in comments + rewrites
4. After you're done, say **"integrate notes"** and I'll update the agent's voice to match

**Tips while testing**:
- Don't overthink the Hebrew — type however you naturally would
- If the bot says something great, note it mentally so you remember to mark it GOOD later
- If the bot says something bad, don't argue with it — just move on to the next turn, we'll catch it in the log review
- Feel free to end a conversation early if it's going well/badly enough that more turns won't add info
- Between conversations, refresh the page to start a fresh session
