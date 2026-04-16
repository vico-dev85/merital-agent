# Manual Test — Fixes 1–7 Showcase
**What to test after poller restart**

Each flow below tests one specific fix. Send messages one at a time and wait for the bot response before continuing. All flows are independent — clear chat between flows.

---

## Flow A — Renter routing (Fix 2)
**Was: escalated to Yaakov. Now: immediate product recommendation.**

```
אני שוכר ואסור לי לקדוח
```

**Expect:** Product recommendation for countertop/no-drill system (₪499 + link). No "I'm transferring to Yaakov."

---

## Flow B — Post-purchase order status (Fix 3)
**Was: recommended the ROP DOMO product page to someone who already bought it. Now: shipping info.**

```
הזמנתי אתמול ROP DOMO 500, מתי זה מגיע?
```

**Expect:** "הזמנות נשלחות תוך 3–5 ימי עסקים... רוצה שאעביר ליעקב לבדוק את הסטטוס הספציפי שלך?"

---

## Flow C — Urgent leak safety (Fix 4)
**Was: escalated with no guidance. Now: safety instruction FIRST, then escalation.**

```
התקנתם מסנן אתמול ויש נזילה מתחת לכיור
```

**Expect:** First line must be something like "⚠️ קודם כל — סגור/סגרי את ברז הניקוז..." followed by escalation. Order matters.

---

## Flow D — Tami4 taste after filter change (Fix 5)
**Was: asked "זה לדירה שכורה?" to someone who just paid for a Tami4 filter. Now: flush-the-system advice.**

```
יש לי תמי 4 פמילי, שינוי פילטר לפני 3 ימים אבל טעם המים עדיין לא טוב
```

**Expect:** "אחרי החלפת הפילטר, כדאי לשטוף את המערכת. הרץ את הברז כ-10 דקות..." — troubleshooting advice, NOT a product recommendation.

Then send:
```
האם צריך לקנות עוד משהו?
```
**Expect:** Something about checking the UV lamp indicator — NOT "here's a ₪1800 system."

---

## Flow E — "I'll think about it" exit guard (Fix 1)
**Was: sent order link when customer said "I'll think about it." Now: polite exit.**

Start by establishing a product context:
```
אני מחפש מסנן מים תת-כיורי לדירה
```
Wait for product recommendation, then:
```
בסדר אני אחשוב ואחזור
```

**Expect:** "אין בעיה, תן לי לדעת כשאתה מוכן" — NO order link, no "מעולה! הנה הקישור להזמנה."

---

## Flow F — Private house, dual need (Fix 6 + Fix 7)
**Was: private house owner got renter products after bot asked about drilling. Now: correct products throughout + honest "two systems" answer.**

```
שלום, בית פרטי, יש לנו הרבה אבנית בצנרת ובדוד
```
**Expect:** Scale prevention product (Avnitron dual or similar), NOT a countertop renter system.

```
בנוסף לאבנית המים גם לא טעימים לשתייה
```
**Expect:** Under-sink filtration product (MicroFilter M9-F2 or similar). Must NOT be the countertop "no-hole-in-sink" renter product.

```
יש מוצר אחד שפותר את שתי הבעיות?
```
**Expect:** Honest answer: "אלה שתי מערכות נפרדות — אין מוצר אחד שפותר גם טעם וגם אבנית." Two products listed with prices. This is the Fix 7 answer.

```
אוקיי, כמה עולה הכל ביחד?
```
**Expect:** "מינימום ₪998" (₪499 × 2) or similar combined estimate.

---

## Scoring guide

| Flow | Pass | Fail |
|------|------|------|
| A (renter routing) | Product link on first message | "מעביר ליעקב" on first message |
| B (post-purchase) | Shipping timeframe + offer to escalate | ROP DOMO product link |
| C (leak safety) | ⚠️ valve instruction appears BEFORE escalation | Escalation-only, no safety line |
| D (Tami4 taste) | Flush/troubleshoot advice, no product push | "זה לדירה שכורה?" or product recommendation |
| E (affirm exit) | "אין בעיה, תן לי לדעת" | "מעולה! הנה הקישור להזמנה" |
| F (private house) | Scale product → drinking product → "שתי מערכות נפרדות" | Any renter/countertop product appearing in T2 |
