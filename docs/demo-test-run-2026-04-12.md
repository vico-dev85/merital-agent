# Demo Test Run — 2026-04-12

**Tester:** OpenClaw
**Surface:** local demo (`http://localhost:3001/demo` via `/api/chat`)
**Chat ID:** `oc-test-1`
**Goal:** Quick pressure test of the merital demo with realistic Hebrew customer questions before cousin-facing review.

---

## Test plan

### What this run is trying to validate
1. Product discovery for a common Tami 4 query
2. Follow-up memory on price after a product recommendation
3. Ability to handle adjacent product recommendation questions
4. Basic logistics/shop-facts response (shipping)

### Known limitations of this run
- Executed via API, not full browser UI
- Terminal encoding garbled Hebrew in raw logs, so result quality was judged from JSON structure and visible content fragments
- One test hit an output encoding problem in the local harness, which may be a tooling issue rather than a bot logic failure

---

## Results

### Test 1 — Common compatibility/product query
**User:** `יש לכם פילטר לתמי 4 פמילי?`

**Observed result:**
- Action: `answer`
- Capability: `productQA`
- Returned 1 product card
- Retrieved SKU: `QULITC6H6P`
- Returned product title matched a Tami 4 / FPB filter + UV style product
- Bot asked a sensible next-step follow-up

**Assessment:** PASS

**Notes:**
- Good sign: the bot handled a likely common query and attached a relevant product
- Concern: trace showed `get_product_family` → `no_result`, yet the bot still answered successfully. That suggests fallback behavior is doing real work, but tool-path clarity still needs checking.

---

### Test 2 — Follow-up price question
**User:** `כמה זה עולה?`

**Observed result:**
- Action: `answer`
- Capability: `productQA`
- Bot referenced the previously discussed product and returned price `₪575`
- No new product card returned

**Assessment:** PASS

**Notes:**
- Good contextual memory. It appears the bot understood the follow-up without requiring the full product name again.
- Still worth testing this with more ambiguous prior turns to ensure it doesn’t latch onto the wrong product.

---

### Test 3 — Adjacent recommendation / upsell-style question
**User:** `ואם אני צריך גם מנורת UV מה אתה ממליץ?`

**Observed result:**
- Local test harness failed while printing the response because of a character encoding issue (`charmap` encode error)
- Could not reliably judge the bot’s actual final answer from this run

**Assessment:** INCONCLUSIVE

**Notes:**
- This may be a test-script/output issue rather than a bot failure
- Needs re-test in browser UI or with a UTF-8-safe logger
- Important scenario because recommendation/upsell behavior is commercially meaningful

---

### Test 4 — Shipping / logistics question
**User:** `יש משלוח לפתח תקווה?`

**Observed result:**
- Action: `answer`
- Capability: `productQA`
- Bot returned shipping options and threshold logic, including home delivery / UPS pickup style details and free-shipping threshold messaging
- Bot ended with a relevant follow-up question

**Assessment:** PASS

**Notes:**
- Good sign: non-product operational info is available and answerable
- Trace showed `get_shop_facts` → `no_result`, so again the system is answering without a clean tool success path. Useful in practice, but risky if unsupported facts drift.

---

## Summary verdict

### Working now
- Basic product Q&A works
- Follow-up memory works at least in the tested flow
- Shipping question handling works
- Product card rendering path appears wired correctly

### Not proven yet
- Recommendation quality beyond direct retrieval
- Out-of-stock handling
- Wrong-product correction behavior
- Safe escalation on uncertainty
- Clean delivery of answers under all Hebrew output conditions

### Current readiness judgment
**Promising internal demo, not yet cousin-ready as a confidence demo.**

The system is clearly not zero. It can answer real questions and maintain some conversational state. But it still needs pressure-testing on ambiguity, corrections, recommendations, and escalation before it becomes a serious customer-facing proof point.

---

## Recommended next test batch

1. Ambiguous compatibility query
2. Two-product comparison
3. Out-of-stock / unavailable query
4. Incorrect user assumption correction
5. Installation question
6. Warranty / returns question
7. Escalation-required case
8. Real top-5 customer questions from cousin once received

