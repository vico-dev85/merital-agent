# Merital Bot — Full Technical System Map

**Audience**: Outside technical advisor who has never seen this codebase.  
**Scope**: Exhaustive. Every function, every regex, every system prompt, every state field, every branch.  
**Date generated**: 2026-04-15

---

## Table of Contents

1. [Entry Point — HTTP Pipeline](#1-entry-point--http-pipeline)
2. [Top-Level Router](#2-top-level-router)
3. [Pre-LLM Short-Circuits](#3-pre-llm-short-circuits)
4. [Intent Classifier](#4-intent-classifier)
5. [Handler Catalogue](#5-handler-catalogue)
6. [Slot Extractor](#6-slot-extractor)
7. [Decision Map](#7-decision-map)
8. [RAG Fallback Pipeline](#8-rag-fallback-pipeline)
9. [Conversation State Schema](#9-conversation-state-schema)
10. [System Prompts — Full Text](#10-system-prompts--full-text)
11. [Tools / Function Calling](#11-tools--function-calling)
12. [Supabase Schema](#12-supabase-schema)
13. [Response Assembly and Constraints](#13-response-assembly-and-constraints)
14. [Known Limitations and Workarounds](#14-known-limitations-and-workarounds)

---

## 1. Entry Point — HTTP Pipeline

**File**: `webapp/app/api/chat/route.ts`

### HTTP method

POST `/api/chat`

### Request body schema

```
{
  chat_id: string   // required — identifies the conversation
  message:  string  // required — max 2000 chars
  channel:  string  // optional — "whatsapp" | anything else = "demo"
}
```

### Validation (deterministic, no LLM)

- `chat_id` must be a non-empty string after trim.
- `message` must be a non-empty string after trim.
- `message.length > 2000` → 400 error.
- Invalid JSON body → 400 error.

### Execution sequence

1. `initLangfuse()` — idempotent OTel SDK init (Langfuse tracing). Called on every cold start.
2. `loadConversation(chat_id, channel)` — reads from Supabase or returns an empty context.
3. `route(message, context)` — the full routing and handler chain (see section 2).
4. `saveConversationTurn(context, message, result)` — persists history, active_context, escalations.
5. Return `Response.json({ result })` — where `result` is a `CapabilityResult` (see section 9).

### Error handling

Any unhandled exception returns `{ error: message }` with HTTP 500.

---

## 2. Top-Level Router

**File**: `webapp/lib/router.ts`  
**Function**: `route(message: string, context: ConversationContext): Promise<CapabilityResult>`

Four-step waterfall. First matching step returns; later steps are never reached.

### Step 1 — Kill switch

```typescript
if (context.bot_silent_until && new Date() < context.bot_silent_until) {
  return { action: 'silent', reason: 'bot_silent_until_active' };
}
```

- Checks `bot_silent_until` field in `ConversationContext`.
- If set and in the future, the bot returns a `silent` action (no reply sent).
- This is the human-takeover mechanism. When a human replies on WhatsApp, the WhatsApp poller sets this timestamp.

### Step 2 — Rule-based escalation

```typescript
const escalation = tryEscalationRules(message);
if (escalation) return escalation;
```

Zero LLM cost. See section 3.1 for all 5 patterns.

### Step 3 — Rule-based smalltalk

```typescript
const smalltalk = trySmalltalk(message);
if (smalltalk) return smalltalk;
```

Zero LLM cost. See section 3.2.

### Step 4 — Main brain

```typescript
return productQA(message, context);
```

All remaining messages flow into `productQA`. See section 4+.

---

## 3. Pre-LLM Short-Circuits

### 3.1 Escalation Rules

**File**: `webapp/lib/capabilities/escalation-rules.ts`  
**Function**: `tryEscalationRules(message: string): CapabilityResult | null`

Five regex rules checked in order. First match wins.

| # | Regex | Reason | Response text |
|---|-------|--------|---------------|
| 1 | `/(?:אפשר|יכול|אני\s*שולח?|לשלוח?)\s*(?:תמונה|תמונות|תצלום|צילום|פוטו|photo|image|pic\b)/i` | `out_of_scope` | "אני לא רואה תמונות — רק טקסט. תאר בכתב מה אתה צריך ואני אנסה לעזור, או אעביר ליעקב." |
| 2 | `/(איפה.*(הזמנה|משלוח|חבילה)|מתי.*יגיע|לא קיבלתי|לא הגיע|not arrived|tracking|where.*order|where.*my package)/i` | `order_status` | "אני מעביר את הפנייה לבעל החנות, הוא יוכל לבדוק את סטטוס ההזמנה שלך." |
| 3 | `/(החזר כספי|ביטול הזמנה|לבטל.*הזמנה|refund|return.*item|cancel.*order)/i` | `returns` | "נושא החזרות וביטולים מטופל ישירות ע\"י בעל החנות. אני מעביר אליו את הפנייה." |
| 4 | `/(בן אדם|איש צוות|נציג|מנהל|בעלים|אנושי|אדם אמיתי|מישהו אמיתי|לדבר עם מישהו|speak.*human|talk.*person|real person|agent|representative)/i` | `human_request` | "בוודאי. אני מעביר את הפנייה לבעל החנות, הוא יחזור אליך בהקדם." |
| 5 | `/(תלונה|מאוכזב|לא עובד|התקלקל|דולף|פגום|complaint|disappointed|broken|not working|defective)/i` | `complaint` | "מצטער לשמוע את זה. אני מעביר את הפנייה ליעקב שיטפל בעניין אישית. אם דחוף — 055-966-1561." |

Returns `null` if no rule matches.

**Note**: Rule 3 intentionally does NOT include bare "להחזיר" — that also appears in "מה המדיניות להחזיר?" which is a policy question, not an escalation trigger.

### 3.2 Smalltalk Handler

**File**: `webapp/lib/capabilities/smalltalk.ts`  
**Function**: `trySmalltalk(message: string): CapabilityResult | null`

Deterministic. Zero LLM cost.

**GREETING_RE**:
```
/^(שלום|היי|הי|אהלן|מה נשמע|מה קורה|בוקר טוב|ערב טוב|לילה טוב|hi|hello|hey)(?:\s|[!?,.]|$)/i
```
Response: `"היי! במה אפשר לעזור?"`

**THANKS_RE**:
```
/^(תודה|אחלה|מעולה|מושלם|סבבה|אין בעד מה|כל טוב|להתראות|ביי|thanks|thank you|bye)(?:\s|[!?,.]|$)/i
```
Response: `"בשמחה! אם יעלו עוד שאלות - אני כאן."`

**MAX_SMALLTALK_WORDS = 3**: Message must be ≤3 words. Messages with 4+ words pass through even if they start with a greeting word.

**Important implementation note**: Uses `(?:\s|[!?,.]|$)` as terminators instead of `\b` because `\b` fails on Hebrew characters in JavaScript (Hebrew letters are not `\w` chars, so `\b` does not find boundaries between them).

---

## 4. Intent Classifier

**File**: `webapp/lib/agents/core/intent-classifier.ts`  
**Function**: `classifyIntent(message: string, recentHistory: ConversationTurn[]): Promise<{ intent: Intent; fromLLM: boolean; latencyMs: number }>`

### Intent enum

```typescript
type Intent =
  | 'product_new'       // Shopping for a new system
  | 'product_followup'  // Asking about a previously discussed product
  | 'troubleshooting'   // Problem with existing system (symptom)
  | 'guide'             // How to install / replace / DIY
  | 'browse'            // "Show me your X" / category pages
  | 'policy'            // Warranty, shipping, returns, hours, prices of services
  | 'order'             // Order status, tracking, delivery, complaint
  | 'escalation'        // Explicit human request
  | 'greeting'          // Hello, thanks, smalltalk
  | 'fallback';         // Unclear
```

### Two-stage classification

**Stage 1**: `quickClassify(message, history)` — rule-based, synchronous, returns `Intent | null`.  
**Stage 2**: LLM call if quickClassify returns null.

### quickClassify rules (in execution order)

Rules are checked in this exact sequence. Each rule returns an intent and short-circuits the rest.

1. **Greeting** (single-word exact match):
   ```
   /^(?:שלום|היי|הי|אהלן|בוקר טוב|ערב טוב|תודה|thanks|hi|hello)[!?.\s]*$/i
   ```
   → `'greeting'`

2. **Product recall** (RECALL_SIGNAL + active history):
   ```
   RECALL_SIGNAL.test(m) && previousBotHadActiveResponse(history) && !rejection-pivot
   ```
   Guard: not a "something else / doesn't fit" message.
   → `'product_followup'`

3. **Renter / no-drill constraint** (product shopping with installation constraint):
   Two patterns intercept before the escalation rules grab them:
   ```
   /אסור\s*(?:לי\s*)?(?:ל)?קדוח|לא\s*(?:מורשה|ניתן|אפשר)\s*לקדוח|.../ 
   /^(?:אני\s*)?(?:שוכר|שוכרת|גר(?:ה)?\s*בשכירות)\s*(?:ו|,)?.*(?:אסור|בלי|ללא|לא\s*(?:ניתן|אפשר|מורשה))\s*(?:ל)?קדוח/i
   ```
   → `'product_new'`

4. **Explicit human request** (three patterns):
   ```
   /(?:^|[\s,.!?])(?:נציג|בן\s*אדם|אדם\s*אמיתי|מישהו\s*אמיתי)(?:$|[\s,.!?])/i
   /\b(?:real person|human|talk to (?:a )?person)\b/i
   /לדבר\s*עם\s*(?:נציג|אדם)|אפשר\s*נציג|תעביר\s*לנציג|מבקש\s*נציג/i
   ```
   → `'escalation'`

5. **Order/tracking** (exact):
   ```
   /מעקב\s*הזמנה|סטטוס\s*הזמנה|איפה\s*ה(?:חבילה|הזמנה)|הזמנה\s*שלי|tracking/i
   ```
   → `'order'`

6. **Post-purchase delivery status** (two conditions must both be true):
   ```
   /(?:הזמנתי|קניתי|רכשתי|שילמתי|ביצעתי\s*(?:הזמנה|רכישה)|שמתי\s*הזמנה)\s*(?:כבר\s*)?(?:את\s*)?/i
   AND
   /(?:מתי|איפה|סטטוס|אישור|חשבונית|קבלה|הגיע|מגיע|יגיע|נשלח|ישלח|מעקב)/i
   ```
   → `'order'`

7. **Policy keywords** (warranty, returns, hours, contact):
   ```
   /אחריות|מדיניות|החזר\s*כספ|שעות\s*פתיחה|איך\s*ליצור\s*קשר/i
   /משלוח|משלוחים|שילוח|אספקה|נקודת\s*איסוף|איסוף\s*עצמי|UPS|לוקר|שליח/i
   /טכנאי|מתקין|התקנה|להתקין|עלות\s*התקנ|.../ (with disambiguation: "עצמית/מדריך" → guide instead)
   /כל\s*כמה\s*זמן|מתי\s*(?:צריך\s*)?להחליף|.../i
   ```
   → `'policy'`

8. **Tami4 taste-after-filter intercept** (context-aware):
   If Tami4 context exists in message OR last 4 history turns, AND both filter-was-replaced AND taste/smell complaint are present → `'product_new'` (so `isTami4TasteAfterFilter` catches it in the handler).

9. **Symptom-based troubleshooting** (6 symptom patterns → policy):
   ```
   /מים\s*(?:עכורים|מעוננים|חלביים)/i → 'policy'
   /ריח\s*(?:רע|כלור|ביצים|דגים|טחב)/i → 'policy'
   /טעם\s*(?:רע|לוואי|מוזר|מתכת)/i → 'policy'
   /לחץ\s*נמוך|זרם\s*חלש|מים\s*חלשים/i → 'policy'
   /(?:דולף|דולפת|נזילה|טפטוף)/i → 'policy'
   /אבנית\s*(?:בכלים|בקומקום|בדוד|בכוסות|במכונה)/i → 'policy'
     Exception: if message also has action verbs (מה אפשר|מה לקנות|...) → 'product_new'
   ```

10. **Conceptual/informational** (what is X, how does X work, differences):
    ```
    /מה\s*זה\s*(?:אוסמוזה|RO|ריכוך|אבנית|UV|מינרליזטור)/i → 'policy'
    /מה\s*ההבדל\s*בין\s*(?:ריכוך|אבנית|אוסמוזה|סינון)/i → 'policy'
    /(?:איך\s*עובד|מה\s*עושה).*(?:אוסמוזה|RO|מערכת)/i → 'policy'
    ```

11. **Tami4 model comparison** (model vs model, not shopping):
    ```
    /מה\s*ה?הבדל.*(?:פרימו|פמלי|פמילי|באבל|אדג|edge)/i → 'policy'
    /(?:פרימו|פמלי|פמילי|באבל|אדג).*(?:לבין|לעומת|מול)/i → 'policy'
    ```

12. **Tami4 error codes**:
    ```
    /(?:קוד\s*)?שגיאה\s*\d+.*(?:תמי|טמי)/i → 'policy'
    /(?:תמי|טמי).*(?:קוד\s*\d|שגיאה\s*\d)/i → 'policy'
    /קוד\s*(?:שגיאה|תקלה).*(?:תמי|טמי)/i → 'policy'
    ```

13. **Guide/how-to cues**:
    ```
    /(?:יש\s*)?מדריך|וידאו|איך\s*מחליפים|איך\s*מתקינים|הסבר\s*על\s*ה?התקנה/i → 'guide'
    /כמה\s*שלבים\s*(?:יש|זה)|קשה\s*(?:להתקין|להחליף|לעשות)|מסובך\s*(?:להתקין|להחליף)/i → 'guide'
    /(?:אפשר|יכול|אוכל)\s*(?:לעשות|להתקין|להחליף)\s*(?:את\s*זה\s*)?לבד/i → 'guide'
    /(?:לעשות|להתקין|להחליף)\s*(?:את\s*זה\s*)?(?:לבד|בעצמי)(?:\?|$)/i → 'guide'
    ```
    Context-aware guide follow-ups (only when previous bot turn was guide-only):
    ```
    /אותו\s*דבר|אותה\s*(?:פעולה|הוראה|דרך)/i → 'guide'
    /כמה\s*זמן|קשה|מסובך|שלבים|לבד|בעצמי|צריך.*טכנאי/i → 'guide'
    ```

14. **Ambiguous model comparison** (returns null for LLM if no Tami4 context):
    ```
    /מה\s*ה?הבדל\s*(?:בין\s*)?ה?דגמ|איזה\s*דגם\s*(?:כדאי|עדיף|מומלץ)/i
    ```
    If no Tami4 in context → `null` (fall to LLM). If Tami4 context → `'policy'`.

15. **Price comparison** (between two products):
    ```
    /מה\s*ה?הבדל\s*בין(?:יהם)?|למה\s*אחד.*יקר|מה\s*ה?הבדל\s*ב?מחיר/i
    ```
    Exception: pronoun "זה/זאת" after "בין" → null (fall to tiebreaker).
    Exception: active response + plural definite article → null (comparing active products).
    → `'policy'`

16. **Brand name queries** (checked twice, before browse):
    ```
    /Aquaphor|אקוופור|Morion|Crystal\s*A|OSMO\s*Pro|ROP\s*DOMO|Sapir|ספיר\s*אלפא|Avnitron|אבניתון|KalyxX|Noga|Brita|MicroFilter/i
    ```
    → `'product_new'`

17. **Buying intent + specific category** (intercepts before browse):
    ```
    /(?:אני\s*)?(?:רוצה|מחפש|צריך(?:\s*ה)?|מחפשים|רוצים)\s+(?:מיני\s*בר|בר\s*מים|קנקן|מסנן|אוסמוזה|מערכת\s*טיהור|מערכת\s*סינון|פתרון.*מים)/i
    ```
    → `'product_new'`

18. **Store location / payment method** (intercepts before browse):
    ```
    /(?:סניף|חנות\s*פיזית|חנות\s*ב|מיקום\s*(?:שלכם|החנות))\s*(?:ב|...)/i → 'policy'
    /(?:יש\s*לכם|אתם\s*נמצאים|אפשר\s*להגיע)\s*(?:סניף|חנות|משרד)/i → 'policy'
    /(?:אפשר|ניתן)\s*לשלם\s*(?:ב|עם|עם\s*ה|דרך)/i → 'policy'
    /אמצעי\s*תשלום|שיטות?\s*תשלום/i → 'policy'
    ```

19. **Browse / "show me your X"**:
    ```
    /(?:תראה|הראה|רוצה\s*לראות|מה\s*יש\s*לכם|איזה.*יש|אילו.*יש)/i → 'browse'
    /^(?:יש\s*לכם|מה\s*יש)/i → 'browse'
    ```

20. **Order verbs with active context**:
    ```
    const ORDER_VERBS = /^(?:תזמין|הזמן|אני\s*רוצה\s*את|תן\s*לי\s*את|תשלח\s*לי\s*את)/i;
    previousBotHadActiveResponse(history) && ORDER_VERBS.test(m)
    ```
    → `'product_followup'`

21. **Tami4 model uncertainty** (must identify before recommending):
    ```
    /(?:תמי|טמי).*(?:לא\s*יודע|לא\s*בטוח|איזה\s*דגם|מה\s*ה?דגם|איך\s*יודע|איך\s*בודק|אין\s*לי\s*מדבקה)/i → 'policy'
    /(?:לא\s*יודע|לא\s*בטוח|איזה\s*דגם|מה\s*ה?דגם|איך\s*יודע).*(?:תמי|טמי)/i → 'policy'
    ```

22. **Tami4 model name as standalone answer**:
    ```
    /^(?:(?:יש\s*לי|יש\s*לנו|הדגם\s*(?:שלי|שלנו)?|אני\s*עם|זה)\s+)?(?:פרימו|primo|פמלי|פמילי|family|באבל|bubble|באבלבר|bubblebar|אדג[׳']?|edge|בייסיק|basic)\s*\??$/i
    ```
    → `'product_new'`

23. **Tami4 replacement cues**:
    ```
    /תמי\s*4|תמי4|טמי\s*4|טמי4|tami\s*?4/i → 'product_new'
    /סט\s*שנתי|מנורת?\s*UV|סנן\s*פחם/i → 'product_new'
    /החלפתי.*(?:מנורה|פילטר|מסנן|סנן)/i → 'product_new'
    /(?:רק|בלי)\s*(?:מנורה|פילטר|מסנן|סנן|UV)/i → 'product_new'
    ```

24. **Context-aware tiebreaker** (last rule before LLM):
    ```
    previousBotHadActiveResponse(history)
    && !previousBotHadGuideOnlyResponse(history)
    && m.length < 60
    && !TOPIC_SWITCH.test(m)
    ```
    TOPIC_SWITCH: `/אבנית|אוסמוזה|מיני\s*בר|RO\b|מערכת\s*חדשה|פילטר.*חדש|מים\s*נגד|דירה\s*שכורה|בלי\s*קידוח/i`
    → `'product_followup'`

25. **Returns null** → LLM stage.

### Helper functions

**`previousBotHadActiveResponse(history)`**: Returns true if, looking back 4 assistant turns, any contains `₪\s?\d{2,5}` (price) or `merital\.co\.il`.

**`previousBotHadGuideOnlyResponse(history)`**: Returns true if the most recent assistant turn contains `merital\.co\.il\/page\/` AND no price `₪\s?\d{2,5}`. This excludes guide-only turns from the tiebreaker so guide follow-ups correctly fall through to the LLM.

### LLM stage (when quickClassify returns null)

**Model**: `process.env.MODEL_ID ?? 'openai/gpt-4o-mini'`  
**Input**: Last 4 history turns (150 chars each) + current message.  
**Output**: One of the 10 valid intent strings. Any invalid output → `'fallback'`.  
**Token cost**: ~400–500 tokens.  
**Error**: Returns `{ intent: 'fallback', fromLLM: false }`.

The LLM system prompt is detailed and includes context-priority rules, policy-vs-product-new disambiguation rules based on verb type (action verbs → product_new, explanation verbs → policy), and Tami4-specific routing instructions.

---

## 5. Handler Catalogue

The `productQA` function in `webapp/lib/capabilities/product-qa.ts` routes the classified intent to a specialized handler. Each handler is documented below.

### 5.1 Greeting Handler (inline)

**Intent**: `'greeting'`  
**Type**: Zero-LLM, inline.  
**Response**: `"היי! במה אפשר לעזור?"`

### 5.2 Escalation Handler

**File**: `webapp/lib/agents/core/handlers/escalation-handler.ts`  
**Intent**: `'escalation'`  
**Type**: Zero-LLM. Fixed template.  
**Response**:
```
בוודאי. אני מעביר את הפנייה ליעקב, הוא יחזור אליך בהקדם.
אם זה דחוף אפשר גם להתקשר ל-055-966-1561.
```
**State written**: `action: 'escalate'` with `reason: 'human_request'`.

### 5.3 Order Handler (inline)

**Intent**: `'order'`  
**Type**: Zero-LLM, inline text.  
**Response**:
```
הזמנות נשלחות תוך 3–5 ימי עסקים. אם ההזמנה כבר נשלחה, תקבל/י הודעה עם מספר מעקב לנייד.

רוצה שאעביר ליעקב לבדוק את הסטטוס הספציפי שלך?
```
**State written**: `action: 'answer'` with empty products array.

### 5.4 Policy Handler

**File**: `webapp/lib/agents/core/handlers/policy-handler.ts`  
**Intent**: `'policy'`  
**Type**: LLM with tool calling. Up to 4 steps (`stopWhen(stepCountIs(4))`).  
**Token budget**: ~800–1500 tokens per turn.

**Tools available**: `get_shop_facts` + `escalate_to_human`.

**System prompt**: See section 10.1 for full text.

**Execution sequence**:
1. LLM receives system prompt + last 4 history turns + current message.
2. LLM selects a topic from 23 available options and calls `get_shop_facts(topic)`.
3. Tool returns verbatim fact text from `facts.ts`.
4. LLM generates Hebrew response grounded in tool result.
5. If topic is out of scope, LLM calls `escalate_to_human` instead.

**Post-processing**:
- `stripMarkdown(text)` — removes bold/italic, headers, bullet lists, numbered lists. Converts lists to inline prose.
- **Leak safety prefix**: If message matches `/(?:דולף|דולפת|נזילה|טפטוף|מוצף|הצפה)/i`, prepend: `"⚠️ קודם כל — סגור/סגרי את ברז הניקוז (הברז שמתחת לכיור או ליד המערכת) כדי לעצור את הנזילה.\n\n"` regardless of LLM output.

**State written**: `action: 'answer'` (or `'escalate'` if escalate_to_human was called).

### 5.5 Product New Handler

**File**: `webapp/lib/agents/core/handlers/product-new-handler.ts`  
**Intent**: `'product_new'`  
**Type**: 4-step deterministic pipeline + optional LLM calls.  
**Token budget**: ~500 tokens for slot extraction, 0 for known use_cases, ~600 for RAG fallback.

**Entry guards (checked first)**:

1. `isPureSimplicityWithNoContext(message, history)`:
   - Fires when: `PURE_SIMPLICITY_RE` matches AND no `WATER_CONTEXT_RE` in message or last 6 history turns.
   - `PURE_SIMPLICITY_RE`: `/(?:משהו|דבר)\s+(?:יותר\s+)?(?:פשוט|קל|בסיסי|זול)|.../i`
   - Response: `"בטח! מה תרצה לסנן — מים לשתייה, נגד אבנית, מיני בר, או משהו אחר?"`
   - Returns `action: 'clarify'`, decision with `use_case: 'unknown'`.

2. `isTami4TasteAfterFilter(message, history)`:
   - Fires when: `FILTER_REPLACED_RE` + `TASTE_SMELL_RE` + `TAMI4_RE` all match in recent text (message + last 4 turns).
   - Exception: blinking light (`BLINKING_LIGHT_RE`) takes priority over this path.
   - Action: Redirects to `runPolicyHandler` for troubleshooting_taste guidance.

3. `detectDualNeedPriority(message, history)`:
   - Fires when: `DUAL_NEED_START` or `DUAL_NEED_BUDGET` + both scale AND drinking water signals in recent 6 turns.
   - Action: Hardcoded staged answer — recommends `meri3` (budget drinking water) first, instructs to add scale solution later.

4. **One-product-for-both honest answer**:
   - Fires when: `ONE_PRODUCT_RE` or `BOTH_NEEDS_RE` + both drinking + scale in recent 6 turns.
   - Action: Returns a hardcoded honest answer: "These are two separate systems — no single product covers taste AND scale."

**Main 4-step pipeline** (when no entry guard fires):

Step 1: `extractDecisionInput(message, history, establishedUseCase, confirmedConstraint, confirmedHomeType)` — see section 6.

Step 2: **Confirmed constraint extraction from current message** (direct override):
```
/אסור\s*(?:לי\s*)?(?:ל)?קדוח|.../ → confirmedConstraint = 'renter_no_drill'
/(?:אפשר|מותר|ניתן)\s*לקדוח|.../ → confirmedConstraint = 'under_sink_ok'
/בית\s*פרטי|וילה|קוטג[׳']?/ → confirmedHomeType = 'private_house'
/(?:דירה\s*שכורה|שוכר(?:ת)?|בשכירות)/ → confirmedHomeType = 'rental'
/^דירה\b|דירת\s*(?:גן|קרקע|פנטהאוז)/ → confirmedHomeType = 'apartment_owned'
```
Private house owner + no explicit constraint → default `confirmedConstraint = 'under_sink_ok'`.

Step 3: `lookupRecommendation(decision, { excludeSkus, refinementMode })` — see section 7.

Step 4: Fetch product from Supabase by primary SKU. If not found → soft error message.

Step 5: `renderRecommendation(decision, rec, primary, alternative, config)` — deterministic template:
```
${primary.title} ב-₪${price}[context_suffix].
[יש גם ${alternative.title} ב-₪${altPrice}.] (if alternative)
רוצה שאשלח קישור?
```
Context suffix only for RO systems: `" — מסנן 95%+ מהזיהומים, מתחת לכיור"`.

**Note**: Link is NOT included in the first recommendation. It is sent when the customer affirms or asks for it (handled by `product-followup-handler`).

**Greeting prefix**: On history ≤1 turns, if message starts with greeting → prepend `"שלום! "`.

**State written**: `decision`, `recommendation`, `confirmedInstallConstraint`, `confirmedHomeType`, `productSkus`.

### 5.6 Browse Handler

**File**: `webapp/lib/agents/core/handlers/browse-handler.ts`  
**Intent**: `'browse'`  
**Type**: Zero-LLM. Deterministic lookup against `BROWSE_PAGES` map.

**Lookup**: Iterates the 9 entries in `BROWSE_PAGES` array. Returns first entry whose `patterns[]` array matches the message. Returns `null` if no match.

**Response format** (when matched):
```
${entry.title_he}:
${entry.url}
```

**On null**: `productQA` redirects to `runProductNewHandler` (grounded) instead of falling to legacy agent.

**State written**: `action: 'answer'` with `browseId` in metadata.

### 5.7 Guide Handler

**File**: `webapp/lib/agents/core/handlers/guide-handler.ts`  
**Intent**: `'guide'`  
**Type**: Zero-LLM. Deterministic lookup against `GUIDES` array (~30 entries).

**Matching priority**:

1. Direct `message_patterns` regex match on any `GuideEntry`.
2. `detectTopic(message, history)` + `detectOperation(message)` → `findByTopicAndOperation(topic, op)` (returns null if multiple matches, never picks arbitrarily).
3. `detectTopic` only → `findByTopicOnly(topic)` (returns null if more than one guide for that topic).
4. Honest fallback: `"לא מצאתי מדריך ספציפי לזה. תוכל לבדוק בדפי המידע באתר, או שאעביר ישירות ליעקב שיוכל לעזור."`

**Topic detection** (`TOPIC_PATTERNS` — 19 entries, checked message first then last 4 history turns):
Includes: compact_mini_bar, electra_bar, spirit_bar, aquaphor_morion, aquaphor_osmo_pro, aquaphor_crystal, aquaphor_faucet, microfilter_m9, microfilter_u1, noga, everpure, sapir_alpha, amiad_sapir, tami4, mini_bar, ro_generic, scale_entry, inline_filter, merital_undersink.

**Operation detection** (`OPERATION_PATTERNS` — 8 entries):
replace_lamp, replace_filter, replace_faucet, replace_gasket, error_codes, troubleshoot, install, maintain.

**Meta-question handling**: If `META_QUESTION` pattern matches and `activeGuideId` is set → reaffirm the exact guide. If no prior confident match → honest uncertainty message.

**META_QUESTION**: `/אם\s*(?:זה|המדריך)\s*(?:לא\s*)?(?:מדויק|נכון|מתאים)|.../i`

**Response format** (when matched):
```
${entry.title_he}:
${entry.url}
```

**State written**: `guide_id` in metadata, `active_guide_id` in active_context.

### 5.8 Product Followup Handler

**File**: `webapp/lib/agents/core/handlers/product-followup-handler.ts`  
**Intent**: `'product_followup'`  
**Type**: Pattern-matching first, then delegates.

**Pattern matching** (`matchPattern(message)`) — checked in this order:

| Pattern name | Regex |
|---|---|
| `link` | LINK_REQUEST (6 alternations: verb+link-word, bare link word, imperative+demonstrative, bare imperative, order verb) |
| `price` | `/^(?:כמה(?:\s*זה)?|המחיר|מחיר|כמה\s*עולה)\s*\??$|כמה\s*(?:זה|זה\s*עולה|עולה)/i` |
| `stock` | `/יש\s*(?:את\s*זה\s*)?ב?מלאי|במלאי\s*\?|זמין/i` |
| `budget_down` | `/(?:יותר|משהו)\s*זול|זול(?:ה)?\s*יותר|הכי\s*זול|הכי\s*פשוט|...|זול\s*שאפשר/i` |
| `budget_up` | `/(?:יותר|משהו)\s*יקר|יקר\s*יותר|...|הכי\s*טוב/i` |
| `affirm` | AFFIRM regex (with AFFIRM_QUESTION_GUARD and AFFIRM_EXIT_GUARD) |
| `elaborate` | `/תספר\s*לי\s*(?:עוד)?|ספר\s*לי|עוד\s*פרטים|.../i` |
| `alternatives` | `/(?:עוד\s*)?אפשרויות(?:\s*(?:אחרות|נוספות))?|.../i` |

**AFFIRM guards**:
- `AFFIRM_QUESTION_GUARD`: `/\?|(?:^|\s)(?:איך|למה)\b|\bלבדוק\b|.../i` — if matches, does NOT treat as affirm.
- `AFFIRM_EXIT_GUARD`: `/אחשוב|אשקול|לא\s*עכשיו|בהמשך|.../i` — if matches, does NOT treat as affirm.
- `AFFIRM_PRODUCT_REDIRECT`: `/סט\s*ה?שנתי|ערכה\s*ה?שנתית|.../i` — if matches, returns null (different product type).

**Three-tier product resolution** (for link/price/stock/elaborate/affirm):
1. `confirmed_product_sku` (set after explicit customer affirm, highest trust).
2. `candidate_product_sku` (= `active_product_sku`, LLM inference, medium trust).
3. `linked_product_skus[0]` (last-shown product, fallback).

**Pattern actions**:

- `link` with `RECALL_SIGNAL` → `tryRecallProduct(message, linkedSkus)`:
  - Price-anchored recall: find linked product closest to ₪XXX mentioned (tolerance ≤₪80).
  - Fallback: return `linkedSkus[0]`.
  - Response: `"*${title}* ב-₪${price}\n${url}"`
- `link` standard: `"${product.title}\n${url}"`
- `affirm` with price mismatch guard: if price in message vs active product differs by >₪100 → fall through.
- `affirm`: calls `buildAffirmText(product, activeContext, domain)` — context-aware prefix:
  - renter_no_drill: `"בדיוק מה שצריך לדירה שכורה.\n${url}"`
  - private_house: `"מצוין, מתאים לבית.\n${url}"`
  - tami4_replacement: `"על זה.\n${url}"`
  - whole_house_scale: `"מעולה, על זה.\n${url}"`
  - hot_cold_water_bar: `"כיף, על זה.\n${url}"`
  - default: `"מצוין.\n${url}"`
- `price`: `"₪${price}."` (no link, no re-description)
- `stock`: `"כן, יש במלאי."` or `"${title} לא זמין כרגע."`
- `budget_down` / `budget_up`: calls `runProductNewHandler` with `[budget=cheap]` or `[budget=premium]` hint prepended to message, `refinementMode=true`.
  - Exception: RAG-only lanes (e.g. `coffee_machine`) stay in RAG for budget follow-ups.
- `alternatives`: calls `runProductNewHandler` with `excludeSkus=[candidateSku, ...linkedSkus]`, `refinementMode=true`.
- `elaborate`: calls `runProductElaborationHandler`.

**Returns null** when pattern doesn't match → `productQA` falls through to continuation handler.

### 5.9 Continuation Handler

**File**: `webapp/lib/agents/core/handlers/continuation-handler.ts`  
**Type**: Micro-LLM. `generateObject(ContinuationSchema)`. ~600 tokens.  
**Input**: Last 4 history turns + active product (title, price, url, category).

**Output schema** (`ContinuationSchema`):
```typescript
{
  action: 'answer' | 'route_policy' | 'route_product_new'
  text?: string  // present when action='answer'
}
```

**What it handles**: Comparison questions, feature questions, affirmation variants, guide follow-ups in product lanes, policy follow-ups when an active product is in context. The LLM uses the narrow context (4 turns + product) to decide whether to answer directly or route to a specialized handler.

**On `route_policy`**: `productQA` calls `runPolicyHandler`.  
**On `route_product_new`**: `productQA` calls `runProductNewHandler` (topic switch / constraint refinement).  
**On null**: `productQA` falls through to `runProductNewHandler`.

### 5.10 Clarification Handler

**File**: `webapp/lib/agents/core/handlers/clarification-handler.ts`  
**Type**: Micro-LLM. `generateObject(ClarificationSchema)`. ~400–600 tokens.  
**Trigger**: All specialized handlers missed (intent was fallback or unhandled).  
**Input**: Message + last N history turns + active product title/price + last bot action.

**Output schema** (`ClarificationSchema`):
```typescript
{
  status: 'clarify' | 'resolved_intent' | 'escalate'
  text?: string              // when status='clarify'
  intent?: Intent            // when status='resolved_intent'
  reasoning?: string
}
```

**On `clarify`**: Return the clarifying question text as `action: 'answer'`.  
**On `resolved_intent`**: Re-route to the identified handler (product_new, policy, escalation, guide, browse, product_followup).  
**On `escalate`**: Call `runEscalationHandler`.

**Safety net**: If even this fails, `productQA` calls `runEscalationHandler` with reason `'low_confidence'`.

### 5.11 Product Elaboration Handler

**File**: `webapp/lib/agents/core/handlers/product-elaboration-handler.ts`  
**Type**: Micro-LLM. `generateText`. ~600 tokens.  
**Input**: Active product SKU → fetch from Supabase → title, price, description (truncated to 600 chars).  
**Output**: Hebrew explanation of what makes this product special / why it's the right choice.

Grounded only in the product DB row — cannot hallucinate specs.

---

## 6. Slot Extractor

**File**: `webapp/lib/agents/core/decision/slot-extractor.ts`  
**Function**: `extractDecisionInput(message, history, establishedUseCase?, confirmedInstallConstraint?, confirmedHomeType?): Promise<DecisionInput>`

### Gate condition (`shouldSkipExtraction`)

Skips LLM entirely when ALL three hold:
1. `establishedUseCase` is set and not `'unknown'`.
2. Message is ≤8 words.
3. Message contains no `NEW_CATEGORY_KEYWORDS`.

NEW_CATEGORY_KEYWORDS: `/אבנית|אוסמוזה|osmosis|\bRO\b|מיני\s*בר|בר\s*מים|קנקן|בריטה|provence|תמי\s*4|.../i`

Exception: Messages containing `[budget=` always run (budget-shift from followup handler).

When gated: Returns a `DecisionInput` with `use_case = establishedUseCase`, `install_constraint = confirmedInstallConstraint ?? 'no_constraint'`, `budget_tier = 'unspecified'`, then applies `applyHardOverrides`.

### LLM extraction (when not gated)

**Model**: `process.env.MODEL_ID ?? 'openai/gpt-4o-mini'`  
**Schema**: `DecisionSchema` (Zod) → `generateObject` with structured output.  
**Token cost**: ~400–600 tokens.  
**History**: Last 6 turns (200 chars each), labeled "Customer:" for user turns and "Bot (context only):" for assistant turns.

### DecisionInput schema

```typescript
{
  use_case: 'drinking_water_filtration' | 'hot_cold_water_bar' | 'whole_house_scale'
          | 'appliance_scale' | 'ro_system' | 'pitcher_portable' | 'tami4_replacement'
          | 'aquarium' | 'coffee_machine' | 'unknown'
  install_constraint: 'renter_no_drill' | 'no_installation' | 'under_sink_ok'
                    | 'countertop_only' | 'whole_house_entry' | 'no_constraint'
  budget_tier: 'budget' | 'mid' | 'premium' | 'unspecified'
  family_hint: string | null   // brand/model name mentioned by customer
  tami4_slot: 'filter_only' | 'set_with_uv' | 'annual_set' | 'uv_lamp'
            | 'bypass' | 'faucet' | 'unspecified'
  tami4_family: 'tami4_primo' | 'tami4_family' | 'tami4_bubblebar' | 'tami4_edge' | 'tami4_generic'
  confidence: 'high' | 'medium' | 'low'
  raw_reasoning: string
}
```

### Hard post-overrides (`applyHardOverrides`)

Applied after LLM call (or on gated path). In execution order:

1. **Confirmed constraint override**: If `confirmedInstallConstraint` is set and LLM differed → restore it. "Customer explicitly stated it in a prior turn."

2. **"על השיש" override**: If message contains "על השיש" or "לשיש" AND LLM inferred `pitcher_portable` → override to `drinking_water_filtration + renter_no_drill`. Rationale: countertop plumbed filter unit, not a pitcher.

3. **Brand-hint lock** (`BRAND_HINT_OVERRIDES`): If LLM left `family_hint=null` but message contains a brand name → set `family_hint`. 10 brand patterns: ROP DOMO, OSMO Pro, Morion, Aquaphor Provence, MicroFilter M9, Sapir Alpha, אבניתון כפול, KalyxX, Olympic, Klearbar Panamera.

4. **Blinking/red indicator light**: `/(?:נורה|אור|אינדיקטור).*(?:מהבהב|אדומ)|(?:מהבהב|אדומ).*(?:נורה|אור)/i` without explicit UV → `tami4_slot = 'filter_only'`. (Red light = filter needs replacement, not UV lamp purchase.)

5. **Lamp already replaced**: `/החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)מנורה/i` → `tami4_slot = 'filter_only'`.

6. **Filter already replaced**: `/החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)(?:פילטר|מסנן|סנן)/i` (unless also contains taste/smell complaint) → `tami4_slot = 'uv_lamp'`.

7. **Scale corrections**:
   - If "אבנית" (no taste/smell context) + drinking_water_filtration LLM result + whole-house keywords → `whole_house_scale + install_constraint: 'whole_house_entry'`.
   - If "אבנית" + whole_house_scale + only appliance keywords (no whole-house) → `appliance_scale`.
   - If "אבנית" + whole_house_scale with explicit whole-house keywords → boost `install_constraint: 'whole_house_entry', confidence: 'high'`.

---

## 7. Decision Map

**File**: `webapp/lib/agents/tenants/merital/decision-map.ts`  
**Function**: `lookupRecommendation(decision: DecisionInput, options: LookupOptions): ProductRecommendation`

### ProductRecommendation output

```typescript
type ProductRecommendation =
  | { action: 'recommend'; primary_sku: string; alternative_sku?: string; reasoning: string }
  | { action: 'clarify'; clarifying_question: string; reasoning: string }
  | { action: 'fallback'; reasoning: string }
  | { action: 'no_more_options'; reasoning: string }
```

### Lookup sequence

1. **Brand-locked path**: If `decision.family_hint` matches `BRAND_SKU_MAP` (case-insensitive) → return that SKU directly, bypassing all use_case logic.

2. **Low confidence gate**: `confidence === 'low'` or `use_case === 'unknown'` → `action: 'clarify'` with `buildClarifyingQuestion(decision)`.

3. **Ambiguous clarifying questions** (only when `!refinementMode`):
   - `whole_house_scale + no_constraint` → ask: "האבנית היא בכל הבית (צנרת, דוד, ברזים) או בעיקר במכשיר ספציפי?"
   - `drinking_water_filtration + no_constraint + unspecified budget` → ask: "זה לדירה שכורה שאי אפשר לקדוח בה, או שמותר לך להתקין מתחת לכיור?"

4. **Tami4 path**: `use_case === 'tami4_replacement'` → `lookupTami4(decision, excludeSkus)`.

5. **Main policy lookup**: `POLICY[use_case]?.[install_constraint]?.[budget_tier]` → fallback to `no_constraint` constraint, then fallback to `unspecified` budget.

6. **Alternatives mode**: If `excludeSkus` contains `slot.primary` → `findAlternativeInPolicy(constraintPolicy, excludeSkus)`. If exhausted → `action: 'no_more_options'`.

### BRAND_SKU_MAP

| Key | SKU |
|---|---|
| rop domo / rop domo 500 | LW066GTE9R |
| aquaphor osmo pro / osmo pro | 4RW23P61K4 |
| aquaphor morion / morion / ro-101s | 22VN9ARUUX |
| microfilter m9 / m9-f2 | G3ARWDIH46 |
| olympic | RATB1RH1X5 |
| klearbar panamera / panamera | Panamera |
| ספיר אלפא / sapir alpha | sapir-alpha |
| אבניתון כפול / avnitron | avnitondual |

### POLICY map (use_case → install_constraint → budget_tier → primary SKU)

**drinking_water_filtration:**
- no_constraint: budget→meri3, mid→G3ARWDIH46, premium→LW066GTE9R, unspecified→G3ARWDIH46+LW066GTE9R
- under_sink_ok: budget→meri3, mid→G3ARWDIH46+osmo5, premium→LW066GTE9R, unspecified→G3ARWDIH46
- renter_no_drill: budget→meri_top, mid→22VN9ARUUX, premium→22VN9ARUUX, unspecified→meri_top+22VN9ARUUX
- no_installation: all tiers → D9392HX9K3 (Aquaphor Provence pitcher)

**hot_cold_water_bar:**
- countertop_only: budget→RATB1RH1X5, mid→RATB1RH1X5+Panamera, premium→Panamera, unspecified→RATB1RH1X5
- under_sink_ok: budget/mid→37kb601w, premium→NYUA0Y8QEE, unspecified→37kb601w
- no_constraint: unspecified→RATB1RH1X5

**whole_house_scale:**
- whole_house_entry: budget→ZGEKMEWD23, mid→avnitondual, premium→sapir-alpha, unspecified→avnitondual
- no_constraint: budget→ZGEKMEWD23, mid→avnitondual, premium→sapir-alpha, unspecified→avnitondual

**appliance_scale:**
- no_constraint: all tiers → avnit4

**ro_system:**
- under_sink_ok: budget→osmo5, mid→4RW23P61K4, premium→LW066GTE9R, unspecified→4RW23P61K4
- renter_no_drill: all tiers → 22VN9ARUUX
- no_constraint: budget→osmo5, mid→4RW23P61K4, premium→LW066GTE9R, unspecified→4RW23P61K4+LW066GTE9R

**pitcher_portable:** all paths → D9392HX9K3

**aquarium:** no_constraint unspecified → osmo_fish3

### TAMI4_POLICY map (tami4_slot × budget_tier → primary SKU)

| Slot | budget | mid | premium | unspecified |
|---|---|---|---|---|
| filter_only | O0BRQNZFRU | FPB+37TM400 | C729H2F5HI | O0BRQNZFRU+FPB |
| set_with_uv | YWP36KEBA7 | Z3IY86D2SW | Z3IY86D2SW | Z3IY86D2SW |
| annual_set | VYWZE7SLK9 | QULITC6H6P | QULITC6H6P | QULITC6H6P+VYWZE7SLK9 |
| uv_lamp | AX78A1ZMSP | LK3OOZ2CSA | LK3OOZ2CSA | AX78A1ZMSP+LK3OOZ2CSA |
| bypass | tami4wo1 | tami4wo2 | tami4wo2 | tami4wo1 |
| faucet | E79HC5L8KO | E79HC5L8KO+J2TQKWM1ED | J2TQKWM1ED | E79HC5L8KO |
| unspecified | YWP36KEBA7 | Z3IY86D2SW | QULITC6H6P | Z3IY86D2SW+O0BRQNZFRU |

**Tami4 family overrides** (`applyTami4FamilyOverride`):
- `tami4_edge + uv_lamp` → SKU `NRNKJDXEBK` (Edge-specific UV lamp).
- `filter_only + FPB_FAMILIES (primo/family/bubblebar/edge) + would-give-O0BRQNZFRU (basic filter)` → override to `FPB`. (Basic filter is incompatible with non-Basic models.)
- Special guard: `filter_only + tami4_generic` → `action: 'clarify'` ("איזה דגם יש לך — פרימו, פמילי, באבל, אדג׳, או בייסיק?"). Cannot recommend a filter without knowing the model.

---

## 8. RAG Fallback Pipeline

**File**: `webapp/lib/agents/core/handlers/rag-fallback-handler.ts`  
**Function**: `runRagFallbackHandler(params): Promise<(RunAgentResult & { productSkus?: string[] }) | null>`  
**Trigger**: `lookupRecommendation` returns `action: 'fallback'` (use_case unknown or no policy entry exists).  
**Returns null**: When vector search finds 0 results OR LLM call fails. Caller then shows a canned clarification message.

### 4-step pipeline

**Step 1 — Embed query**  
`embedSingleQuery(message)` → Cohere `embed-multilingual-v3.0` → 1024-dim float vector.  
Error: returns null.

**Step 2 — pgvector similarity search**  
```sql
SELECT * FROM merital_search_products(query_embedding, top_k=25, product_type_filter=null)
```
Returns `CandidateRow[]`: sku, title, one_line_he, short_description, sell_price, retail_price, permalink_url, similarity.  
Error or 0 results: returns null.

**Step 3 — Cohere Rerank**  
Input: top-25 candidates as `{ id: sku, text: title + one_line_he }`.  
Output: Top 3 results ordered by relevance score.  
Failure fallback: use vector order top-3.  
Filters out products with no permalink_url (can't link to them).

**Step 4 — Micro-LLM**  
Model: `process.env.MODEL_ID ?? 'openai/gpt-4o-mini'`  
System prompt: See section 10.3.  
Input: Numbered product list (title, one_line_he, price, url) + last 2 history turns + customer message.  
Token budget: ~150 system + ~300 products + ~100 history + ~50 message ≈ 600 tokens.  
Output: Hebrew product recommendation grounded only in retrieved products.  
Error: returns null.

**State written**: `topSearchResultSku = topProducts[0].sku`, `productSkus = [topProducts[0].sku]`.

---

## 9. Conversation State Schema

**File**: `webapp/lib/conversation/state.ts`

### ConversationContext type

```typescript
interface ConversationContext {
  chat_id: string;
  channel: 'whatsapp' | 'demo';
  customer_phone: string | null;
  customer_name: string | null;
  history: ConversationTurn[];        // rolling 20 turns, trimmed on save
  active_context: Record<string, unknown>;  // JSONB blob — see fields below
  escalated_at: Date | null;
  bot_silent_until: Date | null;
}
```

### active_context fields

All stored in a flat JSONB blob in Supabase `merital_conversations.active_context`.

| Field | Type | Set by | Purpose |
|---|---|---|---|
| `active_product_sku` | string | `state.ts` on `result.products.length > 0` | Backward-compat / analytics |
| `candidate_product_sku` | string | `state.ts` on products > 0 | LLM-inferred active product (medium trust) |
| `linked_product_skus` | string[] | `state.ts`, merged Set | All SKUs shown in this conversation |
| `last_retrieval_count` | number | `state.ts` | How many products were retrieved |
| `confirmed_product_sku` | string | `state.ts` when `followup_pattern === 'affirm'` | Explicitly confirmed product (highest trust) |
| `active_family_id` | string | `state.ts` from `result.metadata.active_family_id` | Product family context |
| `active_slot` | string | `state.ts` from `result.metadata.active_slot` | Slot within family |
| `active_use_case` | string | `state.ts` from `result.metadata.decision.use_case` | Established use_case lane |
| `active_guide_id` | string | `state.ts` from `result.metadata.guide_id` | Last matched guide ID |
| `confirmed_install_constraint` | string | `state.ts` from `result.metadata.confirmed_install_constraint` | Explicitly stated install constraint |
| `confirmed_home_type` | string | `state.ts` from `result.metadata.confirmed_home_type` | Explicitly stated home type |

### Three-tier product resolution

In `product-followup-handler.ts`:
```
targetSku = confirmedSku ?? candidateSku ?? linkedSkus[0] ?? null
```
Where `candidateSku = candidate_product_sku ?? active_product_sku`.

### History trimming

`HISTORY_LIMIT = 20`. After save, history is sliced to last 20 turns. Trimming happens in `saveConversationTurn` before upsert.

### CapabilityResult type

```typescript
type CapabilityResult =
  | { action: 'answer'; text: string; products: RetrievedProduct[]; capability: string; metadata?: Record<string, unknown> }
  | { action: 'clarify'; text: string; capability: string; metadata?: Record<string, unknown> }
  | { action: 'escalate'; text: string; reason: EscalationReason; capability: string; metadata?: Record<string, unknown> }
  | { action: 'silent'; reason: string }
```

EscalationReason values: `'order_status' | 'returns' | 'human_request' | 'complaint' | 'out_of_scope' | 'low_confidence'`.

---

## 10. System Prompts — Full Text

### 10.1 MERITAL_TONE (injected into every LLM handler)

**File**: `webapp/lib/agents/core/tone-guide.ts`

```
TONE & FORMAT — apply to every response without exception:
• Direct: lead with the answer. No openers: לא "בהחלט", לא "כמובן", לא "שמח לעזור", לא "לפי המדיניות שלנו".
• Brief: 1-3 sentences. If listing multiple items, use • bullets — never numbered lists.
• No markdown headers (#, ##). Avoid bold except for a single key price or term.
• No trailing questions. Answer and stop — if the customer wants more, they will ask.
• Natural Hebrew. Not translated English phrasing. Confident, not hedging.
• WhatsApp context: no table, no code block, no horizontal rule.
```

### 10.2 Policy Handler System Prompt

**File**: `webapp/lib/agents/core/handlers/policy-handler.ts` (POLICY_SYSTEM_PROMPT constant)

```
אתה נציג שירות של מריטל בוואטסאפ — בן אדם שיודע את החנות לפני ולפנים.

[MERITAL_TONE injected here]

**[בצע זאת ראשון — לפני כל דבר אחר]:**
1. ההודעה מכילה "פילטר" + ("סט שנתי" / "שנתי" / "בודד") → קרא get_shop_facts עם topic="tami4_filter_comparison" עכשיו. לא לבדוק שום דבר אחר קודם.
2. ההודעה מכילה שגיאה/קוד + מספר → קרא get_shop_facts עם topic="tami4_error_codes" עכשיו.

**חוק קריטי**: חייב לקרוא ל-get_shop_facts לפני שאתה עונה. אסור לענות מהזיכרון. השתמש בתוכן שחזר מהכלי כבסיס לתשובה.

**Topics זמינים ב-get_shop_facts** — בחר את ה-topic המתאים ביותר לשאלה:

מדיניות וחנות:
- warranty — אחריות
- shipping — משלוחים, זמני אספקה, נקודות איסוף UPS
- returns — החזרות וביטולים
- hours — שעות פתיחה
- contact — יצירת קשר
- payment_methods — אמצעי תשלום (כרטיס אשראי, פייפאל, ביט? — ענה מהכלי בלבד)
- store_locations — מיקומי החנות, סניפים, האם יש סניף בעיר X (פ"ת + כפר סבא בלבד)
- technician_pricing — מחירי טכנאי (₪199 החלפת פילטרים / ₪350 התקנה תת-כיור / ₪400 בכניסה לבית)
- about_store — פרטי החנות
- tami4_model_identification — איך לזהות איזה דגם תמי 4 יש ללקוח

תחזוקה ומחזורי חיים:
- filters_and_lifecycle — כל כמה זמן צריך להחליף פילטרים, מתי צריך להחליף מנורה, סימנים שצריך החלפה
- ro_basics — איך עובדת אוסמוזה, מה היא עושה, מה ההבדל מסינון רגיל
- softening_vs_scale — ההבדל בין ריכוך מים למניעת אבנית (חשוב — רוב הישראלים שאומרים "ריכוך" צריכים נגד אבנית)
- water_quality_issues — מים מסויידים, מים קשים, מי באר

תקלות נפוצות (סימפטומים):
- troubleshooting_cloudy_water — מים עכורים / מעוננים
- troubleshooting_low_pressure — לחץ מים נמוך / זרם חלש
- troubleshooting_taste — טעם לוואי / מים לא טעימים
- troubleshooting_smell — ריח רע / ריח כלור / ריח ביצים
- troubleshooting_leak — נזילה / דליפה
- troubleshooting_no_hot_water — אין מים חמים במיני בר
- troubleshooting_scale_complaint — אבנית בכלים / בקומקום / בדוד

תמי 4 — חלפים ופילטרים:
- tami4_filter_comparison — השוואה בין פילטר FPB בודד לסט שנתי (כולל מנורה), מתי לקנות מה, מחזורי החלפה

קודי תקלה:
- tami4_error_codes — קודי שגיאה ספציפיים בתמי 4 (קוד 3, קוד 4, קוד 26)

[Topic selection rules, format rules, forbidden actions — see file for full text]

**אסור**:
- לענות מהזיכרון
- לנחש מחירים / תנאים / תאריכים / לוחות זמנים של החלפה
- הרצאות ארוכות
- להמליץ על מוצר ספציפי — אם השאלה מוליכה למוצר, סיים ב"רוצה שאעזור למצוא את החלק המתאים?"

אם השאלה לא תואמת אף topic — קרא ל-escalate_to_human.
```

### 10.3 RAG Fallback Handler System Prompt

**File**: `webapp/lib/agents/core/handlers/rag-fallback-handler.ts` (SYSTEM_PROMPT constant)

```
You are a knowledgeable shop assistant at Merital, an Israeli water-filtration store, answering on WhatsApp.
The customer sent a question that our catalog router couldn't automatically categorize.
I ran a semantic search and found the products below. Use them to give a grounded, helpful answer.

[MERITAL_TONE injected here]

CRITICAL RULES:
- Recommend the FIRST product in the list as your primary answer unless it clearly doesn't fit — it is the most relevant result from the search.
- NEVER invent a product not in this list. If none fit the customer's need, say so honestly and ask ONE targeted question.
- Include the product link on its own line at the end of your reply (copy it exactly as given).
- Do NOT use asterisks (*) or markdown formatting of any kind — plain text only.
- Do NOT say "I searched", "according to our catalog", or anything meta about the process.
```

### 10.4 Intent Classifier LLM System Prompt

**File**: `webapp/lib/agents/core/intent-classifier.ts` (inline `system` string)

Full text covers: 10 intent descriptions, CONTEXT PRIORITY rule (previous bot turn with product price → default to product_followup), DECISION RULE for policy vs product_new (action verbs vs explanation verbs), GENERAL RULE for scale signals.

---

## 11. Tools / Function Calling

### 11.1 get_shop_facts

**File**: `webapp/lib/agents/core/tools/get-shop-facts.ts`  
**Used by**: policy-handler  
**Type**: Synchronous lookup from pre-loaded ShopFacts object.

**Topic enum** (23 values):
```
warranty, shipping, returns, hours, contact, payment_methods, store_locations,
about_store, technician_pricing, tami4_model_identification, tami4_filter_comparison,
tami4_error_codes, filters_and_lifecycle, ro_basics, softening_vs_scale,
water_quality_issues, troubleshooting_cloudy_water, troubleshooting_low_pressure,
troubleshooting_taste, troubleshooting_smell, troubleshooting_leak,
troubleshooting_no_hot_water, troubleshooting_scale_complaint
```

**Data source**: `loadMeritalShopFacts()` in `facts.ts`. Most facts are inline string constants in `CORE_POLICY_FACTS`. Dynamic facts are loaded from markdown files in `knowledge/` directory at cold start and cached.

Inline facts include: warranty (12-month main systems, 3-month filters/UV), shipping (UPS pickup ₪25/free over ₪249; courier ₪39; self-pickup free from 2 locations), returns (14-day full refund, 15-30 day store credit, 5% cancellation fee), hours (Sun-Thu until 20:00, Fri 09:00-14:00), contact (Yaakov 054-4515652, WhatsApp 055-9661561), payment methods (credit card, PayPal, credit — no Bit/Paybox confirmed).

### 11.2 escalate_to_human

**File**: `webapp/lib/agents/core/tools/escalate-to-human.ts`  
**Used by**: policy-handler (when topic is out of scope)

**Input**:
```typescript
{
  reason: 'order_status' | 'refund' | 'damaged_goods' | 'complaint' | 'out_of_scope' | 'price_negotiation' | 'user_requested_human' | 'unresolved_after_search'
  summary: string
}
```

**Returns**: `{ escalated: true, reason, summary, owner_name: 'יעקב', owner_whatsapp: '055-9661561' }`

**Side effect**: Sets `escalated = true` in the handler result, which causes `productQA` to return `action: 'escalate'`.

### 11.3 search_products (legacy tool, used by agent-loop)

**File**: `webapp/lib/agents/core/tools/search-products.ts`  
**Used by**: `runAgent` (legacy agent-loop path) — NOT used by the specialized handlers.

Steps: Vocab rewrite → category signal inference → cosine duplicate detection → pgvector RPC → lane filter (tag + category) → Cohere rerank.  
Returns: `SearchProductsToolReturn` with status `ok | no_results | near_duplicate_of_prior`.

### 11.4 get_product_family (legacy tool, used by agent-loop)

**File**: `webapp/lib/agents/core/tools/get-product-family.ts`  
**Used by**: `runAgent` (legacy agent-loop path).

Loads `product-knowledge.json`, returns family hero_product, recommendation_menu, guides, total_products, also_compatible_with.

### 11.5 get_product_details (legacy tool)

**File**: `webapp/lib/agents/core/tools/get-product-details.ts`  
Fetches single product by SKU from Supabase. Returns full details including description (truncated to 800 chars), tags formatted.

### 11.6 get_installation_guide (legacy tool)

**File**: `webapp/lib/agents/core/tools/get-installation-guide.ts`  
Looks up by guide_id or product_family keyword (synonym map). Returns guide steps, notes, source_url, videos.

---

## 12. Supabase Schema

**File**: `webapp/lib/supabase/schema.ts`

```typescript
const TABLES = {
  products: 'merital_products',
  productEmbeddings: 'merital_product_embeddings',
  conversations: 'merital_conversations',
  messages: 'merital_messages',
  escalations: 'merital_escalations',
}
```

### merital_products (key columns used in code)

| Column | Type | Notes |
|---|---|---|
| sku | text | Primary key |
| title | text | Product name |
| short_description | text | Short blurb |
| description_plain | text | Long description, used by elaboration handler (truncated to 600 chars) |
| one_line_he | text | Used as RAG rerank text |
| category | text | Main category |
| more_categories | text[] | Additional categories |
| tags | jsonb | `Record<string, string[]>` key:value pairs from "key:value" CSV |
| retail_price | numeric | Fallback price |
| sell_price | numeric | Active price (0 = inactive/not set, falls back to retail_price) |
| stock | integer | 0 = out of stock |
| permalink_url | text | Relative URL slug (prefixed with `https://www.merital.co.il/p/`) |
| image_urls | text[] | Product images |
| is_active | boolean | Filter on all fetches |

### merital_product_embeddings

Stores Cohere embeddings for pgvector search. Referenced by the `merital_search_products` RPC function.

### merital_conversations

| Column | Type | Notes |
|---|---|---|
| id | bigint | Auto PK |
| chat_id | text | Unique identifier (WhatsApp phone or demo session) |
| channel | text | 'whatsapp' or 'demo' |
| customer_phone | text | nullable |
| customer_name | text | nullable |
| history | jsonb | `ConversationTurn[]` — rolling 20 turns |
| active_context | jsonb | Flat blob — see section 9 |
| escalated_at | timestamptz | Last escalation time |
| bot_silent_until | timestamptz | Kill switch timestamp |

### merital_messages

Append-only log. `direction`: `'incoming'` or `'outgoing_bot'`. Every turn logs one incoming + one outgoing row.

### merital_escalations

One row per escalation event. Fields: `conversation_id`, `chat_id`, `reason`, `customer_message`.

### merital_search_products RPC

PostgreSQL function accepting: `query_embedding vector(1024)`, `top_k integer`, `product_type_filter text (nullable)`.  
Returns products with `similarity` score via cosine distance.

---

## 13. Response Assembly and Constraints

### What LLM is NOT allowed to do

1. **Invent product data**: Products are always fetched from Supabase. The LLM sees only what is in the `get_shop_facts` tool output or the RAG-retrieved products list. The policy handler system prompt states: "אסור לענות מהזיכרון" (forbidden to answer from memory).

2. **Recommend specific products from the policy handler**: Policy handler ends with "רוצה שאעזור למצוא את החלק המתאים?" if the answer leads to a product recommendation.

3. **Use markdown formatting**: MERITAL_TONE prohibits headers, bold (except one key term), tables, code blocks, horizontal rules. `stripMarkdown()` post-processes policy handler output as belt-and-suspenders.

4. **Open with certain phrases**: MERITAL_TONE explicitly bans "בהחלט", "כמובן", "שמח לעזור", "לפי המדיניות שלנו".

5. **Include purchase links in first product recommendation**: `renderRecommendation` template ends with "רוצה שאשלח קישור?" — the link is only sent on affirm/link pattern in the followup handler.

6. **Make up Tami4 filter compatibility**: If `tami4_slot === 'filter_only'` and `tami4_family === 'tami4_generic'`, the decision map returns a clarifying question before any product is recommended.

7. **Answer after LLM error**: All LLM calls have try-catch. On error, the handler returns null and the caller falls through to a safer path (canned message or escalation).

### Token budgets

| Handler | Token estimate |
|---|---|
| Smalltalk | 0 |
| Escalation | 0 |
| Guide | 0 |
| Browse | 0 |
| Order (inline) | 0 |
| Product new (deterministic path) | ~500 (slot extractor only) |
| Product new (RAG fallback) | ~600 |
| Policy | ~800–1500 |
| Product followup (deterministic) | 0 |
| Continuation | ~600 |
| Clarification | ~400–600 |
| Intent classifier (LLM path) | ~400–500 |
| Legacy agent-loop (not used in main path) | ~14,500 |

### Telemetry

All LLM calls pass `experimental_telemetry` with:
- `langfuse.session.id`: `chat_id`
- `langfuse.user.id`: `customer_name ?? chat_id`
- `functionId`: `${config.id}-${handler-name}`
- `handler`: handler name
- `top_sku`, `top_score` (RAG fallback only)

OpenTelemetry spans: `withHandlerSpan('handler:name', ...)` wraps every handler. Attributes set at key decision points.

---

## 14. Known Limitations and Workarounds

### 14.1 Tami4 filter compatibility

**Limitation**: The Basic filter (O0BRQNZFRU) is only compatible with תמי 4 בייסיק. Recommending it to a Primo/Family/BubbleBar/Edge owner is a physical error.  
**Workaround**: `filter_only + tami4_generic` → clarifying question. `filter_only + known FPB family + budget tier would give Basic` → hard override to FPB. Verified by `applyTami4FamilyOverride`.

### 14.2 Hebrew word boundaries in JavaScript regex

**Limitation**: `\b` in JavaScript does not work between Hebrew characters (they are not `\w`). A word-boundary check between two Hebrew words silently fails.  
**Workaround**: All Hebrew regexes use explicit anchors `(?:^|[\s,.!?])...(? $|[\s,.!?])` or start-of-string patterns instead of `\b`.

### 14.3 LLM use_case drift in long conversations

**Limitation**: In multi-turn conversations, the LLM can read the bot's prior Hebrew output in the history and incorrectly re-classify the use_case (e.g., sees "אוסמוזה" in a bot turn and infers ro_system even though the current question is a follow-up).  
**Workaround**: `shouldSkipExtraction` gates the LLM call when an established use_case exists and the message is short (≤8 words) with no new-category keywords. History turns are labeled "Bot (context only):" to signal that bot statements are not customer confirmations.

### 14.4 Active product context drift

**Limitation**: `active_product_sku` can drift between turns if multiple products are mentioned. A customer affirming an older recommendation would confirm the wrong product.  
**Workaround**: Three-tier resolution (confirmed > candidate > linked[0]). `confirmed_product_sku` is only set after explicit affirm. Affirm price mismatch guard: if customer mentions a price in their affirm that differs >₪100 from the active product, fall through rather than confirm the wrong product.

### 14.5 "על השיש" misclassification

**Limitation**: The LLM sees "על השיש" (on the counter) and infers `pitcher_portable` because pitchers are also no-installation countertop items.  
**Workaround**: Hard override in `applyHardOverrides` — "על השיש" in a filter context → `drinking_water_filtration + renter_no_drill` (countertop plumbed unit, meri_top).

### 14.6 Continuation handler misuse in guide lanes

**Limitation**: A guide follow-up ("how long does it take?") after a guide URL can be misclassified as `product_followup` by the tiebreaker, then the continuation handler tries to interpret it in a product context.  
**Workaround**: `previousBotHadGuideOnlyResponse` detects guide-only turns and excludes them from the product_followup tiebreaker. The message falls through to the LLM which correctly re-classifies as `guide`.

### 14.7 Tami4 taste-after-filter troubleshooting

**Limitation**: A customer who replaced their filter but still has bad taste might ask about a UV lamp (next replacement part), but this is actually a troubleshooting situation — the fix is usually running water for a few minutes, not buying another part.  
**Workaround**: `isTami4TasteAfterFilter` detects this combination and redirects to the policy handler for `troubleshooting_taste` guidance.

### 14.8 No image support

**Limitation**: The bot cannot process images sent on WhatsApp.  
**Workaround**: Rule 1 in `escalation-rules.ts` intercepts any photo-request message and escalates immediately with an explanation.

### 14.9 RAG lane loss on budget follow-ups

**Limitation**: Some use_cases (e.g., `coffee_machine`) have no policy entry in the decision map — they are purely RAG-served. When a customer asks for a cheaper/pricier option, the followup handler's budget-shift path would call `runProductNewHandler` with `[budget=cheap]` which re-runs slot extraction, potentially losing the coffee machine context.  
**Workaround**: `RAG_ONLY_LANE_LABELS` map in `product-followup-handler.ts` detects these lanes and routes budget follow-ups directly to `runRagFallbackHandler` with an augmented query (`"מסנן מים למכונת קפה זול יותר"`).

### 14.10 Markdown leakage from policy handler

**Limitation**: The LLM copies bullet lists and bold formatting from `get_shop_facts` tool result data even when instructed not to, because the fact strings themselves contain markdown.  
**Workaround**: `stripMarkdown()` post-processes the policy handler output. This converts bullets to inline prose, removes headers, strips bold/italic. Both the tool-result data AND the LLM output are post-processed.

### 14.11 Single tenant only

**Limitation**: The system has a `REGISTRY` in `tenant-registry.ts` and a `StoreConfig` type suggesting multi-tenant capability, but only one entry (`'merital'`) is registered.  
**Current state**: `DEFAULT_TENANT_ID = 'merital'` is hardcoded in `product-qa.ts`. Multi-tenant routing requires adding entries to the registry and updating the routing logic.
