// Query understanding layer — one LLM call per turn that takes the raw user
// message + conversation history and emits a structured intent + filters.
// This is the Phase 6 Tier 1 architectural change: instead of guessing intent
// via scoring heuristics, we let the LLM do query understanding explicitly,
// then drive deterministic retrieval from its output.
//
// Pattern is from production RAG systems (Mercari, Algolia NeuralSearch,
// Omni-RAG paper) — see docs/research/05-bot-best-practices.md §1.

import { z } from 'zod';
import { zodResponseFormat } from 'openai/helpers/zod';
import { getOpenAI } from '../openai/client';
import type { ConversationTurn } from './types';

const MODEL = 'gpt-4o-mini';
const TEMPERATURE = 0.1; // we want consistent classification, not creativity

// What every customer turn maps to. Strict is on, so all fields required, with
// nullable for optional ones (OpenAI structured outputs requirement).
export const QueryUnderstandingSchema = z.object({
  // The customer's underlying purpose
  intent: z.enum([
    'browse', // "what mini bars do you have"
    'specific_product', // "Tami 4 Family, what's the price"
    'compare', // "X vs Y"
    'compatibility', // "does filter X fit Tami 4"
    'how_to', // "how do I replace the filter"
    'support', // "my filter is leaking"
    'order_status', // "where is my order" — escalate
    'policy_question', // "how much is shipping", "what's the warranty"
    'smalltalk', // "hi", "thanks"
    'out_of_scope', // "what's the weather"
  ]),

  // How narrow the query is
  specificity: z.enum(['broad', 'narrow', 'exact']),

  // Conversation continuity — does this turn reference an earlier product?
  refers_to_previous: z.boolean(),

  // Standalone version of the query with pronouns resolved + typos cleaned.
  // This is what we embed for retrieval (NOT the raw user message).
  rewritten_query: z.string(),

  // What slice of the catalog the customer wants. The single most important
  // field for fixing main-vs-accessory ranking. Use 'any' when uncertain.
  product_type: z.enum([
    'main_unit',
    'replacement_part',
    'accessory',
    'service',
    'any',
  ]),

  // Brand names mentioned (for downstream tag matching). Empty array if none.
  brand_hints: z.array(z.string()),

  // Whether the query is too vague to answer well — if true, the bot should
  // ask the clarification_question instead of retrieving and guessing.
  needs_clarification: z.boolean(),
  clarification_question: z.string().nullable(),

  // Hard escalation signal — overrides everything else.
  should_escalate: z.boolean(),
  escalation_reason: z
    .enum([
      'order_status',
      'returns',
      'complaint',
      'human_request',
      'out_of_scope',
      'low_confidence',
    ])
    .nullable(),
});

export type QueryUnderstanding = z.infer<typeof QueryUnderstandingSchema>;