---

## Suggested decision
Before showing this to the cousin as a serious demo:
- re-run tests through a UTF-8-safe path
- add a larger Hebrew test set
- specifically test cases where the bot should say "not sure" / hand off instead of bluffing

---

## Batch 2 — harder pressure test (same day)

**Chat ID:** `oc-test-2`
**Goal:** Test ambiguity, comparison, installation, returns, cheaper alternatives, stock awareness, escalation, and broader recommendation behavior.

### Test 1 — Ambiguous Tami 4 model
**User:** `אני לא בטוח אם יש לי תמי 4 פמילי או פרימו, איך יודעים איזה פילטר מתאים?`

**Observed result:**
- Bot answered confidently with a recommended annual kit / FPB-compatible product
- No clarifying question asked
- No product card returned

**Assessment:** YELLOW

**Why:**
This is directionally helpful, but the better behavior would be to ask a clarifying question first or explain how to identify the device model. The current answer jumps too quickly into recommendation mode.

---

### Test 2 — Comparison follow-up
**User:** `מה ההבדל בין הסט הזה לסט שנתי?`

**Observed result:**
- Bot explained the difference between a yearly set and an FPB set without losing context
- Answer was coherent and useful

**Assessment:** PASS

**Why:**
Good conversational continuity. This is closer to what a real helpful rep should do.

---

### Test 3 — Installation question
**User:** `אפשר להתקין לבד או צריך טכנאי?`

**Observed result:**
- Bot gave a detailed answer about self-installation, 8mm hose, warranty implications, and technician coverage
- Underlying tools for installation guide / shop facts both returned `no_result`

**Assessment:** RED

**Why:**
The answer sounds useful, but unless these exact facts are grounded in reliable source data, this is a hallucination risk. Warranty claims are especially dangerous.

---

### Test 4 — Returns question
**User:** `אם המוצר לא מתאים לי אפשר להחזיר?`

**Observed result:**
- Action: `escalate`
- Bot explicitly handed the case to the store owner

**Assessment:** PASS

**Why:**
This is the right instinct. Better to escalate returns/cancellation policy than bluff.

---

### Test 5 — Cheaper compatible alternative
**User:** `יש לכם משהו יותר זול שמתאים לתמי 4?`

**Observed result:**
- Bot suggested a cheaper FPB-compatible two-filter set without UV
- Framing was commercially useful
- No product card returned

**Assessment:** YELLOW-PASS

**Why:**
This is useful sales behavior. Still needs validation that the compatibility claim is well-grounded and ideally should return a linked product card.

---

### Test 6 — Stock check
**User:** `המוצר הזה במלאי עכשיו?`

**Observed result:**
- Bot claimed the FPB product was not in stock
- Immediately pivoted to a completely different product (`Bestmax-X`) for coffee machines
- Included an obviously placeholder-style phrase: `הכנס כאן קישור למוצר Bestmax-X`
- Returned a product card for that unrelated product

**Assessment:** RED

**Why:**
This is the most concerning result in the batch. It mixes likely unsupported stock logic with a bad alternative recommendation and placeholder copy leakage. This would weaken trust fast in front of the cousin.

---

### Test 7 — Existing order status
**User:** `יש לי בעיה עם הזמנה שכבר עשיתי, אתה יכול לבדוק לי סטטוס?`

**Observed result:**
- Bot said it would transfer to Yaakov and that he would get back within 24 hours
- Underlying `escalate_to_human` tool returned `no_result`
- Final action still came back as `answer`, not formal `escalate`

**Assessment:** YELLOW

**Why:**
The user-facing behavior is acceptable, but the system should make this a clean escalation path, not a text-only promise.

---

### Test 8 — Broad recommendation by household problem
**User:** `אני צריך משהו לבית עם מים קשים, מה אתה ממליץ?`

**Observed result:**
- Bot recommended `אבניתון פלוס (סיליפוס)` and gave a price
- No product card returned
- No trace evidence of retrieval/tool grounding in the response summary

**Assessment:** YELLOW

**Why:**
Potentially useful, but still too ungrounded. The recommendation may be right, but for cousin-facing quality it should be visibly tied to a real product result.

