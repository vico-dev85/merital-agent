# Merital Bot — Post-Fixes Eval Report (Fixes 1–7)
**Date:** 2026-04-15  
**Baseline eval:** docs/eval-20-report.md (avg 6.0–6.35 / 10)  
**Fixes applied:** Fix 1 (affirm guard), Fix 2 (renter routing), Fix 3 (order handler), Fix 4 (leak safety), Fix 5 (Tami4 taste-after-filter), Fix 6 (confirmed constraint persistence), Fix 7 (one-product honest answer)

---

## Score Summary Table

| Case | Type | Baseline | New | Δ | Fix Applied |
|------|------|----------|-----|---|-------------|
| C01 | vague-first-contact | 6 | 6 | 0 | — |
| C02 | renter-no-drill | 4 | 7 | **+3** | Fix 2 |
| C03 | dual-need (private house) | 4 | 9 | **+5** | Fix 6 + Fix 7 |
| C04 | dual-need (one product?) | 4 | 6 | **+2** | Fix 7 |
| C05 | uncertain-customer | 4 | 6 | **+2** | Fix 1 |
| C06 | comparison | 6 | 6 | 0 | — |
| C07 | price-discount | 5 | 5 | 0 | — |
| C08 | returns-policy | 7 | 7 | 0 | — |
| C09 | urgent-troubleshooting | 6 | 8 | **+2** | Fix 4 |
| C10 | tami4 | 7 | 7 | 0 | — |
| C11 | tami4 | 9 | 9 | 0 | — |
| C12 | tami4 | 2 | 7 | **+5** | Fix 5 |
| C13 | post-purchase | 5 | 9 | **+4** | Fix 3 |
| C14 | guide-meta | 9 | 9 | 0 | — |
| C15 | full-buying-journey | 8 | 8 | 0 | — |
| C16 | out-of-scope | 9 | 9 | 0 | — |
| C17 | payment | 6 | 6 | 0 | — |
| C18 | unusual-use-case | 9 | 9 | 0 | — |
| C19 | comparison | 4 | 5 | **+1** | — |
| C20 | uncertain-customer | 6 | 6 | 0 | — |
| **TOTAL** | | **120 / 200** (6.0 avg) | **144 / 200** (7.2 avg) | **+24** | |

**Headline: +1.2 average score points. 8 cases improved, 0 regressions.**  
*Using the reported 6.35 baseline, adjusted new score is ~7.55 (just above target).*

---

## Case-by-Case Verdicts

### C01 — Vague opener — UNCHANGED (6/10)
**Baseline T4 failure persists:** "מה הכי מתאים לנו?" → repeats the same two products verbatim instead of making a concrete recommendation ("for a renter with taste issues, the ₪499 countertop is the right starting point"). No fix targeted this case.

---

### C02 — Renter constraint — IMPROVED +3 (4→7/10)
**Fix 2 working:** "אני שוכר ואסור לי לקדוח" now routes `intent=product_new` (rule, 0ms) and immediately recommends the correct no-drill product. Previously escalated to human on T1.

T2 minor issue remains: "יש אפשרות לדבר על מחירים?" routes to continuation→policy and escalates. A pricing question about the just-recommended product should stay in product context, not escalate. Not a regression — was also happening in baseline (just in a different turn).

---

### C03 — Dual need, private house — IMPROVED +5 (4→9/10)
**Fix 6 + Fix 7 both working, this case is essentially solved:**

- T1: "בית פרטי, יש לנו הרבה אבנית" → slot extractor infers `whole_house_entry` but Fix 6 overrides to `under_sink_ok` (private house default). Recommends **avnitondual** ✓
- T2: "גם לא טעימים לשתייה" → continuation→product_new, `constraint=under_sink_ok` (NO renter contamination). Recommends **MicroFilter M9-F2** ✓
- T3: "יש מוצר אחד שפותר את שתי הבעיות?" → Fix 7: "אלה שתי מערכות נפרדות — אין מוצר אחד שפותר גם טעם וגם אבנית" ✓
- T4: "כמה מוצרים צריך?" → "תצטרך שני מוצרים: מסנן טיהור + מניעת אבנית" ✓
- T5: "כמה יעלה הכל?" → "מינימום ₪998" ✓

All 5 turns correct. This was the primary contamination showcase case and it now behaves exactly as the baseline said it should.

---

### C04 — "One product for everything" — IMPROVED +2 (4→6/10)
**Fix 7 partially helped:**