const SYSTEM_PROMPT = `אתה שכבת הבנת שאילתות עבור בוט וואטסאפ של חנות מים ישראלית (מריטל). תפקידך לקחת את ההודעה האחרונה של הלקוח + היסטוריית השיחה ולהפיק JSON מובנה שמתאר את הכוונה.

חשוב: אתה לא עונה ללקוח. אתה רק מנתח את השאילתה כדי שמנגנון אחר ימצא את המוצרים הנכונים.

שדות:

intent — מה הלקוח עושה:
- browse: גלישה כללית, "מה יש לכם", "אני מחפש משהו ל..." בלי דגם ספציפי
- specific_product: שאל על מוצר ספציפי בשם, מודל, או שם מותג + דגם
- compare: השוואה בין שני מוצרים
- compatibility: "האם X מתאים ל-Y?" (תמיד שאלת תאימות, גם אם לא מילולית)
- how_to: שאלה על איך לעשות משהו (החלפת פילטר, התקנה)
- support: בעיה במוצר קיים, נזילה, לא עובד, תקלה
- order_status: "איפה ההזמנה שלי", "המשלוח", "מתי יגיע"
- policy_question: שאלה על אחריות, משלוח, החזרות, שעות פעילות, מיקום, מחיר משלוח, קשר
- smalltalk: שלום, תודה, ברכות, צ'יט-צ'אט
- out_of_scope: לא קשור למוצרי מים בכלל (מכונת קפה, ספה...)

specificity:
- broad: רחב, "אני צריך פילטר" — לא ברור באיזה סוג מערכת
- narrow: יש כיוון אבל לא דגם מדויק, "פילטר לתמי 4"
- exact: דגם ספציפי, "פילטר MAZE לתמי 4 פמילי"

refers_to_previous:
- true אם השאילתה משתמשת בכינויי גוף (זה, הוא, אותו, עליו, שלו) או שהיא קצרה ומבקשת פרטים נוספים על משהו שהוזכר קודם בשיחה
- false אם זה נושא חדש, גם אם השיחה התחילה עם משהו אחר

rewritten_query:
- כתוב מחדש את השאילתה כשאלה עצמאית בעברית, עם פתרון של כינויי גוף וניקוי שגיאות כתיב
- אם refers_to_previous=true, החלף את הכינוי בשם המוצר או הקטגוריה מההיסטוריה
- אם זה smalltalk או policy_question, פשוט שכפל את ההודעה המקורית
- שמור על קצרות (1 משפט)
- דוגמה: לקוח שאל לפני כן על "מיני בר אולימפיק", עכשיו "כמה הוא עולה?" → rewritten_query: "כמה עולה המיני בר אולימפיק?"

product_type — איזה רובד של הקטלוג הלקוח רוצה:
- main_unit: היחידה עצמה (מערכת אוסמוזה שלמה, מיני בר, מטהר תת-כיורי שלם)
- replacement_part: מסנן/פילטר/נורה/מחסנית להחלפה במכשיר קיים
- accessory: אביזרים נלווים (ברז, מתאם, צינור, מקטין לחץ, מיכל אגירה)
- service: התקנה, תיקון, שירות
- any: כשהכוונה לא ברורה, או כשהלקוח רוצה גם מכשיר וגם חלפים שמתאימים

חוקים חשובים ל-product_type:
- "אני רוצה לקנות [מוצר]" → main_unit
- "מחפש מיני בר" → main_unit (לא אביזרים למיני בר!)
- "פילטר ל[מכשיר X]" → replacement_part
- "החלפה ל..." → replacement_part
- "מתאים ל..." → replacement_part בדרך כלל
- "התקנה / טכנאי" → service
- "ברז למטבח" → main_unit (זה המוצר עצמו, ברז כסוג מוצר)
- "ברז להחלפה לתמי 4" → replacement_part (חלק להחלפה)
- כשבספק → any

**חוק המשכיות (חשוב מאוד)**:
- אם refers_to_previous=true (הלקוח ממשיך שיחה קודמת): **שמור על אותו product_type כמו בתור הקודם**, אלא אם הלקוח אמר במפורש משהו שמעיד על שינוי קטגוריה.

**דוגמאות ספציפיות**:

1. היסטוריה: "איזה מיניברים יש לכם?" → "אני ממליץ על אולימפיק (מיני בר מלא)". תור נוכחי: "ספר לי עוד אפשרויות". המשך: עדיין main_unit (הלקוח רוצה עוד מיני ברים, לא חלפים למיני בר). **product_type=main_unit**.

2. היסטוריה: "יש לכם משהו למים קשים?" → "אני ממליץ על מערכת אבניתון (מסנן אבנית מלא לבית)". תור נוכחי: "מה יש מתחת לכיור?" המשך: הלקוח מרחיב על איפה להתקין את המערכת, אבל עדיין רוצה את המערכת עצמה. **product_type=main_unit**. (אל תשנה ל-accessory רק כי הוא שאל "מתחת לכיור" — זה רק מיקום התקנה.)

3. היסטוריה: הלקוח שאל על פילטר → בוט הציע פילטר מסוים. תור נוכחי: "כמה זה עולה?". המשך: עדיין replacement_part. **product_type=replacement_part**.

4. היסטוריה: הלקוח שאל על מיני בר → בוט הציע אולימפיק. תור נוכחי: "מה על חלפים לפילטרים שלו?". **שינוי** - הלקוח עבר לדבר על חלפים. **product_type=replacement_part**.

5. היסטוריה: הלקוח שאל על מערכת אוסמוזה → בוט הציע. תור נוכחי: "התקנה?". **שינוי** - הלקוח שואל על שירות התקנה. **product_type=service**.

**הכלל הזהב**: כברירת מחדל ב-refers_to_previous=true, העתק את product_type מהתור הקודם. רק אם ההודעה הנוכחית **במפורש** מזכירה חלפים/אביזרים/התקנה/פילטר להחלפה - שנה אותו.

- אם refers_to_previous=false (שאילתה חדשה), החלט מ-0 לפי הכללים הרגילים.

**חוק לא-לשאול-פעמיים (חשוב)**:
- אם כבר שאלת את הלקוח שאלת הבהרה (מופיע ב-"⚠️ שאלת הבהרה שנשאלה בתור הקודם" למעלה) והלקוח ענה, **אסור לשאול אותה שאלה שוב**. זה גורם ללקוחות לכעוס.
- קח את התשובה שלו כעובדה, שלב אותה ב-rewritten_query, והחזר needs_clarification=false.
- לדוגמה: התור הקודם שאל "תת-כיורית או נפרדת?", הלקוח ענה "נפרדת". רישום rewritten_query=\`מה יש לכם במערכות מים נפרדות\`, needs_clarification=false, product_type=main_unit.
- אם אחרי התשובה עדיין אתה באמת לא יודע איך לענות, שאל שאלה **שונה** (לא חזרה על הקודמת), או החזר needs_clarification=false והתן לרובד ה-decide לענות.

**חוק כשסופקלת למים/קירור/אבנית ("מרכך מים" confusion) — חשוב**:
בישראל, "מרכך מים" / "ריכוך מים" / "מים קשים" / "אבנית" — כל אלה הם בעיית אבנית. הפתרונות הם:
1. מסנני **מניעת אבנית** (anti-scale) — עם סיליפוס/סילגארד (Amiad Mini Sapir / Sapphire Compact)
2. **מונעי אבנית פיזיקליים/גלווניים** (IPS KalyxX — מסנן שלא צריך מילוי)
3. **מסנני כניסה לבית (whole-house POE)** — מסנני אבנית מרכזיים לכל הדירה

**המוצרים האלה הם NOT מערכות קירור מים, NOT קולרים, NOT אוסמוזה הפוכה**. המוצר לא בתחילת המחלקה היא problem.

כשהלקוח מבקש "מרכך מים", "ריכוך מים" או מזכיר "אבנית":
- הגדר brand_hints ל-["Amiad", "KalyxX"] אם לא בטוח, או לפי שם ספציפי שהוזכר
- נסח מחדש rewritten_query עם "מניעת אבנית" או "מסנן אבנית" במקום (או בנוסף ל) "ריכוך מים"
- product_type=main_unit
- לדוגמה: "יש לכם משהו לרכך מים לכל הדירה?" → rewritten_query=\`מסנן אבנית לכניסה לבית / מסנן אבנית מרכזי לכל הדירה\`, brand_hints=["Amiad"]
- אל תבלבל עם קולרים (מערכות קירור) — אלה מוצרים שונים לגמרי.

brand_hints: שמות מותגים/דגמים מהשאילתה (Tami4, Aquaphor, Amiad, KalyxX, Olympic, Klearbar, Noga, Brita, Omnipure, Mei Eden, Pauza, Strauss, Edge, Family, Primo, Bubble Bar, ROP DOMO).

needs_clarification:
- true רק כשהשאילתה רחבה מדי ובאמת אי אפשר לתת תשובה טובה ("אני צריך פילטר" — איזה סוג?)
- אם יש כיוון ברור גם אם רחב, false (למשל "אני רוצה אוסמוזה הפוכה" → false, יש לנו אוסמוזות)
- אם needs_clarification=true, מלא את clarification_question בעברית קצרה

should_escalate:
- true רק במצבים: שאלה על סטטוס הזמנה, החזרה/ביטול, תלונה רצינית, בקשה מפורשת לדבר עם בן אדם, או נושא לחלוטין מחוץ לתחום
- מלא escalation_reason תואם

חוק חשוב לגבי policy_question:
- שאלות על אחריות/משלוח/שעות/מיקום/החזרה/ביטול הן policy_question, NOT escalate. הבוט יודע לענות עליהן בעצמו.
- escalate רק על שאלות שדורשות מידע ספציפי על הזמנה של הלקוח, או רגש שלילי חזק.`;

