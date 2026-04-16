import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { RECALL_SIGNAL } from './decision/recall-constants';
import type { ConversationTurn } from './types';

export type Intent =
  | 'product_new'         // Shopping for a new system / broad product request
  | 'product_followup'    // Asking about a previously discussed product
  | 'troubleshooting'     // Problem with existing system (symptom)
  | 'guide'               // How to install / replace / DIY
  | 'browse'              // "Show me your X" / "what categories do you have"
  | 'policy'              // Warranty, shipping, returns, hours, prices of services
  | 'order'               // Order status, tracking, delivery, complaint
  | 'escalation'          // Explicit human request
  | 'greeting'            // Hello, thanks, smalltalk
  | 'fallback';           // Unclear — route through old monolithic agent

const VALID_INTENTS: Intent[] = [
  'product_new', 'product_followup', 'troubleshooting', 'guide', 'browse',
  'policy', 'order', 'escalation', 'greeting', 'fallback',
];

function resolveModel() {
  const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  const [provider, ...rest] = id.split('/');
  const model = rest.join('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown model: ${id}`);
}

// Detects if the previous bot turn was an "active" response — product
// recommendation (₪ price), guide URL, or browse link. Any of these means
// the customer is in an active conversation lane and short follow-ups should
// route through product_followup → continuation handler rather than starting
// fresh. Looks back 4 assistant turns to survive interleaved turns.
// Returns true when the bot's recent turn was ANY merital.co.il response
// (product price, guide URL, policy with product link).
function previousBotHadActiveResponse(history: ConversationTurn[]): boolean {
  let botTurnsSeen = 0;
  for (let i = history.length - 1; i >= 0 && botTurnsSeen < 4; i--) {
    if (history[i].role === 'assistant') {
      botTurnsSeen++;
      if (/₪\s?\d{2,5}/.test(history[i].content)) return true;
      if (/merital\.co\.il/.test(history[i].content)) return true;
    }
  }
  return false;
}

// Returns true ONLY when the most recent bot turn was a guide-only response:
// a /page/ URL with no ₪ price. These come exclusively from the guide handler.
// Guide follow-ups should NOT enter the product_followup tiebreaker — they
// should fall through to the LLM which re-classifies them as guide.
function previousBotHadGuideOnlyResponse(history: ConversationTurn[]): boolean {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === 'assistant') {
      const c = history[i].content;
      return /merital\.co\.il\/page\//.test(c) && !/₪\s?\d{2,5}/.test(c);
    }
  }
  return false;
}

// Topic-switch markers — if the customer mentions one of these, they're
// pivoting to a fresh category and the lane should be cleared.
const TOPIC_SWITCH = /אבנית|אוסמוזה|מיני\s*בר|RO\b|מערכת\s*חדשה|פילטר.*חדש|מים\s*נגד|דירה\s*שכורה|בלי\s*קידוח/i;