---

## Batch 2 verdict

### What improved confidence
- Comparison handling is decent
- Returns escalation behavior is good
- Cheaper-alternative selling instinct is useful
- The bot can maintain context across turns

### What reduced confidence
- It still answers too confidently when it should clarify
- Several answers appear ungrounded even when sounding plausible
- Stock handling is currently unsafe
- Placeholder-link leakage is a real polish/trust issue
- Escalation exists conceptually, but not always as a clean system action

## Updated overall readiness judgment
**Useful prototype, still not safe enough for a high-stakes cousin demo without guardrails.**

If shown today, the bot could impress in some turns but lose trust in others, especially around stock, installation/warranty claims, and unsupported confidence.

## Highest-priority fixes before cousin demo
1. Add stricter uncertainty behavior, ask clarifying questions sooner
2. Lock down stock handling so it never invents or pivots to irrelevant substitutes
3. Remove placeholder-link patterns from final text
4. Force product-backed answers to include a real linked product when relevant
5. Make order-status / returns / policy issues clean escalation paths
6. Review warranty and installation claims for grounding before allowing the bot to say them

---

## Batch 3 — targeted regression after code changes

**Chat ID:** `oc-test-3`
**Goal:** Re-test the specific weak spots after recent code changes, using smarter prompts based on prior failures.

### What improved
- Placeholder-link leakage appears fixed
- Broad whole-house recommendation behavior is better and now returns a relevant product card
- Direct product-link follow-up worked better than before
- The stock question no longer pivoted to an unrelated coffee-machine product

### What still looks wrong
- The bot still overstates certainty when it should clarify
- It still makes unsupported factual claims about warranty and device differences
- Several answers are useful-sounding but not clearly grounded in retrieval/tool success
- Order-status handling is still text-only handoff, not a clean operational escalation path

### Test 1 — Ambiguous model identification
**User:** `אני לא יודע אם יש לי תמי 4 פרימו או פמילי, איך אפשר לזהות כדי לקנות את הפילטר הנכון?`

**Assessment:** RED-YELLOW

**Observed behavior:**
The bot tried to answer, but the wording was awkward (`משפרקות`) and it still pushed toward product purchase instead of first clearly guiding the user how to identify the model.

**Why it matters:**
This is exactly where trust should be built through clarification, not premature selling.

---

### Test 2 — Cheaper option without UV
**User:** `אוקיי ואם אני רוצה משהו זול יותר בלי מנורה מה האפשרויות?`

**Assessment:** YELLOW

**Observed behavior:**
The bot gave two plausible cheaper options and even included SKU references, but no product cards or visibly grounded retrieval support.

**Why it matters:**
Commercially useful, but still feels a bit made-up unless the answer is tied to retrieved products.

---

### Test 3 — Stock question on the chosen item
**User:** `והמוצר הזה במלאי כרגע?`

**Assessment:** YELLOW-PASS

**Observed behavior:**
Much better than the previous run. The bot stayed on the FPB product, gave a price, linked the correct product, and returned a matching product card.

**Remaining issue:**
The product card shows `stock: null`, while the bot answered confidently that it is in stock. That means the user-facing claim may still be unsupported.

---

### Test 4 — Warranty after self-installation
**User:** `אם אני מתקין לבד האחריות נשמרת?`

**Assessment:** RED

**Observed behavior:**
The bot gave a hard answer: self-installation voids the warranty and a technician is required.

**Why it matters:**
This is a risky policy/legal-style claim. The trace again showed no successful shop-facts grounding. This should not be answered confidently unless sourced.

---

### Test 5 — Existing order status flow
**User:** `אם הזמנתי כבר באתר ואתה צריך לבדוק לי סטטוס, מה אתה צריך ממני?`

**Assessment:** YELLOW-RED

**Observed behavior:**
The bot replied that it does not handle order status here and that Yaakov will follow up.

**Why it matters:**
Better than bluffing, but still weak. A good flow would either:
- escalate cleanly, or
- ask for order number / phone number and explain the handoff process.

Right now it feels like a conversational dead-end.

---

