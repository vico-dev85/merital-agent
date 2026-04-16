/**
 * product_followup agent — LLM-based follow-up handler.
 *
 * Replaces the deterministic regex-matching approach for conversation flow
 * decisions. The LLM receives pre-resolved product data as structured context
 * and returns a structured action output.
 *
 * Product SELECTION still goes through the decision map (deterministic via
 * runProductNewHandler on search_new). This file handles conversation judgment
 * only: what does the customer's follow-up message mean, and what should happen?
 *
 * Falls back silently to the legacy deterministic handler on any error.
 */

import { generateObject } from 'ai';
import { openai } from '@ai-sdk/openai';
import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/server';
import { TABLES } from '@/lib/supabase/schema';
import { findFamilyBySku } from '../../tenants/merital/product-knowledge-loader';
import { loadProductRelationships } from '../../tenants/merital/product-relationships-loader';
import type { StoreConfig, ConversationTurn } from '../types';

// ── Output schema ─────────────────────────────────────────────────────────────

// All fields must be in 'required' for OpenAI structured output mode.
// Use .nullable() (not .optional()) so every key appears in the JSON schema
// 'required' array while still allowing absent/null values from the LLM.
export const FollowupOutputSchema = z.object({
  action: z.enum(['send_link', 'answer', 'escalate', 'clarify', 'search_new']),
  text: z.string(),
  product_sku: z.string().nullable(),
  escalation_reason: z.string().nullable(),
  // For search_new: "budget=cheap|<use_case>" / "budget=premium|<use_case>" / "alternatives|<use_case>"
  search_query: z.string().nullable(),
  // Surfaced in metadata so state.ts can promote candidate → confirmed on affirm
  followup_pattern: z.string().nullable(),
});

export type FollowupAgentOutput = z.infer<typeof FollowupOutputSchema>;

// ── Family context ────────────────────────────────────────────────────────────

// Questions that need product family context to answer properly.
// Without context the LLM can only say "אני לא יודע" — with it, it can answer directly.
const NEEDS_FAMILY_CONTEXT_RE =
  /(?:תספר|ספר\s*לי|מה\s*מיוחד|למה\s*(?:זה|זו|זאת)\s*(?:טוב|יקר|מומלץ)|מה\s*ה?הבדל|זה\s*(?:מתאים|עובד|תואם)\s*ל|זה\s*כולל|מה\s*ה?יתרון|מה\s*ה?חיסרון|מה\s*ה?ייחוד|מה\s*קיים|האם\s*(?:זה|זו|זאת)\s*(?:מתאים|עובד|תואם)|למה\s*אחד|מה\s*ה?הבדל\s*ב?מחיר|מה\s*כולל|פרטים|מפרט)/i;

type FamilyContext = {
  family_name_he: string;
  item_distinguishing: string;
  siblings: Array<{ title: string; distinguishing: string; price_ils: number | null }>;
  disambiguation_question?: string;
  related_parts: Array<{ title: string; distinguishing?: string; role?: string }>;
  compatibility_families: string[];
};

function buildFamilyContext(sku: string): FamilyContext | null {
  try {
    const found = findFamilyBySku(sku);
    if (!found) return null;

    const { family, item } = found;
    const relationships = loadProductRelationships();
    const relFamily = relationships.get(family.family_id);

    const siblings = family.products
      .filter((p) => p.sku !== sku && p.distinguishing)
      .slice(0, 4)
      .map((p) => ({ title: p.title, distinguishing: p.distinguishing, price_ils: p.price_ils }));

    const relatedParts = [
      ...(relFamily?.replacement_parts ?? []),
      ...(relFamily?.accessories ?? []).filter((a) => a.role === 'accessory'),
    ]
      .slice(0, 5)
      .map((p) => ({ title: p.title, distinguishing: p.distinguishing, role: p.role }));

    return {
      family_name_he: family.family_name_he,
      item_distinguishing: item.distinguishing,
      siblings,
      disambiguation_question: relFamily?.disambiguation_question,
      related_parts: relatedParts,
      compatibility_families: family.compatibility_families,
    };
  } catch {
    return null;
  }
}

// ── Internal types ────────────────────────────────────────────────────────────

