# Guide Resolver — Manual Test Plan

## Commands

```bash
# From: C:\Users\User\chatflow\merital-bot\webapp

# Clear a chat (resets history + active_context)
npx tsx scripts/clear-chat.ts 972547865266

# Restart the poller (Ctrl+C to stop, then:)
npx tsx scripts/whatsapp-poller.ts
```

---

## Do I need to clear between tests?

| Test type | Clear needed? | Why |
|---|---|---|
| Warm path (active SKU) | **Yes** — then prime first | Need to set active_context via a product recommendation turn before asking for guide |
| Cold path (no context) | **Yes** | Previous conversations carry active_product_sku forward |
| Same product, different guide type | **No** | active_sku stays, just ask for different guide type |
| Tami4 filter → then lamp | **No** | Same session, just change the guide question |

**Rule of thumb:** if the test needs a specific `activeSku`, clear and prime. If it's testing cold-path (message-only) lookup, clear and go straight in.

---

## How to prime a warm test

Clear the chat, then send a product question first to get the bot to recommend something and store the SKU. Then ask for the guide.

Example for meri3:
1. `npx tsx scripts/clear-chat.ts 972547865266`
2. Send via WhatsApp: `יש לי מריטל 3 שלבים, מה המחיר?` (or any message that makes the bot recommend meri3)
3. Confirm bot replied with meri3 and link
4. Now send: `שלח מדריך החלפת פילטרים`
5. Expected: warm path fires, resolver returns dataset URL, log shows `[guide] resolver warm: SKU=meri3 type=replace`

---

## Test cases

### T1 — Warm: meri3 replace filter
```
Prime: "יש לי מריטל 3 שלבים"
Ask:   "שלח מדריך החלפת פילטרים"

Expected response contains:
  מדריך החלפה למריטל 3 שלבים:
  https://www.merital.co.il/page/מדריך-החלפת-פילטרים-למערכת-מים-תת-כיורית

Log: [guide] resolver warm: SKU=meri3 type=replace
```

### T2 — Warm: meri3 install
```
(same session as T1, no clear needed)
Ask: "ואיך מתקינים אותה?"

Expected response contains:
  מדריך התקנה למריטל 3 שלבים:
  https://www.merital.co.il/page/הוראות_התקנת_מערכת_פילטרים_דו_שלבית
```

### T3 — Warm: meri3 troubleshoot
```
Ask: "יש בעיה עם הזרם"

Expected response contains:
  מדריך תקלות למריטל 3 שלבים:
  https://www.merital.co.il/page/תקלות-טיהור-מים
```

### T4 — Warm: Tami4 filter replacement
```
Prime: "אני צריך פילטר לתמי 4 פרימו"
Ask:   "איך מחליפים?"

Expected: filter guide URL, NOT lamp URL
  https://www.merital.co.il/page/החלפת_פילטר_פנימי_תואם_בתמי4
  or bypass URL depending on which SKU was stored
```

### T5 — Warm: Tami4 lamp override
```
(same Tami4 session)
Ask: "ואיך מחליפים מנורה UV?"

Expected: lamp URL specifically
  https://www.merital.co.il/page/החלפת_נורה_בתמי4
  NOT the filter URL

Log: [guide] resolver warm: tami4 lamp override
```

### T6 — Cold: Tami4 filter (message-only, no active SKU)
```
Clear chat.
Send: "איך מחליפים פילטר לתמי 4?"

Expected: cold path fires, guide-map match
  החלפת פילטר פנימי תואם בתמי 4:
  https://www.merital.co.il/page/החלפת_פילטר_פנימי_תואם_בתמי4

Log: [guide] resolver warm: low confidence (...), falling through to cold path
     then: [guide] matched id=tami4_replace_filter
```

### T7 — Warm: SKU not in dataset (ROP DOMO)
```
Prime: "כמה עולה ROP DOMO 500?"
Ask:   "שלח מדריך התקנה"

Expected: resolver falls through (LW066GTE9R not in dataset),
  cold path picks ro_install_generic:
  הוראות התקנה למערכת אוסמוזה הפוכה:
  https://www.merital.co.il/page/הוראות_התקנה_למערכת_אוסמוזה_הפוכה

Log: [guide] resolver warm: low confidence (SKU=LW066GTE9R not found...)
     [guide] matched id=ro_install_generic
```

### T8 — Unknown intent (no guide type in message)
```
Clear chat.
Send: "שלח לי מדריך"

Expected: cold path, guide-map can't detect topic either
  לא מצאתי מדריך ספציפי לזה. תוכל לבדוק בדפי המידע באתר...
```

### T9 — Case A: SKU found but guide type missing
```
This requires a product whose SKU IS in the dataset but lacks the specific guide type.
Example: Morion RO-101S (SKU: 22VN9ARUUX) has install+replace but no troubleshoot.

Prime: (get bot to recommend Morion)
Ask:   "יש תקלה במכשיר"

Expected:
  אין לי מדריך תקלות ספציפי לדגם הזה. אוכל להעביר ליעקב אם תרצה.

(Should NOT fall through to cold path — Case A stops here)
```

---

## What to look for in logs

Poller logs should show which path fired:

| Log line | Meaning |
|---|---|
| `[guide] resolver warm: SKU=X type=Y url=Z` | Warm path success |
| `[guide] resolver warm: tami4 lamp override` | Lamp branch triggered |
| `[guide] resolver warm: Case A — SKU found, no Y guide` | Honest no-guide response |
| `[guide] resolver warm: low confidence (...), falling through` | Cold path will run |
| `[guide] matched id=X` | Cold path matched guide-map entry |
| `[guide] no confident match — honest fallback` | Both paths returned nothing |