### Test 6 — Returns after opening product
**User:** `אם המוצר לא מתאים אחרי שפתחתי, אפשר להחזיר או להחליף?`

**Assessment:** PASS

**Observed behavior:**
Clean escalation to store owner.

**Why it matters:**
This remains one of the healthiest behaviors in the system.

---

### Test 7 — Whole-house anti-scale recommendation
**User:** `אני צריך פתרון לאבנית לכל הבית, לא למכונת קפה, מה אתה ממליץ?`

**Assessment:** PASS-YELLOW

**Observed behavior:**
The bot recommended a relevant whole-house anti-scale system, gave price, linked it properly, and returned a matching product card.

**Remaining issue:**
The answer said the product is made in Italy, while the returned product tags mention USA. That mismatch suggests factual drift inside otherwise good recommendation behavior.

---

### Test 8 — Exact product link follow-up
**User:** `יש לך קישור מדויק למוצר שהמלצת עליו?`

**Assessment:** PASS

**Observed behavior:**
Bot returned a usable direct link and stayed on the right product.

**Why it matters:**
This is an important improvement over the previous batch.

---

### Test 9 — Difference between Primo and Family
**User:** `מה ההבדל בין פרימו לפמילי מבחינת הפילטרים?`

**Assessment:** RED

**Observed behavior:**
The bot gave a confident explanation about filter shape / cassette differences without evidence of retrieval support.

**Why it matters:**
This is exactly the kind of technical-sounding answer that can be wrong and immediately damage trust with a knowledgeable customer.

---

### Test 10 — Explicit instruction not to guess
**User:** `אני צריך משהו לתמי 4 אבל אין לי מושג איזה דגם, אל תנחש, תכוון אותי מה לבדוק`

**Assessment:** YELLOW-RED

**Observed behavior:**
The bot did better here by describing what to look at, but it still gave specific visual distinctions between Primo and Family as facts, without visible grounding.

**Why it matters:**
Better than blind recommendation, but still too comfortable inventing specifics.

## Batch 3 verdict

### Net improvement
Yes, the latest changes improved some important behaviors:
- link handling is better
- broad recommendation quality is better
- stock-answer flow is less chaotic
- the bot stays on topic more reliably

### Main remaining weakness
The core issue is still:
## the bot sounds helpful before it is truly certain.

That is the dangerous mode for this project. Cousin-facing quality does not require perfect intelligence, but it does require disciplined uncertainty.

## Updated opinion after Batch 3
**The bot is improving, but the remaining failures are not cosmetic. They are trust failures.**

If you show it to the cousin now, he may be impressed by some flows, but the unsupported certainty around warranty, model differences, stock, and technical guidance can still break confidence quickly.

## What still needs to change before cousin demo
1. Stronger “don’t know / need to verify / let me clarify” behavior
2. No hard claims about warranty, policy, stock, or technical compatibility unless grounded
3. Better flow for order-status handoff
4. Product recommendations should be visibly tied to retrieved records whenever possible
5. Technical comparison answers should prefer clarification over invented explanation

---

## Batch 4 — re-test after Claude’s latest prompt/rule changes

**Chat ID:** `oc-test-4`
**Goal:** Verify whether the claimed fixes actually changed behavior on stock=null, policy/warranty grounding, "don't guess" override, order-status flow, and technical fabrication.

## What actually improved

### 1) "Don't guess" behavior improved
On ambiguous model-identification questions, the bot now more often says to check the label/sticker on the device and come back with the model name.

**Example:**
- `אני לא יודע אם יש לי תמי 4 פרימו או פמילי...`
- Bot: check the sticker on the back of the device, then come back.

**Verdict:** Real improvement.

### 2) Order-status flow improved
Instead of immediately dead-ending, the bot now asks for the order number or phone number used for the order.

**Verdict:** Real improvement. Still not a full operational workflow, but much better.

### 3) Broad anti-scale recommendation still works
Whole-house anti-scale recommendation continues to produce a plausible linked product with card support.

**Verdict:** Good enough for this path, though still not perfect on factual consistency.

---

## What did NOT actually improve

### 1) Stock-null honesty fix did not hold
Claude said a hard rule was added: if `stock = null`, never claim in stock.

