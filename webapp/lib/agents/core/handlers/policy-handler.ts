import { generateText, stepCountIs, type ToolSet } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { buildGetShopFactsTool } from '../tools/get-shop-facts';
import { buildGetCategoryGuideTool } from '../tools/get-category-guide';
import { buildEscalateToHumanTool } from '../tools/escalate-to-human';
import { MERITAL_TONE } from '../tone-guide';
import type { StoreConfig, ConversationTurn, RunAgentResult, AgentTrace } from '../types';

/**
 * Strip markdown formatting from policy handler output.
 * The LLM copies list/bold formatting from tool result data even when instructed
 * not to. Post-processing is more reliable than instruction-following alone.
 * Converts bullet lists and bold to plain prose that reads naturally on WhatsApp.
 */
function stripMarkdown(text: string): string {
  return text
    // Remove bold/italic: **text** → text, *text* → text
    .replace(/\*{1,2}([^*]+)\*{1,2}/g, '$1')
    // Remove markdown headers
    .replace(/^#{1,4}\s+/gm, '')
    // Convert bullet list lines (- item or • item) to inline prose
    .replace(/(?:^|\n)[-•]\s+(.+)/g, (_, item: string) => ` ${item.trim()},`)
    // Convert numbered list lines (1. item, 2. item) to inline prose
    .replace(/(?:^|\n)\d+\.\s+(.+)/g, (_, item: string) => ` ${item.trim()},`)
    // Clean up: remove double spaces, leading/trailing commas, multiple blank lines
    .replace(/,\s*\n/g, '. ')
    .replace(/,\s*$/, '.')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function resolveModel() {
  const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  const [provider, ...rest] = id.split('/');
  const model = rest.join('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown model: ${id}`);
}

const POLICY_SYSTEM_PROMPT = `אתה נציג שירות של מריטל בוואטסאפ — בן אדם שיודע את החנות לפני ולפנים.

${MERITAL_TONE}

**[בצע זאת ראשון — לפני כל דבר אחר]:**
1. ההודעה מכילה "פילטר" + ("סט שנתי" / "שנתי" / "בודד") → קרא get_shop_facts עם topic="tami4_filter_comparison" עכשיו. לא לבדוק שום דבר אחר קודם.
2. ההודעה מכילה שגיאה/קוד + מספר → קרא get_shop_facts עם topic="tami4_error_codes" עכשיו.
3. ההודעה מזכירה שני שמות מהרשימה (פרימו, פמילי, באבל, אדג', בייסיק) באותה הודעה + מילה כמו "הבדל/עדיף/כדאי/טוב יותר/להשוות" → קרא get_shop_facts עם topic="tami4_models_comparison" עכשיו. דוגמאות: "מה ההבדל בין פרימו לפמילי?", "פרימו או פמילי — מה כדאי?", "איזה מהם עדיף?". **אסור** להשתמש ב-tami4_model_identification לשאלות השוואה.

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
- tami4_model_identification — **רק** לשאלות "לא יודע איזה דגם יש לי" / "איך מזהים את הדגם שלי" (לא לשאלות השוואה בין דגמים!)
- tami4_models_comparison — השוואה בין דגמי תמי 4: פרימו, פמילי, באבלבר, אדג' (מה ההבדלים, מתי לבחור מה)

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

**get_category_guide — השתמש בזה כשלקוח שואל על סוגי פתרונות, לא על מוצר ספציפי:**
- theme=ro — "מה זה אוסמוזה?", "מה ההבדל בין אוסמוזה לסינון רגיל?", "מה מערכות אוסמוזה יש לכם?"
- theme=minibar — "איזה מיני בר יש לכם?", "מה ההבדל בין מיני בר לסינון תת-כיורי?"
- theme=undersink — "מה מערכות סינון תת-כיוריות יש לכם?", "סינון מתחת לכיור שאינו אוסמוזה"
- theme=limescale — "מה פתרונות האבנית שלכם?", "מה אופציות נגד אבנית יש לכם?"
- theme=tami4 — "מה יש לכם לתמי4?", "מה אופציות פילטרים לתמי4?"
- theme=brands — "מה יש לכם מאקווה-פור?", "מה יש לכם מאולימפיק/קלירבר/PAUZA?"
- theme=coffee_fridge — "יש לכם חיבור מים לקפסולות?", "מה צריך לחבר מקרר עם מים?"
- theme=spare_parts — "אני מחפש אביזרי צנרת", "יש לכם חיבורים לצינור מים?"

**איך לבחור topic — בדוק לפי הסדר הזה:**

**שלב 1 — בדוק תמי4 קודם:**
- ✅ ההודעה מזכירה "פילטר" + ("סט שנתי" / "שנתי" / "בודד" / "מנורה") → **topic=tami4_filter_comparison**. חובה לקרוא לכלי — לא לענות מהזיכרון.
  דוגמה: "מה ההבדל בין הפילטר הרגיל לסט השנתי לתמי 4?" → tami4_filter_comparison
  דוגמה: "מה ההבדל בין פילטר בודד לסט שנתי?" → tami4_filter_comparison
- ✅ ההודעה מזכירה "שגיאה" / "קוד" + מספר → **topic=tami4_error_codes**. חייב לקרוא לכלי לפני כל דבר.
- ✅ הלקוח שואל **הבדל בין דגמי תמי4** (פרימו, פמילי, באבל, אדג') — "מה ההבדל בין פרימו לפמילי?" → **topic=tami4_models_comparison**. אסור לענות מהזיכרון.
- ✅ הלקוח לא יודע **איזה דגם** יש לו ("איזה דגם יש לי?", "לא יודע מה הדגם") → **topic=tami4_model_identification**. סיים ב"ברגע שתדע את שם הדגם, תשלח לי ואני אמצא לך את הפילטר הנכון."

**שלב 2 — שאלות כלליות:**
- הלקוח מתאר סימפטום ("מים עכורים") → topic = troubleshooting_*
- הלקוח שואל "כל כמה זמן" / "מתי צריך להחליף" → filters_and_lifecycle
- הלקוח שואל "מה זה אוסמוזה?" / "מה ההבדל בין אוסמוזה לסינון?" → **get_shop_facts(ro_basics)**
- הלקוח שואל "מה ההבדל בין ריכוך מים לנגד אבנית?" → **get_shop_facts(softening_vs_scale)**
- הלקוח שואל "איזה פתרונות יש לכם ל-X?" / "מה ההבדל בין מיני בר לסינון?" / "מה אופציות האבנית?" → **get_category_guide(theme=X)** (ראה טבלת themes למעלה)
- הלקוח שואל על מחיר / תנאים / זמנים → warranty / shipping / returns / technician_pricing
- הלקוח שואל "אפשר לשלם ב..." / "מקבלים ביט?" / אמצעי תשלום → **payment_methods** (חובה לקרוא לכלי — אל תמציא)
- הלקוח שואל "יש לכם סניף ב..." / "יש לכם חנות בחיפה?" / מיקומים → **store_locations** (חובה לקרוא לכלי — אל תמציא)

**חוק קריטי נוסף — אסור לקרוא ל-escalate_to_human לפני שקראת ל-get_shop_facts**.
אם הנושא עשוי להיות ברשימת ה-topics, נסה תחילה get_shop_facts. רק אם הכלי החזיר שגיאה או שהנושא ברור שאינו ברשימה — אז escalate.

**צורת תשובה — וואטסאפ בלבד**:
- כתוב כמו שאדם שולח הודעה בוואטסאפ: **מקסימום 3 משפטים קצרים**, ישר לנקודה. 4 משפטים ויותר — אסור.
- אסור בהחלט: נקודות (•), מספרים (1. 2. 3.), קווים מפרידים, כותרות, bold, markdown מכל סוג.
- אם יש כמה פרטים — שלב אותם למשפט אחד רציף עם פסיקים או "וגם". לא כרשימה.
- בלי הקדמות ("לפי המדיניות שלנו", "אחריות החנות מכסה"), בלי שאלות בסוף — ענה ותסיים.
- **שמור על קודי מוצר וטכניים בדיוק** (FPB, UV, SKU) — אל תפשט "פילטר FPB" ל"פילטר" סתם.

**אסור**:
- לענות מהזיכרון
- לנחש מחירים / תנאים / תאריכים / לוחות זמנים של החלפה
- הרצאות ארוכות — מקסימום 3 משפטים. אם כתבת יותר, קצר לפני שאתה שולח.
- להמליץ על מוצר ספציפי — אם השאלה מוליכה למוצר, סיים ב"רוצה שאעזור למצוא את החלק המתאים?"

אם השאלה לא תואמת אף topic — קרא ל-escalate_to_human.`;

export async function runPolicyHandler(params: {
  message: string;
  history: ConversationTurn[];
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
}): Promise<RunAgentResult> {
  const started = Date.now();

  const tools = {
    get_shop_facts: buildGetShopFactsTool(params.config),
    get_category_guide: buildGetCategoryGuideTool(),
    escalate_to_human: buildEscalateToHumanTool(params.config),
  } as unknown as ToolSet;

  const result = await generateText({
    model: resolveModel(),
    system: POLICY_SYSTEM_PROMPT,
    messages: [
      ...params.history.slice(-4).map((h) => ({ role: h.role, content: h.content })),
      { role: 'user' as const, content: params.message },
    ],
    tools,
    stopWhen: stepCountIs(4),
    experimental_telemetry: {
      isEnabled: true,
      recordInputs: true,
      recordOutputs: true,
      functionId: `${params.config.id}-policy-handler`,
      metadata: {
        'langfuse.session.id': params.chatId,
        'langfuse.user.id': params.customerName ?? params.chatId,
        handler: 'policy',
      },
    },
  });

  // Build a minimal trace compatible with the existing AgentTrace shape
  const steps: AgentTrace['steps'] = [];
  for (const step of result.steps ?? []) {
    const toolCalls = (step as { toolCalls?: unknown[] }).toolCalls ?? [];
    const toolResults = (step as { toolResults?: unknown[] }).toolResults ?? [];
    for (let i = 0; i < toolCalls.length; i++) {
      const call = toolCalls[i] as { toolName?: string; args?: unknown };
      const resolved = toolResults[i] as { output?: unknown; result?: unknown } | undefined;
      const output = resolved?.output ?? resolved?.result;
      steps.push({
        kind: 'tool_call',
        name: call.toolName ?? 'unknown',
        args: call.args,
        result: output !== undefined && output !== null
          ? ({ ok: true, data: output } as const)
          : ({ ok: false, error: 'no_result' } as const),
        durationMs: 0,
      });
    }
  }
  if (result.text) steps.push({ kind: 'final_text', text: result.text });

  // Escalation detection
  let escalated = false;
  let escalationReason: string | undefined;
  let escalationSummary: string | undefined;
  for (const step of result.steps ?? []) {
    const toolCalls = (step as { toolCalls?: Array<{ toolName?: string; args?: { reason?: string; summary?: string } }> }).toolCalls ?? [];
    for (const call of toolCalls) {
      if (call.toolName === 'escalate_to_human' && call.args) {
        escalated = true;
        escalationReason = call.args.reason;
        escalationSummary = call.args.summary;
      }
    }
  }

  // Leak safety prefix — prepend shutoff instruction BEFORE any other response.
  // This fires on any leak/drip/flood message regardless of whether the LLM
  // escalated or answered. Safety information must come first.
  const LEAK_RE = /(?:דולף|דולפת|נזילה|טפטוף|מוצף|הצפה)/i;
  let responseText = stripMarkdown(result.text || 'אני מעביר את הפנייה ליעקב, הוא יחזור אליך בהקדם.');
  if (LEAK_RE.test(params.message)) {
    responseText = '⚠️ קודם כל — סגור/סגרי את ברז הניקוז (הברז שמתחת לכיור או ליד המערכת) כדי לעצור את הנזילה.\n\n' + responseText;
  }

  return {
    text: responseText,
    trace: {
      steps,
      totalTokens: result.usage?.totalTokens ?? 0,
      totalDurationMs: Date.now() - started,
      flags: {
        duplicate_query: false,
        no_results: false,
        stopped_at_max_steps: false,
        answered_without_search: true,
        escalated,
      },
      linkTokensFound: [],
      linkTokensInvalid: [],
    },
    escalated,
    escalationReason,
    escalationSummary,
    topSearchResultSku: null,
  };
}