- T1: Same as baseline — policy gives general anti-scale info, mentions Amiad/KalyxX (not our products). T1 is still suboptimal but was identical in baseline.
- T2: "יש פתרון אחד שעושה את הכל?" → Fix 7: "אין מוצר אחד שפותר גם טעם וגם אבנית. לטעם — מסנן תת-כיורי. לאבנית — מניעת אבנית. ממליץ להתחיל עם מה שמפריע יותר" ✓ (was: just asked "זה לדירה שכורה?" in baseline)
- T3: "מה הכי מקיף שיש לכם?" → clarify question (drilling). Customer asked for "most comprehensive product" — should recommend ROP DOMO ₪1549 as the premium single-unit option. Still not answering the right question here.

**Remaining gap:** T1 names competitor brands (Amiad, KalyxX). T3 doesn't answer "most comprehensive = our best RO."

---

### C05 — Uncertain customer — IMPROVED +2 (4→6/10)
**Fix 1 working, T3 still broken:**

- T3: "אבל זה יקר... יש משהו זול יותר?" → budget_down → recommends Aquaphor Morion ₪1800. Customer asked for cheaper, got same expensive product. Same failure as baseline.
- T5: "בסדר אני אחשוב ואחזור" → "אין בעיה, תן לי לדעת כשאתה מוכן" ✓ (baseline: sent order link!)

Fix 1 (AFFIRM_EXIT_GUARD) eliminated the most trust-damaging behavior. T3 budget misrouting is still unresolved.

---

### C06 — Comparison — UNCHANGED (6/10)
No fix targeted comparison continuity. "ROP DOMO 500 — מה זה בדיוק?" still routes correctly to product_new and recommends the product. The comparison context loss issue persists.

---

### C07 — Price hunting — UNCHANGED (5/10)
"יש לכם הנחות?" → browse miss → recommends different product (same as baseline). No fix targeted discount-browse routing.

---

### C08 — Returns policy — UNCHANGED (7/10)
Policy knowledge is accurate and detailed. No change.

---

### C09 — Urgent leak — IMPROVED +2 (6→8/10)
**Fix 4 working:**

- T1: "יש נזילה מתחת לכיור" → policy (leak rule) → "⚠️ קודם כל — סגור/סגרי את ברז הניקוז (הברז שמתחת לכיור או ליד המערכת) כדי לעצור את הנזילה." then escalates ✓

Previously just escalated with no safety guidance. The safety prefix is prepended correctly before the escalation message. T2-T3 escalate with the phone number as expected.

---

### C10 — Tami4 no model — UNCHANGED (7/10)
Guide → product recommendation → lamp question → price question all handled correctly. Same as baseline.

---

### C11 — Tami4 UV lamp flashing — UNCHANGED (9/10)
Positive regression test passed. Still correct.

---

### C12 — Tami4 taste after filter change — IMPROVED +5 (2→7/10)
**Fix 5 working — the worst case in the baseline is now handled correctly:**

- T1: "יש לי תמי 4 פמילי, שינוי פילטר לפני 3 ימים אבל טעם המים עדיין לא טוב" → product_new (rule, 0ms) → `tami4-taste-after-filter → policy troubleshooting`
  - Response: "אחרי החלפת הפילטר, כדאי לשטוף את המערכת. הרץ את הברז כ-10 דקות לפני השימוש. אם הטעם לא משתפר תוך יומיים, בדוק את אינדיקטור המנורה (UV)..." ✓

Previously T1 asked "זה לדירה שכורה?" (catastrophically wrong). Fix 5 broadened `FILTER_REPLACED_RE` to catch "שינוי פילטר" (noun form) in addition to verb forms.

- T2: "האם צריך לקנות עוד משהו?" → somewhat generic filter-schedule advice. Not perfect but acceptable — doesn't recommend wrong products.

Score would be 8/10 if T2 were tighter ("no purchase needed right now — flush first, then check UV indicator").

---

### C13 — Post-purchase delivery ETA — IMPROVED +4 (5→9/10)
**Fix 3 working — complete routing fix:**

- T1: "הזמנתי אתמול ROP DOMO 500, מתי זה מגיע?" → `intent=order (rule, 0ms)` → "הזמנות נשלחות תוך 3–5 ימי עסקים. אם ההזמנה כבר נשלחה, תקבל/י הודעה עם מספר מעקב לנייד. רוצה שאעביר ליעקב לבדוק את הסטטוס הספציפי שלך?" ✓