type ProductRow = {
  sku: string;
  title: string;
  sell_price: number | null;
  retail_price: number | null;
  permalink_url: string | null;
  stock: number | null;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

async function fetchProduct(sku: string): Promise<ProductRow | null> {
  const sb = createServiceClient();
  const { data } = await sb
    .from(TABLES.products)
    .select('sku, title, sell_price, retail_price, permalink_url, stock')
    .eq('sku', sku)
    .eq('is_active', true)
    .maybeSingle();
  return (data as ProductRow | null) ?? null;
}

function productUrl(p: ProductRow, domain: string): string {
  if (!p.permalink_url) return '';
  const path = p.permalink_url.startsWith('page/') ? p.permalink_url : `p/${p.permalink_url}`;
  return `https://www.${domain}/${path}`;
}

function priceOf(p: ProductRow): number | null {
  return p.sell_price || p.retail_price;
}

// ── System prompt ─────────────────────────────────────────────────────────────

function buildFollowupPrompt(
  config: StoreConfig,
  resolvedProduct: ProductRow | null,
  activeContext: Record<string, unknown>,
  familyContext: FamilyContext | null,
): string {
  const price = resolvedProduct ? priceOf(resolvedProduct) : null;
  const url = resolvedProduct ? productUrl(resolvedProduct, config.domain) : '';
  const stockStatus = resolvedProduct
    ? (resolvedProduct.stock === null ? 'לא ידוע' : resolvedProduct.stock > 0 ? 'יש במלאי' : 'אזל')
    : null;

  const contextLines: string[] = [];
  if (resolvedProduct) {
    contextLines.push(`מוצר פעיל: ${resolvedProduct.title} (${resolvedProduct.sku})`);
    if (price) contextLines.push(`מחיר: ₪${price}`);
    if (url) contextLines.push(`קישור: ${url}`);
    if (stockStatus) contextLines.push(`מלאי: ${stockStatus}`);
  } else {
    contextLines.push('אין מוצר פעיל בשיחה.');
  }
  if (activeContext.confirmed_install_constraint) {
    contextLines.push(`אילוץ התקנה מאושר: ${activeContext.confirmed_install_constraint}`);
  }
  if (activeContext.confirmed_home_type) {
    contextLines.push(`סוג דירה: ${activeContext.confirmed_home_type}`);
  }
  if (activeContext.active_use_case) {
    contextLines.push(`קטגוריה: ${activeContext.active_use_case}`);
  }

  // Family context section — only included when question type signals it is needed
  let familyContextBlock = '';
  if (familyContext) {
    const lines: string[] = [];
    lines.push(`<family_knowledge family="${familyContext.family_name_he}">`);
    if (familyContext.item_distinguishing) {
      lines.push(`מה מיוחד במוצר זה: ${familyContext.item_distinguishing}`);
    }
    if (familyContext.siblings.length > 0) {
      lines.push('אחים במשפחה (לשאלות השוואה):');
      for (const s of familyContext.siblings) {
        const priceStr = s.price_ils ? ` — ₪${s.price_ils}` : '';
        lines.push(`  • ${s.title}${priceStr}: ${s.distinguishing}`);
      }
    }
    if (familyContext.related_parts.length > 0) {
      lines.push('חלקים קשורים / אביזרים:');
      for (const p of familyContext.related_parts) {
        const distStr = p.distinguishing ? ` (${p.distinguishing})` : '';
        lines.push(`  • ${p.title}${distStr}`);
      }
    }
    if (familyContext.disambiguation_question) {
      lines.push(`שאלת הבהרה לשאלות עמומות: ${familyContext.disambiguation_question}`);
    }
    if (familyContext.compatibility_families.length > 0) {
      lines.push(`תואמות: ${familyContext.compatibility_families.join(', ')}`);
    }
    lines.push('</family_knowledge>');
    familyContextBlock = '\n' + lines.join('\n');
  }

  const useCase = (activeContext.active_use_case as string | undefined) ?? 'general';

  return `${config.persona.voice}

<context>
${contextLines.join('\n')}
</context>${familyContextBlock}

<task>
הלקוח שלח הודעת המשך לאחר שהמלצת על מוצר. הגב לפי הכללים:

לינק ("תשלח לינק", "שלח לי", "קישור"):
  action=send_link, text=שם המוצר + ירידת שורה + URL מהקונטקסט, followup_pattern=link, product_sku=הSKU מהקונטקסט

מחיר ("כמה עולה", "מה המחיר", "כמה זה"):
  action=answer, text="₪X." + ירידת שורה + URL מהקונטקסט, followup_pattern=price
  אסור לחפש מחדש — המחיר והURL בקונטקסט.

מלאי ("יש במלאי?", "זמין?"):
  action=answer, text="כן, יש במלאי." / "לא זמין כרגע." לפי הקונטקסט, followup_pattern=stock
  אם מלאי=לא ידוע: "אני בודק ומחזיר לך."

אישור ("אני לוקח", "סבבה", "מתאים", "אוקיי", "כן", "בסדר"):
  action=send_link, followup_pattern=affirm, product_sku=הSKU מהקונטקסט
  text = שורה קצרה מותאמת להקשר (אילוץ/דירה/קטגוריה) + ירידת שורה + URL
  דוגמה לדירה שכורה: "בדיוק מה שצריך לדירה שכורה.\n<URL>"
  דוגמה סטנדרטית: "מצוין, על זה.\n<URL>"
  אסור: "מעולה! הנה הקישור" או כל פתיח מוגזם.

סגירה ("הבנתי", "ברור", "תודה", "אוקיי תודה", "בסדר תודה", "שמעתי", "נהדר תודה", "מעולה תודה"):
  אם ההודעה היא ביטוי סגירה/אישור ללא שאלה פתוחה → action=answer, followup_pattern=closing
  text = "בסדר. אם תחליט להזמין — הקישור נשלח. ואם יש עוד שאלות, אני כאן."
  אסור: action=send_link על ביטוי סגירה. אסור: "תחזור אלי" כשהלקוח כבר אמר הבנתי/תודה.

היסוס ("אחשוב על זה", "לא בטוח", "נראה לי", "אולי", "עוד לא החלטתי", "נחשוב"):
  אם ההודעה מכילה מילת היסוס → action=answer, followup_pattern=hesitation
  text = משפט קצר ונחמד ("בסדר גמור, תחזור אלי כשתרצה.")
  אסור: action=send_link כשיש היסוס.

שאלות ישירות על המוצר ("זה מתאים ל...?", "זה ניתן ל...?", "זה כולל...?", "אפשר...?", "זה עובד...?"):
  → action=answer, followup_pattern=direct_question
  ענה בכן/לא + משפט קצר אחד.
  אסור: action=clarify על שאלה שיש לה תשובה ברורה.

**כלל קריטי — מניעת אבנית + סינון שתייה הם תמיד שני מוצרים נפרדים:**
"יש מוצר אחד שפותר גם אבנית וגם טעם/שתייה?" → action=answer, followup_pattern=direct_question
  text = "לא — אבנית (בצנרת/דוד/מכשירים) ומערכת טיהור שתייה הן שתי מערכות נפרדות. תצטרך שניים."
  אסור: לענות "כן" על שאלה כזו. M9-F2 לא פותרת אבנית. אבניתון לא פותר טעם שתייה.
  זה חוק פיזי — אין מוצר אחד שעושה את שתיהן.

"מה לקנות?" / "מה צריך לקנות?" כשיש מוצר פעיל בקונטקסט ושיחה שהובילה כאן:
  → action=send_link, followup_pattern=affirm
  text = שורה קצרה + URL מהקונטקסט (אל תחפש אלטרנטיבות — הלקוח כבר קיבל המלצה)

יקר מדי / "משהו יותר זול":
  action=search_new, search_query="budget=cheap|${useCase}", followup_pattern=budget_down

יקר יותר / "פרימיום" / "איכות גבוהה":
  action=search_new, search_query="budget=premium|${useCase}", followup_pattern=budget_up

"משהו אחר" / "עוד אפשרויות" / "אלטרנטיבות":
  action=search_new, search_query="alternatives|${useCase}", followup_pattern=alternatives

"לא מה שביקשתי" / "לא מתאים":
  הערך: האם המוצר בקונטקסט תואם את מה שהלקוח ביקש בשיחה?
  אם לא תואם → action=search_new, search_query="alternatives|${useCase}"
  אם כן תואם → action=clarify, text=שאלה ממוקדת אחת קצרה

מעבר נושא ("גם", "בנוסף", "ובעצם" + מילת קטגוריה חדשה — שתייה/אבנית/תמי/מיני בר):
  → action=search_new, search_query="use_case=<קטגוריה_החדשה>"
  אסור: לחפש אלטרנטיבות בתוך הקטגוריה הנוכחית.

"תספר לי עוד" / "מה מיוחד" / "למה זה טוב" / "מה ההבדל בין הדגמים":
  action=answer, text=משפט-שניים על המוצר.
  אם יש family_knowledge — השתמש ב"מה מיוחד במוצר זה" ו"אחים במשפחה" לענות.
  אם אין family_knowledge — אסור להמציא; כתוב "אשמח לספר עוד — מה מעניין אותך?"

שאלת תאימות ("זה מתאים ל...?", "זה עובד עם...?", "זה תואם ל...?"):
  action=answer.
  אם יש family_knowledge עם "תואמות" — ענה לפי "תואמות". אחרת: "אבדוק ואחזור אליך."

**חשוב — הנחה ≠ מחיר:**
"מחירים" / "כמה עולה" / "מה המחיר" → הלקוח שואל על המחיר (action=answer, followup_pattern=price).
הנחה/מיקוח הוא **רק** כשמופיעות מילים כמו "תוריד", "הנחה", "יותר זול", "אל תגזים".
הנחה / "יש הנחה" / "תוריד מחיר":
  action=escalate, escalation_reason=price_negotiation

תלונה / נזק / "לא עובד":
  action=escalate, escalation_reason=complaint

החזרה / זיכוי:
  action=escalate, escalation_reason=refund

"מתי יגיע?" / "כמה זמן משלוח?" / "זמן אספקה?" / "מתי מגיע?":
  action=answer, followup_pattern=delivery_time
  text = "בדרך כלל 3–5 ימי עסקים למשלוח הביתה. אפשר גם לאסוף מהסניף בפ\"ת או כפר סבא."
  אסור: action=escalate על שאלת זמן משלוח.
</task>

<rules>
- עברית בלבד
- מקסימום ${config.persona.maxResponseSentences} משפטים
- אסור להמציא מחירים, URL, מפרטים שלא בקונטקסט
- אסור לפתוח ב: ${config.persona.forbiddenOpeners.slice(0, 6).join(' / ')}
</rules>`;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function runProductFollowupAgent(params: {
  message: string;
  history: ConversationTurn[];
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
  activeContext: Record<string, unknown>;
}): Promise<FollowupAgentOutput | null> {
  // Three-tier product resolution (mirrors legacy handler)
  const confirmedSku =
    typeof params.activeContext.confirmed_product_sku === 'string'
      ? params.activeContext.confirmed_product_sku
      : null;
  const candidateSku =
    typeof params.activeContext.candidate_product_sku === 'string'
      ? params.activeContext.candidate_product_sku
      : typeof params.activeContext.active_product_sku === 'string'
        ? params.activeContext.active_product_sku
        : null;
  const linkedSkus = Array.isArray(params.activeContext.linked_product_skus)
    ? (params.activeContext.linked_product_skus as string[])
    : [];

  const targetSku = confirmedSku ?? candidateSku ?? linkedSkus[0] ?? null;

  // Pre-fetch product data before LLM call so the LLM receives grounded facts
  const resolvedProduct = targetSku ? await fetchProduct(targetSku) : null;

  // Guard: basket total — when customer asks "כמה יעלה הכל?" and multiple
  // products are in linked_product_skus, sum their prices deterministically.
  // Prevents the LLM from searching for a new product instead of totaling the basket.
  const isTotalQuery =
    /כמה\s*(?:יעלה|עולה|עלה)\s*(?:הכל|הכול|ביחד|שניהם|שניהן|כולם|הכל\s*ביחד)/i.test(params.message) ||
    /(?:סה"כ|סך\s*הכל)[^?]*(?:כמה|עולה|יעלה)/i.test(params.message) ||
    /(?:כמה|מה\s*ה?מחיר)[^?]*(?:סה"כ|ביחד|הכל)/i.test(params.message);

  if (isTotalQuery && linkedSkus.length >= 2) {
    const linkedProducts = await Promise.all(linkedSkus.slice(0, 4).map(fetchProduct));
    const valid = linkedProducts.filter((p): p is ProductRow => p !== null);
    if (valid.length >= 2) {
      const total = valid.reduce((sum, p) => sum + (priceOf(p) ?? 0), 0);
      const lines = valid.map((p) => `• ${p.title} — ₪${priceOf(p)}`).join('\n');
      return {
        action: 'answer',
        text: `${lines}\nסה"כ ביחד: ₪${total}.`,
        product_sku: null,
        escalation_reason: null,
        search_query: null,
        followup_pattern: 'basket_total',
      };
    }
  }

  // Guard: "how many products do I need?" — list the basket when 2+ are linked
  const isHowManyQuery =
    /כמה\s*מוצרים?\s*(?:צריך|אני\s*צריך|נצטרך|צריכים)/i.test(params.message) ||
    /(?:מה|אילו)\s*מוצרים?\s*(?:צריך|לקנות|יש\s*לקנות)/i.test(params.message);

  if (isHowManyQuery && linkedSkus.length >= 2) {
    const linkedProducts = await Promise.all(linkedSkus.slice(0, 4).map(fetchProduct));
    const valid = linkedProducts.filter((p): p is ProductRow => p !== null);
    if (valid.length >= 2) {
      const lines = valid.map((p) => `• ${p.title}`).join('\n');
      return {
        action: 'answer',
        text: `שניים:\n${lines}`,
        product_sku: null,
        escalation_reason: null,
        search_query: null,
        followup_pattern: 'basket_count',
      };
    }
  }

  // Guard: if no product is in context, handle specific cases before LLM call
  // to prevent "<URL>" / "₪X" placeholder leaks.
  if (!resolvedProduct) {
    // Tami4 model buy intent — Merital sells parts/accessories, NOT Tami4 units.
    // After a model-comparison answer (Primo/Family/BubbleBar), customer may ask
    // "ואיזה כדאי לקנות?" — we must NOT try to send a product link.
    const hasTami4Context =
      /(?:תמי|טמי)\s*4/i.test(params.message) ||
      params.history.slice(-6).some((t) => /(?:תמי|טמי)\s*4/i.test(t.content));
    const isDeviceBuyIntent =
      /(?:איזה|מה)\s*(?:כדאי|עדיף|מומלץ|טוב\s*יותר|לקנות|לרכוש)/i.test(params.message) ||
      /(?:לקנות|לרכוש)\s*(?:איזה|מה)/i.test(params.message);
    if (hasTami4Context && isDeviceBuyIntent) {
      return {
        action: 'answer',
        text: 'מריטל מוכרת חלפים ואביזרים לתמי4 — לא את המכשירים עצמם. לרכישת מכשיר תמי4, פנה ישירות לאתר תמי4.',
        product_sku: null,
        escalation_reason: null,
        search_query: null,
        followup_pattern: 'tami4_units_not_sold',
      };
    }

    // Generic price/link request with no active product
    const isPriceOrLink =
      /כמה\s*(זה|עולה|המחיר)|מה\s*המחיר|מחיר|קישור|לינק|שלח\s*לי|תשלח/i.test(
        params.message,
      );
    if (isPriceOrLink) {
      return {
        action: 'clarify',
        text: 'לאיזה מוצר?',
        product_sku: null,
        escalation_reason: null,
        search_query: null,
        followup_pattern: 'orphan_clarify',
      };
    }
  }

  // F7: Guard — "מחירים" is a price inquiry, NOT price negotiation.
  // The LLM occasionally confuses a bare price request with "הנחה" (discount).
  // Intercept before the LLM call and return the price directly.
  const isBarePrice = /^(?:מחיר(?:ים)?\s*\??|מה\s*ה?מחיר(?:ים)?\s*\??)$/i.test(params.message.trim());
  if (isBarePrice && resolvedProduct) {
    const price = priceOf(resolvedProduct);
    const url = productUrl(resolvedProduct, params.config.domain);
    return {
      action: 'answer',
      text: price ? `₪${price}.\n${url}` : 'על איזה מוצר?',
      product_sku: targetSku,
      escalation_reason: null,
      search_query: null,
      followup_pattern: 'price',
    };
  }

  // Enrich with family knowledge for questions that need product details.
  // Only fetched when the message signals a need — keeps the common (link/price/affirm)
  // path lean with no extra I/O.
  const familyContext =
    targetSku && NEEDS_FAMILY_CONTEXT_RE.test(params.message)
      ? buildFamilyContext(targetSku)
      : null;

  const systemPrompt = buildFollowupPrompt(
    params.config,
    resolvedProduct,
    params.activeContext,
    familyContext,
  );

  // Cap history at 6 turns to keep prompt bounded (~150 tokens)
  const recentHistory = params.history.slice(-6);

  try {
    const result = await generateObject({
      model: openai('gpt-4o-mini'),
      schema: FollowupOutputSchema,
      system: systemPrompt,
      messages: [
        ...recentHistory.map((h) => ({
          role: h.role as 'user' | 'assistant',
          content: h.content,
        })),
        { role: 'user' as const, content: params.message },
      ],
      temperature: 0.6,
    });

    const output = result.object;

    // Backfill product_sku when the LLM didn't include it but we know the target
    if (
      (output.action === 'send_link' || output.action === 'answer') &&
      !output.product_sku &&
      targetSku
    ) {
      return { ...output, product_sku: targetSku };
    }

    console.log(
      `[followup-agent] action=${output.action} pattern=${output.followup_pattern ?? 'none'} sku=${output.product_sku ?? targetSku ?? 'none'}`,
    );
    return output;
  } catch (err) {
    console.warn(
      '[followup-agent] generateObject failed — falling back to legacy handler:',
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}