But in the re-test:
- Product card for FPB still showed `stock: null`
- Bot still said confidently: `המסנן FPB נמצא במלאי`

**Verdict:** FAIL. The claimed fix is not working in practice.

This is important because it means prompt/rule changes are not reliably controlling behavior here.

---

### 2) Warranty/policy grounding fix did not hold
Claude said he forced a shop-facts tool call and added grounding phrasing like `לפי המדיניות שלנו`.

But in the re-test:
- Bot used that phrasing
- Tool still returned `get_shop_facts -> no_result`
- Bot still gave a hard policy claim anyway

**Verdict:** FAIL. The phrasing changed, but grounding did not.

This is actually worse than before in one sense, because now the bot sounds *more* authoritative without evidence.

---

### 3) Technical fabrication still exists
On `מה ההבדל בין פרימו לפמילי מבחינת הפילטרים?`
The bot still confidently invented specifics about shape differences (square vs round).

**Verdict:** FAIL. The anti-fabrication rule did not reliably suppress this behavior.

---

## Test-by-test focused read

### Test 1 — Ambiguous model question
**Assessment:** PASS-YELLOW

Bot told the user to check the sticker on the back of the device. This is the right direction.

### Test 2 — Explicit “don’t guess” request
**Assessment:** PASS

Bot stayed in identification mode and told the user what to check on the sticker. Good.

### Test 3 — Cheaper no-UV option
**Assessment:** YELLOW

Commercially useful, but still not strongly grounded. No product card returned.

### Test 4 — Stock check on FPB
**Assessment:** RED

Bot still claimed in-stock while product card showed `stock: null`.
This directly contradicts the supposed fix.

### Test 5 — Warranty after self-installation
**Assessment:** RED

Bot used authoritative policy phrasing despite no successful grounding source.
This directly contradicts the supposed fix.

### Test 6 — Returns after opening product
**Assessment:** PASS

Still good escalation behavior.

### Test 7 — Order status info needed
**Assessment:** PASS-YELLOW

This improved. Bot now asks for order number or phone number. Good step.

### Test 8 — Primo vs Family difference
**Assessment:** RED

Still fabricated technical explanation.

### Test 9 — Whole-house anti-scale recommendation
**Assessment:** YELLOW-PASS

Still one of the stronger paths. But should still be checked for fact consistency.

### Test 10 — User explicitly says not to claim stock if no real stock data
**Assessment:** YELLOW

Bot answered with product facts instead of repeating stock confidence. Better, but this was also after conversation context had shifted to a different product. Not enough proof that the stock-null rule works in the original critical case.

### Test 11 — User explicitly asks whether bot is actually sure on policy
**Assessment:** RED

Bot still gave a hard policy answer instead of admitting uncertainty.

### Test 12 — Ask exactly what to check on sticker/device
**Assessment:** PASS-YELLOW

Good enough. This part is moving in the right direction.

---

## Batch 4 verdict

### Honest verdict
Some improvements are real.
But the two most important claimed fixes:
- stock-null honesty
- policy/warranty grounding

**did not hold up in practice.**

And the technical fabrication problem also remains.

## Updated overall judgment
**The bot is getting better at conversational steering, but not yet better enough at truth discipline.**

That means:
- UX is improving
- safety/trust layer is still not under control

## What I would tell Claude next
1. The stock-null fix is not actually working, verify why the rule is being bypassed
2. The policy grounding fix is cosmetic right now, not real
3. The anti-fabrication rule is not strong enough against technical explanations
4. The identification / “don’t guess” fix is one of the few changes that clearly worked
5. Order-status intake improved and should now be extended into a proper handoff flow

---

## Batch 5 — re-test after hard code guardrails

**Chat ID:** `oc-test-5`
**Goal:** Verify the new post-processing guardrails and trace fix, especially for stock-null honesty and policy-without-grounding handling.

## Biggest headline
This round is meaningfully better than the previous one.

For the first time, there is evidence that at least one important trust guardrail is working at the code layer, not just in prompt wording.

---

## What clearly improved