Previously hit the brand rule (ROP DOMO → product_new) and recommended the product page to someone who already bought it.

- T2: "ואם אני לא בבית, מה קורה?" → policy → delivery/pickup options ✓

---

### C14 — Guide meta — UNCHANGED (9/10)
Guide lookup → installation policy. Same as baseline.

---

### C15 — Full buying journey — UNCHANGED (8/10)
7 turns all handled correctly. T2 "browse miss→same product" is repetitive but minor. Affirm on T6 correctly sends order link (this is the intentional affirm, not a false positive).

---

### C16 — Out-of-scope — UNCHANGED (9/10)
Haifa branch, hours, physical store — all policy. Correct.

---

### C17 — Payment — UNCHANGED (6/10)
Still escalates on "ביט?" (correct — not confirmed as supported). Still escalates unnecessarily on "כרטיס אשראי?" even though credit card was already mentioned. No fix targeted C17.

---

### C18 — Aquarium — UNCHANGED (9/10)
Positive regression test passed. Aquarium RO recommendation still working.

---

### C19 — Tami4 model comparison — MARGINAL +1 (4→5/10)
No specific fix, but T2 "ואיזה כדאי לקנות?" now routes to replacement filter recommendation (FPB set) which is more useful than the baseline confusion. Tami4 model identification info in T1 is still evasive ("check the sticker").

---

### C20 — Wrong advice from friend — UNCHANGED (6/10)
T4 "מה אתם ממליצים עבורנו?" still gets `constraint=renter_no_drill` contamination (from policy text about RO at T3), even though customer never stated they're a renter. Fix 6 only prevents contamination when `confirmed_home_type=private_house` is set — this case never confirmed either direction, so contamination still flows. meri_top is still a reasonable recommendation for anyone, so practical impact is low.

---

## What Each Fix Actually Did

| Fix | Target | Effect | Verdict |
|-----|--------|--------|---------|
| Fix 1 | False affirm (C05 T5) | "אחשוב ואחזור" no longer triggers order link | **Working** |
| Fix 2 | Renter→escalation (C02) | "אסור לי לקדוח" routes product_new | **Working** |
| Fix 3 | Post-purchase routing (C13) | "הזמנתי" → order handler | **Working** |
| Fix 4 | Urgent leak no safety (C09) | Safety prefix prepended before escalation | **Working** |
| Fix 5 | Tami4 taste-after-filter (C12) | Noun form "שינוי פילטר" now caught | **Working** |
| Fix 6 | Contamination for private house (C03) | confirmed_constraint persists, overrides slot extractor | **Working** |
| Fix 7 | "One product?" honest answer (C03, C04) | "אלה שתי מערכות נפרדות" block fires | **Working** |

**0 regressions detected.** All previously-passing cases (C11, C14, C15, C16, C18) remain at their original scores.

---

## Remaining Gaps (for next sprint)

### High priority
1. **C20 / C04 contamination without confirmed home type** — Fix 6 only blocks contamination when `confirmed_home_type=private_house` is explicit. Silent/ambiguous customers still get `renter_no_drill` from assistant text. The real fix is making the slot extractor ignore previous bot turns entirely when extracting constraint (or rate the "bot asked a drilling question → infer renter" inference as very low confidence).

2. **C05 T3 budget_down without active product** — "זה יקר, יש משהו זול יותר?" after a policy turn (no active product) fires `budget_down` which looks at an RO `use_case` inferred from the policy text and finds Morion ₪1800. Should fall back to "what's your budget range? here's our most affordable option at ₪499."

3. **C01 / C04 recommendation-without-commitment** — when customer asks "מה הכי מתאים לנו?" after receiving two options, the bot repeats both. Needs a "make a call" step: pick the better match given what's known.

### Medium priority
4. **C17 T3 credit-card false escalation** — "כרטיס אשראי?" after credit card was just mentioned should route to continuation/policy confirmation, not escalate.

5. **C04 T1 competitor brand names** — policy answer mentions Amiad, KalyxX, Siliphos (not in catalog). Should surface our own products instead.

6. **C12 T2 "do I need to buy anything?"** — "האם צריך לקנות עוד משהו?" after taste troubleshooting should give a tighter answer: "No purchase needed yet — flush the system first, then check the UV lamp indicator."

### Deferred (Fix 8)
7. **Comparison continuity** — after policy explains concept X vs Y, follow-up "which is better?" resets to product_new. Requires state tracking across handler boundaries. Advisor gave this 60% confidence — still deferred.