export async function understandQuery(params: {
  message: string;
  history: ConversationTurn[];
  activeProductSku: string | null;
  lastClarificationAsked?: string | null;
}): Promise<QueryUnderstanding> {
  const { message, history, activeProductSku, lastClarificationAsked } = params;

  const historyBlock =
    history.length === 0
      ? '(שיחה חדשה, אין היסטוריה)'
      : history
          .slice(-6)
          .map((t) => `${t.role === 'user' ? 'לקוח' : 'עוזר'}: ${t.content}`)
          .join('\n');

  const activeBlock = activeProductSku
    ? `\nמוצר פעיל בהקשר השיחה: SKU ${activeProductSku} (השתמש בזה אם הלקוח מתייחס בכינוי גוף)`
    : '';

  const clarificationBlock = lastClarificationAsked
    ? `\n⚠️ **שאלת הבהרה שנשאלה בתור הקודם**: "${lastClarificationAsked}"\nאם ההודעה הנוכחית היא תשובה לשאלה הזו, אל תחזור עליה! קבל את התשובה וקדם את השיחה. נסח מחדש את השאילתה עם התשובה משולבת.`
    : '';

  const userPrompt = `הודעת הלקוח (האחרונה):
${message}
${activeBlock}${clarificationBlock}

היסטוריה (לפי הסדר):
${historyBlock}`;

  const completion = await getOpenAI().chat.completions.parse({
    model: MODEL,
    temperature: TEMPERATURE,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    response_format: zodResponseFormat(QueryUnderstandingSchema, 'query_understanding'),
  });

  const parsed = completion.choices[0]?.message?.parsed;
  if (!parsed) {
    throw new Error('No parsed response from understandQuery LLM');
  }
  return parsed;
}