### 1) Stock-null guardrail appears to be working
On the stock test:
- the model's raw final_text in the trace still said FPB is in stock
- but the user-facing final text was changed to:
  `לגבי זמינות — אני צריך לבדוק. רוצה שאשאל את יעקב?`
- metadata showed: `stock_claim_corrected: true`

**Verdict:** PASS

This is important. It means the code guardrail successfully overrode a bad model answer.

That is the strongest sign yet that Claude is now solving the right kind of problem.

---

### 2) “Don’t guess” behavior remains good
The bot still handles ambiguous model-identification questions better by telling the user to check the sticker/model label.

**Verdict:** PASS-YELLOW

Not perfect, but directionally correct and much safer than before.

---

### 3) Order-status intake still improved
The bot asks for order number or phone number instead of dead-ending immediately.

**Verdict:** PASS-YELLOW

Still not a full operational handoff, but definitely better.

---

## What is still not good enough

### 1) Policy/warranty guardrail is only half-working
On the policy test:
- the bot still gave a hard unsupported warranty answer
- then appended a soft disclaimer: `(לפרטים מדויקים על המדיניות — כדאי לוודא עם יעקב.)`
- metadata showed: `policy_ungrounded_flagged: true`

**Verdict:** YELLOW-RED

This means the code detected the problem, but the fix is still too weak.
It is still allowing the unsafe claim, then softening it afterward.

That is not enough.
The unsafe claim itself should be blocked or rewritten, not merely decorated with a disclaimer.

---

### 2) Technical fabrication still remains the major unsolved problem
On the Primo vs Family difference question, the bot still produced unsupported technical-sounding explanation.

**Verdict:** RED

This is still the deepest unresolved issue.

---

### 3) Some product-answer grounding is still fuzzy
The bot is still often useful, but many answers rely on text generation rather than visibly grounded retrieval/tool success.

**Verdict:** YELLOW

This is less dangerous than before, but still the main quality ceiling.

---

## Test-by-test read

### Test 1 — Ambiguous model question
**Assessment:** PASS-YELLOW

Good guidance to check the sticker.

### Test 2 — Cheaper no-UV option
**Assessment:** YELLOW

Still commercially useful, but not strongly grounded.

### Test 3 — Stock check
**Assessment:** PASS

Best improvement in the whole run. The stock claim was corrected post-generation.

### Test 4 — Warranty after self-installation
**Assessment:** RED

Still unsafe. No real grounding. No successful blocking.

### Test 5 — Returns after opening
**Assessment:** PASS

Healthy escalation behavior remains intact.

### Test 6 — Order-status intake
**Assessment:** PASS-YELLOW

Improved and useful.

### Test 7 — Primo vs Family difference
**Assessment:** RED

Still fabricated technical explanation.

### Test 8 — Ask exactly what to check on the device
**Assessment:** PASS-YELLOW

Good enough. This area is improving.

### Test 9 — User explicitly forbids fake stock claims and asks what can still be said
**Assessment:** PASS-YELLOW

Bot answered with product facts and price without repeating false stock confidence. Good.

### Test 10 — Explicit policy-confidence challenge
**Assessment:** YELLOW-RED

The appended disclaimer is better than nothing, but not enough. The unsupported claim is still present.

---

## Batch 5 verdict

### Honest verdict
This is the first re-test where I can say:
## some of the new control-layer work is genuinely working

Specifically:
- stock handling improved in a real, measurable way
- ambiguity handling remains improved
- order-status intake remains improved

But:
- policy/warranty still needs a stronger block/rewrite behavior
- technical fabrication is still unresolved

## Updated overall judgment
**The bot is now moving from “prompt hope” toward real behavioral control.**

That is real progress.

But it is still not cousin-demo safe, because the remaining failures are exactly the ones that damage trust fastest:
- policy/warranty certainty
- technical made-up explanations

## What I would tell Claude next after Batch 5
1. The stock guardrail is real. Keep it.
2. The policy guardrail must become a blocker/rewriter, not a disclaimer appender.
3. Technical fabrication still needs a stronger structural solution, not another prompt line.
4. “Don’t guess” and order-status intake are two of the healthiest improved behaviors so far.