// Fast rule-based pre-filter — catches obvious cases without an LLM call.
function quickClassify(message: string, history: ConversationTurn[]): Intent | null {
  const m = message.trim();

  // Greetings / very short
  if (/^(?:שלום|היי|הי|אהלן|בוקר טוב|ערב טוב|תודה|thanks|hi|hello)[!?.\s]*$/i.test(m)) return 'greeting';

  // F4: Greeting opener + shopping/problem signal → product_new (not greeting).
  // "שלום, אני מחפש מסנן" and "שלום אנחנו רוצים לשפר את המים" are product requests.
  // Must come AFTER the pure-greeting rule so standalone greetings still route correctly.
  // Note: \b does NOT work after Hebrew characters in JS regex (Hebrew ≠ \w).
  // Use (?=\W|$) — a lookahead for non-word-char or end-of-string — instead.
  if (
    /^(?:שלום|היי|הי|אהלן|בוקר\s*טוב|ערב\s*טוב|hi|hello)(?=\W|$)/i.test(m) &&
    m.length > 15 &&
    /(?:בעיה|מחפש(?:ת)?|מחפשים|רוצה|רוצים|צריך|צריכים|יש\s*לי|יש\s*לנו|לשפר|לפתור|למצוא|לקנות|אנחנו\s*(?:רוצים|צריכים))/i.test(m)
  ) {
    return 'product_new';
  }

  // Product recall — customer references something the bot previously showed.
  // Must intercept BEFORE product_new rules because the message often contains
  // product-type words ("מערכת", "מסנן", a price) that would otherwise trigger
  // product_new and re-run the slot extractor on a pure recall request.
  // Guard: not a rejection/pivot message ("לא מתאים", "משהו אחר").
  if (
    RECALL_SIGNAL.test(m) &&
    previousBotHadActiveResponse(history) &&
    !/(?:משהו\s*אחר|לא\s*מתאים|אחרת|שונה|במקום\s*זה)/i.test(m)
  ) {
    return 'product_followup';
  }

  // Renter / no-drill constraint = product shopping with a constraint, NOT escalation.
  // Must intercept BEFORE escalation rules because constraint statements look like complaints.
  if (/אסור\s*(?:לי\s*)?(?:ל)?קדוח|לא\s*(?:מורשה|ניתן|אפשר)\s*לקדוח|(?:דירה\s*שכורה|שוכר(?:ת)?)\s*(?:ו|,|\.|\s).*(?:צריך|רוצה|מחפש|אפשר)|(?:בלי|ללא)\s*קידוח\s*(?:ו|,|\.|\s).*(?:צריך|רוצה|מחפש)/i.test(m)) {
    return 'product_new';
  }
  if (/^(?:אני\s*)?(?:שוכר|שוכרת|גר(?:ה)?\s*בשכירות)\s*(?:ו|,)?.*(?:אסור|בלי|ללא|לא\s*(?:ניתן|אפשר|מורשה))\s*(?:ל)?קדוח/i.test(m)) {
    return 'product_new';
  }

  // When the previous bot turn was the constraint clarifying question ("לדירה שכורה...?"),
  // the customer's reply is always an answer to that — route to product_new regardless
  // of phrasing, so the decision map can use the updated constraint.
  // Exception: comparison/conceptual questions ("מה ההבדל בין X ל-Y?") override this —
  // the customer is pivoting to ask about products, not answering the constraint Q.
  {
    const lastBot = history.findLast?.(t => t.role === 'assistant')?.content ?? '';
    const isConceptual = /(?:מה\s*ה?הבדל|הבדל\s*בין|מה\s*זה|ספר\s*לי|מה\s*עדיף|מה\s*יותר\s*טוב)/i.test(m);
    if (!isConceptual && /לדירה\s*שכורה\s*שאי\s*אפשר\s*לקדוח|האבנית\s*היא\s*בכל\s*הבית/i.test(lastBot)) {
      return 'product_new';
    }
  }

  // Practical comparison / "for the average person" questions — these contain "בן אדם" but
  // mean "regular person" in Hebrew (not "I want to speak with a human"). Must intercept
  // BEFORE the escalation rule so the LLM never sees them as escalation.
  if (/מה\s*ה?הבדל\s*(?:ה?מעשי|בשביל|ל)/i.test(m)) return 'policy';
  if (/(?:בן\s*אדם|אדם)\s*(?:רגיל|ממוצע|פשוט)\b/i.test(m)) return 'policy';

  // Explicit human request — \b doesn't work after Hebrew chars in default
  // JS regex (Hebrew letters aren't \w), so we use explicit anchors instead.
  // "בן אדם רגיל" (regular person) must NOT trigger escalation — only "בן אדם" as a
  // standalone request for a human agent should. Negative lookahead excludes "רגיל".
  if (/(?:^|[\s,.!?])(?:נציג|בן\s*אדם(?!\s*רגיל)|אדם\s*אמיתי|מישהו\s*אמיתי)(?:$|[\s,.!?])/i.test(m)) return 'escalation';
  if (/\b(?:real person|human|talk to (?:a )?person)\b/i.test(m)) return 'escalation';
  // Catch the common phrase "אני רוצה לדבר עם נציג/אדם" / "אפשר נציג" specifically
  if (/לדבר\s*עם\s*(?:נציג|אדם)|אפשר\s*נציג|תעביר\s*לנציג|מבקש\s*נציג/i.test(m)) return 'escalation';

  // Order/tracking
  if (/מעקב\s*הזמנה|סטטוס\s*הזמנה|איפה\s*ה(?:חבילה|הזמנה)|הזמנה\s*שלי|tracking/i.test(m)) return 'order';

  // Post-purchase: customer already bought, asking about delivery/status/receipt.
  // Must NOT route to product_new — they don't want to buy again.
  // Two conditions required: past-tense purchase verb AND delivery/status keyword.
  if (/(?:הזמנתי|קניתי|רכשתי|שילמתי|ביצעתי\s*(?:הזמנה|רכישה)|שמתי\s*הזמנה)\s*(?:כבר\s*)?(?:את\s*)?/i.test(m) &&
      /(?:מתי(?!\s*(?:קניתי|רכשתי|שילמתי|הזמנתי|לקנות|לרכוש))|איפה|סטטוס|אישור|חשבונית|קבלה|הגיע|מגיע|יגיע|נשלח|ישלח|מעקב)/i.test(m)) {
    return 'order';
  }

  // Policy / store-info keywords (warranty, returns, hours, shipping).
  // "מדיניות" alone (without a required following word) catches "מה המדיניות?"
  // and "להחזיר.*מדיניות" before the pre-LLM escalation rules can grab them.
  if (/אחריות|מדיניות|החזר\s*כספ|שעות\s*פתיחה|איך\s*ליצור\s*קשר/i.test(m)) return 'policy';
  // Cancellation/return fee questions — "כמה עולה לי בדמי ביטול?" must stay in
  // policy, not leak to product_followup just because a price ₪ appeared earlier.
  if (/(?:דמי|עמלת?)\s*ביטול|עלות\s*ביטול|דמי\s*החזרה/i.test(m)) return 'policy';

  // Shipping / delivery / self-pickup questions (all policy)
  if (/משלוח|משלוחים|שילוח|אספקה|נקודת\s*איסוף|איסוף\s*עצמי|UPS|לוקר|שליח/i.test(m)) return 'policy';

  // Technician pricing or installation cost questions
  if (/טכנאי|מתקין|התקנה|להתקין|עלות\s*התקנ|כמה.*התקנ|מחיר.*התקנ|צריך.*(?:טכנאי|מתקין)|(?:טכנאי|מתקין).*(?:ל|לה|את)/i.test(m)) {
    // Disambiguate: "התקנה עצמית" / "מדריך התקנה" → guide, not policy
    if (!/(?:עצמית|מדריך|איך\s*מתקינים|בלי\s*התקנה|ללא\s*התקנה)/i.test(m)) return 'policy';
  }

  // Maintenance / lifecycle questions — "when do I change X" / "how often"
  // These have answers in get_shop_facts({topic:'filters_and_lifecycle'})
  if (/כל\s*כמה\s*זמן|מתי\s*(?:צריך\s*)?להחליף|כמה\s*זמן.*(?:מחזיק|פילטר|מסנן|ממברנה)|תקופת\s*חיים|אורך\s*חיים/i.test(m)) return 'policy';
  // Neglected maintenance confession — "לא עשיתי אחזקה / לא עושה אחזקה"
  if (/(?:לא\s*(?:עשיתי|עושה|עשינו|עשה)\s*אחזקה|אחזקה\s*(?:מזמן|כבר|הרבה)|בלי\s*אחזקה|ללא\s*אחזקה)/i.test(m)) return 'policy';

  // Tami4 taste-after-filter intercept — MUST come BEFORE the generic taste/smell
  // → policy rules below. If a customer has Tami4 context AND mentions filter
  // replacement AND has a taste complaint, this is troubleshooting, not a generic
  // taste question. Route to product_new where isTami4TasteAfterFilter will catch
  // it and redirect to policy troubleshooting with the right context.
  {
    const hasTami4 = /(?:תמי|טמי)\s*4/i.test(m) ||
      history.some(t => /(?:תמי|טמי)\s*4/i.test(t.content));
    if (hasTami4) {
      const recentText = [m, ...history.slice(-4).map(t => t.content)].join(' ');
      const filterReplaced = /(?:החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)|אחרי\s+(?:ה?)החלפ(?:ת|ה)\s+(?:ה?)|שינוי\s+(?:ה?)|החלפה\s+(?:של\s+(?:ה?))?|עשיתי\s+החלפ(?:ת|ה)\s+(?:ה?)|הוחלף\s+(?:ה?))(?:פילטר|מסנן|סנן)/i.test(recentText);
      const tasteSmell = /(?:טעם|ריח)\s*(?:רע|לוואי|מוזר|גרוע|כלור)|(?:לא\s+)טעימ|עדיין.*(?:טעם|ריח)/i.test(recentText);
      if (filterReplaced && tasteSmell) {
        return 'product_new'; // isTami4TasteAfterFilter catches this in the handler
      }
    }
  }

  // Symptom-based troubleshooting — answers in get_shop_facts({topic:'troubleshooting_*'})
  if (/מים\s*(?:עכורים|מעוננים|חלביים)/i.test(m)) return 'policy';
  if (/ריח\s*(?:רע|כלור|ביצים|דגים|טחב)/i.test(m)) return 'policy';
  if (/טעם\s*(?:רע|לוואי|מוזר|מתכת)/i.test(m)) return 'policy';
  if (/לחץ\s*נמוך|זרם\s*חלש|מים\s*חלשים/i.test(m)) return 'policy';
  if (/(?:דולף|דולפת|נזילה|טפטוף)/i.test(m)) return 'policy';
  if (/אבנית\s*(?:בכלים|בקומקום|בדוד|בכוסות|במכונה)/i.test(m)) {
    // "מה אפשר לעשות?" / "מה לקנות?" beside the symptom = action verb → product recommendation
    if (/מה\s*אפשר|מה\s*עושים|מה\s*לעשות|איזה\s*פתרון|מה\s*מומלץ|מה\s*ממליצ|מה\s*לקנות/i.test(m)) return 'product_new';
    return 'policy';
  }

  // Conceptual / "what is X" questions answered by get_shop_facts conceptual topics
  if (/מה\s*זה\s*(?:אוסמוזה|RO|ריכוך|אבנית|UV|מינרליזטור)/i.test(m)) return 'policy';
  if (/מה\s*ההבדל\s*בין\s*(?:ריכוך|אבנית|אוסמוזה|סינון)/i.test(m)) return 'policy';
  if (/(?:איך\s*עובד|מה\s*עושה).*(?:אוסמוזה|RO|מערכת)/i.test(m)) return 'policy';

  // Tami4 model comparison — "מה ההבדל בין פרימו לפמילי" is an explanation
  // question, not a shopping request. Must come BEFORE the Tami4 product_new rule.
  if (/מה\s*ה?הבדל.*(?:פרימו|פמלי|פמילי|באבל|אדג|edge)/i.test(m)) return 'policy';
  if (/(?:פרימו|פמלי|פמילי|באבל|אדג).*(?:לבין|לעומת|מול)/i.test(m)) return 'policy';

  // Tami4 error codes — answered by get_shop_facts({topic:'tami4_error_codes'}).
  // Customers say "שגיאה 3" (without the word "קוד") — the old pattern missed that.
  if (/(?:קוד\s*)?שגיאה\s*\d+.*(?:תמי|טמי)/i.test(m)) return 'policy';
  if (/(?:תמי|טמי).*(?:קוד\s*\d|שגיאה\s*\d)/i.test(m)) return 'policy';
  if (/קוד\s*(?:שגיאה|תקלה).*(?:תמי|טמי)/i.test(m)) return 'policy';

  // Guide / how-to cues — must come BEFORE Tami4 product_new check, since
  // "איך מחליפים פילטר לתמי 4" is a guide request, not a shopping request.
  if (/(?:יש\s*)?מדריך|וידאו|איך\s*מחליפים|איך\s*מתקינים|הסבר\s*על\s*ה?התקנה/i.test(m)) return 'guide';
  // Guide meta-questions (complexity, steps, difficulty, solo feasibility).
  // These are always about HOW to do something, never about buying.
  if (/כמה\s*שלבים\s*(?:יש|זה)|קשה\s*(?:להתקין|להחליף|לעשות)|מסובך\s*(?:להתקין|להחליף)/i.test(m)) return 'guide';
  if (/(?:אפשר|יכול|אוכל)\s*(?:לעשות|להתקין|להחליף)\s*(?:את\s*זה\s*)?לבד/i.test(m)) return 'guide';
  if (/(?:לעשות|להתקין|להחליף)\s*(?:את\s*זה\s*)?(?:לבד|בעצמי)(?:\?|$)/i.test(m)) return 'guide';
  // Context-aware guide follow-ups: after a guide URL, any question about
  // duration, difficulty, or process → still guide, not product_followup.
  if (previousBotHadGuideOnlyResponse(history) && /אותו\s*דבר|אותה\s*(?:פעולה|הוראה|דרך)/i.test(m)) return 'guide';
  if (previousBotHadGuideOnlyResponse(history) && /כמה\s*זמן|קשה|מסובך|שלבים|לבד|בעצמי|צריך.*טכנאי/i.test(m)) return 'guide';

  // Generic "מה ההבדל בין הדגמים?" without any product context — when no Tami4
  // model names appear in the message AND there's no Tami4 in recent history,
  // this question is ambiguous ("models of what?"). Fall through to the LLM
  // classifier which can use the full conversation to decide.
  if (/מה\s*ה?הבדל\s*(?:בין\s*)?ה?דגמ|איזה\s*דגם\s*(?:כדאי|עדיף|מומלץ)/i.test(m)) {
    const hasTami4Ctx = /(?:תמי|טמי)\s*4/i.test(m) ||
      history.some(t => /(?:תמי|טמי)\s*4/i.test(t.content));
    if (!hasTami4Ctx) return null; // no Tami4 context → let LLM classify with full conversation
    return 'policy';
  }

  // Comparison questions mentioning brand names — MUST come BEFORE the
  // brand-name → product_new rule below, otherwise "מה ההבדל בין MicroFilter
  // לROP DOMO" hits the brand check first and incorrectly routes to product_new.
  // Exception 1: "מה ההבדל בין זה/זאת ל..." uses a pronoun referring to the active
  // product in context — that's a product_followup, not a generic policy question.
  // Exception 2: "מה ההבדל בין המערכות/הדגמים/השתיים" with definite article AND
  // an active product response in context → comparing products already shown →
  // product_followup (continuation handler knows the specific products).
  if (/מה\s*ה?הבדל\s*בין(?:יהם)?|למה\s*אחד.*יקר|מה\s*ה?הבדל\s*ב?מחיר/i.test(m)) {
    if (/מה\s*ה?הבדל\s*בין\s*(?:זה|זאת|זו)\s/i.test(m)) return null; // fall through to context-aware tiebreaker
    if (previousBotHadActiveResponse(history) && /בין(?:יהם)?\s+ה(?:מערכות|דגמים|שתיים?|שניים?)/i.test(m)) return null; // comparing active products → followup
    return 'policy';
  }

  // Fix G: "יש לי [product] + symptom" → troubleshoot, NOT buy a new one.
  // Customer already owns a product and is reporting a problem with it.
  // Must intercept BEFORE brand-name → product_new rules.
  {
    const OWNED_PRODUCT_RE = /(?:יש\s*לי|יש\s*לנו|יש\s*בבית|קניתי|רכשתי|התקנתי|מותקן\s*(?:אצלי|לי|בבית))\s+(?:[A-Za-zא-ת0-9\s\-]{2,40})/i;
    // Only specific symptoms — NOT "בעיה"/"תקלה" alone (too vague; Tami4 "יש בעיה" means "needs parts")
    // "הטעם לא משהו" / "הטעם לא טוב" are colloquial taste complaints that must match.
    const SYMPTOM_RE = /(?:מרירים|מרירות|(?:ה?)טעם\s*(?:רע|לוואי|מוזר|מתכת|לא\s*(?:משהו|טוב|מיוחד|נהדר))|ריח\s*(?:רע|לוואי|כלור|ביצים)|מטפטף|דולף|נזילה|מצפצף|זרם\s*חלש|לחץ\s*נמוך|עכור|לא\s*(?:קר|חם|מסנן|מסננת))/i;
    if (OWNED_PRODUCT_RE.test(m) && SYMPTOM_RE.test(m)) return 'policy';
  }

  // Brand-name queries — must come BEFORE browse, because "יש לכם Aquaphor
  // Morion?" starts with "יש לכם" (browse marker) but the brand mention
  // makes it a specific product question, not a category browse.
  if (/Aquaphor|אקוופור|Morion|Crystal\s*A|OSMO\s*Pro|ROP\s*DOMO|Sapir|ספיר\s*אלפא|Avnitron|אבניתון|KalyxX|Noga|Brita|MicroFilter/i.test(m)) {
    return 'product_new';
  }

  // Buying intent + specific product category → product_new, even when the
  // message also contains "מה יש לכם?" (which would otherwise fire browse).
  // Rationale: "אני רוצה מיני בר למשרד ... מה יש לכם?" is a recommendation
  // request, not a category-page browse. product_new gives a deterministic
  // grounded answer; browse falls to legacy agent if no map entry matches.
  // Must come BEFORE the browse rules.
  if (/(?:אני\s*)?(?:רוצה|מחפש|צריך(?:\s*ה)?|מחפשים|רוצים)\s+(?:מיני\s*בר|בר\s*מים|קנקן|מסנן|אוסמוזה|מערכת\s*טיהור|מערכת\s*סינון|פתרון.*מים)/i.test(m)) {
    return 'product_new';
  }

  // Store-info / location questions — "יש לכם סניף בחיפה?" starts with "יש לכם"
  // which would normally trigger the browse rule. Must intercept BEFORE browse.
  if (/(?:סניף|חנות\s*פיזית|חנות\s*ב|מיקום\s*(?:שלכם|החנות))\s*(?:ב|בחיפה|בתל|בירוש|בנתניה|ברמת|בבאר|בנת|\?)/i.test(m)) return 'policy';
  if (/(?:יש\s*לכם|אתם\s*נמצאים|אפשר\s*להגיע)\s*(?:סניף|חנות|משרד)/i.test(m)) return 'policy';
  // Payment method questions — including standalone card/bit queries
  if (/(?:אפשר|ניתן)\s*לשלם\s*(?:ב|עם|עם\s*ה|דרך)/i.test(m)) return 'policy';
  if (/אמצעי\s*תשלום|שיטות?\s*תשלום/i.test(m)) return 'policy';
  // F4: standalone "כרטיס אשראי?" / "ביט?" / "תשלומים?" queries
  if (/^(?:כרטיס\s*אשראי|ביט|פייבוקס|פייפאל|תשלומים?|העברה\s*בנקאית)\s*\??\s*$/i.test(m)) return 'policy';
  if (/(?:מקבלים|קבלתם|לוקחים)\s*(?:ביט|פייבוקס|כרטיס|פייפאל|העברה)/i.test(m)) return 'policy';

  // F3: discount / sale queries → policy (not browse) — must come BEFORE browse rules
  if (/(?:הנחה|הנחות|מבצע|מבצעים|מחיר\s*מיוחד|מחיר\s*זול|קוד\s*הנחה|קופון)/i.test(m)) return 'policy';

  // Browse / "show me your X" cues — must come BEFORE Tami4 product_new
  // check, since "תראה לי פילטרים לתמי 4" is browse, not a fresh purchase.
  // Catches: תראה / הראה / מה יש / איזה / רוצה לראות / יש לכם
  if (/(?:תראה|הראה|רוצה\s*לראות|מה\s*יש\s*לכם|איזה.*יש|אילו.*יש)/i.test(m)) return 'browse';
  if (/^(?:יש\s*לכם|מה\s*יש)/i.test(m)) return 'browse';

  // Order verbs + active product → product_followup. This catches things
  // like "תזמין לי את האוסמוזה" where the customer uses a topic keyword
  // (אוסמוזה) but is actually affirming the recommendation in-lane.
  // MUST come before the Tami4 / product_new rules.
  const ORDER_VERBS = /^(?:תזמין|הזמן|אני\s*רוצה\s*את|תן\s*לי\s*את|תשלח\s*לי\s*את)/i;
  if (previousBotHadActiveResponse(history) && ORDER_VERBS.test(m)) {
    return 'product_followup';
  }

  // Known brand-name mentions — route to product_new so the slot extractor
  // can infer the use_case from history and the decision map can take over.
  // Aquaphor Morion / Crystal / OSMO Pro are common brand-exact queries.
  if (/Aquaphor|אקוופור|Morion|Crystal\s*A|OSMO\s*Pro/i.test(m)) return 'product_new';

  // Tami4 + explicit model uncertainty → policy (calls tami4_model_identification).
  // When a customer says they don't know their model, the bot must identify
  // first before recommending any filter — recommending the wrong filter is
  // harmful. This rule MUST come before the generic Tami4 product_new rule.
  if (/(?:תמי|טמי).*(?:לא\s*יודע|לא\s*בטוח|איזה\s*דגם|מה\s*ה?דגם|איך\s*יודע|איך\s*בודק|אין\s*לי\s*מדבקה)/i.test(m)) return 'policy';
  if (/(?:לא\s*יודע|לא\s*בטוח|איזה\s*דגם|מה\s*ה?דגם|איך\s*יודע).*(?:תמי|טמי)/i.test(m)) return 'policy';

  // Tami4 model name given as a standalone answer (e.g. response to "which model?")
  // "פרימו" / "פמילי" / "באבל" / "אדג'" alone, or "יש לי פרימו" → product_new
  // so slot extractor picks up the family and continues the Tami4 replacement lane.
  if (/^(?:(?:יש\s*לי|יש\s*לנו|הדגם\s*(?:שלי|שלנו)?|אני\s*עם|זה)\s+)?(?:פרימו|primo|פמלי|פמילי|family|באבל|bubble|באבלבר|bubblebar|אדג[׳']?|edge|בייסיק|basic)\s*\??$/i.test(m.trim())) return 'product_new';

  // Tami4 replacement cues — strong product_new signal even when phrased as
  // "I have a problem" or "I already replaced X". These map cleanly to slots
  // in the decision map, so route to product_new for the deterministic path.
  // "טמי" (typo of תמי) is common and must be caught.
  if (/תמי\s*4|תמי4|טמי\s*4|טמי4|tami\s*?4/i.test(m)) return 'product_new';
  if (/סט\s*שנתי|מנורת?\s*UV|סנן\s*פחם/i.test(m)) return 'product_new';
  if (/החלפתי.*(?:מנורה|פילטר|מסנן|סנן)/i.test(m)) return 'product_new';
  if (/(?:רק|בלי)\s*(?:מנורה|פילטר|מסנן|סנן|UV)/i.test(m)) return 'product_new';

  // Price-comparison / "what's the difference between them" — route to policy
  // so tami4_model_identification (or other facts) can explain why two products
  // shown in the previous turn have different prices.
  // Exception: pronoun "זה/זאת" after "בין" means they're comparing the active
  // product to a concept → product_followup (handled by tiebreaker below).
  if (/מה\s*ה?הבדל\s*בין(?:יהם)?|למה\s*אחד.*יקר|מה\s*ה?הבדל\s*ב?מחיר/i.test(m)) {
    if (/מה\s*ה?הבדל\s*בין\s*(?:זה|זאת|זו)\s/i.test(m)) { /* fall through */ }
    else return 'policy';
  }

  // Time-based return/policy follow-ups — "ואם עברו שבועיים" / "מה קורה אחרי חודש"
  // Must come BEFORE the context-aware tiebreaker so a prior ₪ in a policy response
  // (e.g., ₪100 cancellation fee) doesn't divert a return-timing question to product_followup.
  if (/(?:ואם|מה\s*(?:קורה|זה\s*אומר|ה?דין))\s*.{0,30}(?:שבועיים|שבוע|ימים|חודש)/i.test(m)) return 'policy';
  if (/(?:עברו|עבר|אחרי)\s*.{0,20}(?:שבועיים|שבוע|ימים|חודש|שנה)/i.test(m)) return 'policy';

  // CONTEXT-AWARE TIEBREAKER (last rule before LLM fallback):
  // If the previous bot turn had an active response (product ₪ or any product/
  // policy URL), AND this is NOT a guide-only response (guide handler /page/ URL
  // with no price), AND the message is short and ambiguous → product_followup.
  // Guide follow-ups are excluded here so they fall through to the LLM which
  // correctly re-classifies them as guide intent.
  if (
    previousBotHadActiveResponse(history) &&
    !previousBotHadGuideOnlyResponse(history) &&
    m.length < 60 &&
    !TOPIC_SWITCH.test(m)
  ) {
    return 'product_followup';
  }

  return null;
}

export async function classifyIntent(
  message: string,
  recentHistory: ConversationTurn[]
): Promise<{ intent: Intent; fromLLM: boolean; latencyMs: number }> {
  const started = Date.now();

  // Try rule-based fast path first
  const quick = quickClassify(message, recentHistory);
  if (quick) {
    return { intent: quick, fromLLM: false, latencyMs: Date.now() - started };
  }

  // LLM classifier — small focused prompt
  const historyText = recentHistory.slice(-4)
    .map(t => `${t.role}: ${t.content.slice(0, 150)}`)
    .join('\n');

  const system = `Classify the customer's current message into ONE of these intents for a water filtration store WhatsApp bot:

- product_new: wants to BUY/FIND a product. Broad shopping where the answer is "buy product X" — bad-tasting water that they want a solution for ("מים לא טעימים, רוצה משהו טעים"), wanting a mini bar / RO / pitcher, "what filter for my rental?", "I want anti-scale for the whole house"
- product_followup: about a product ALREADY mentioned in recent turns (price, stock, specs, "tell me more")
- policy: ANY question that has a factual answer in our store knowledge base. Includes:
    * Store policy: warranty, returns, shipping costs, store hours, technician pricing, contact info
    * Maintenance & lifecycle: "when do I change filters", "how often", "how long does the membrane last"
    * Symptoms with a known explanation: cloudy water, bad smell, bad taste, low pressure, leaks, scale buildup in dishes/kettle ("מים עכורים", "ריח רע", "טעם לוואי", "לחץ נמוך", "דולף", "אבנית בכלים")
    * Conceptual: "what is RO", "what's the difference between softening and anti-scale", "how does osmosis work"
    * Tami4 error codes ("קוד 4 בתמי")
- guide: how to install/replace/DIY — "is there a guide", "how do I install" (asking for instructions, not for a product)
- order: order status, tracking, "where's my package", damaged delivery
- escalation: explicit "talk to a person"
- greeting: hello, thanks, smalltalk without specific ask
- product_new (fallback): unclear shopping request

CONTEXT PRIORITY (most important rule):
If the PREVIOUS BOT TURN recommended a specific product (mentioned a product name with a price like "₪399"), the customer's next turn is almost always a follow-up about that product, NOT a fresh policy question. In that case use:
- product_followup if the customer asks "send link", "what's the price", "is it in stock", "cheaper", "more expensive"
- product_new if the customer pivots to a completely different product category
- product_followup as default for short ambiguous follow-ups like "אני צריך רק את מה שנשאר", "כן", "אוקיי", "תן לי", "מה אתה ממליץ"
- DO NOT use policy in this case unless the customer is asking a clearly general question ("מה האחריות?", "כמה עולה משלוח?")

DECISION RULE for policy vs product_new — match the customer's verb:

ACTION verbs ("what do I do", "what should I buy", "which one", "I need a solution") → product_new
- "יש לי אבנית בכל הבית, מה עושים?" → product_new (solution-seeking)
- "מה צריך לקנות לבעיית אבנית?" → product_new
- "איזה מערכת מתאימה לבית שלי?" → product_new
- "מים עכורים, איזה מערכת תפתור?" → product_new
- "צריך פילטר חדש לתמי 4" → product_new

EXPLANATION verbs ("why", "what is", "how does it work", "what's the schedule") → policy
- "מים עכורים, למה זה קורה?" → policy
- "מה זה אוסמוזה?" → policy
- "כל כמה זמן צריך להחליף פילטר?" → policy (schedule question)
- "מה ההבדל בין ריכוך לאבנית?" → policy

GENERAL RULE: scale "in the house / in pipes / in the boiler" almost always means a buying intent (we sell anti-scale systems), so default to product_new. Scale "in dishes / kettle" with no action verb leans policy.

When still ambiguous after applying the above, prefer product_new — most customers texting a shop want a product.

Return ONLY the intent name, lowercase, nothing else.`;

  try {
    const { text } = await generateText({
      model: resolveModel(),
      system,
      prompt: historyText
        ? `Recent history:\n${historyText}\n\nCurrent message: ${message}`
        : `Current message: ${message}`,
    });

    const raw = text.trim().toLowerCase().replace(/[^a-z_]/g, '');
    const intent = VALID_INTENTS.includes(raw as Intent) ? (raw as Intent) : 'fallback';
    return { intent, fromLLM: true, latencyMs: Date.now() - started };
  } catch (err) {
    console.error('[intent-classifier] error:', err);
    return { intent: 'fallback', fromLLM: false, latencyMs: Date.now() - started };
  }
}
