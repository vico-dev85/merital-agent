import { runAgent } from '../agents/core/agent-loop';
import { getTenantConfig } from '../agents/core/tenant-registry';
import { buildSystemPrompt } from '../agents/core/prompt-template';
import { parseLinkTokens } from '../agents/core/link-tokens';
import { createServiceClient } from '../supabase/server';
import { TABLES } from '../supabase/schema';
import type { CapabilityResult } from './types';
import type { ConversationContext } from '../conversation/state';
import type { RetrievedProduct, EscalationReason } from '../rag/types';

const CAPABILITY_NAME = 'productQA';
const DEFAULT_TENANT_ID = 'merital';

// Hebrew phrases that mean "send me the link". Must be VERB-context — user
// ASKING for a link, not just mentioning the word "link" in a sentence.
// Previous version had /לינק/ which false-triggered on feedback like
// "Why did you send a link with that message?" — that bug caused the bot to
// force-inject cards on complaint turns.
const EXPLICIT_LINK_REQUEST_PATTERNS = [
  /שלח\s*(?:לי)?\s*(?:את)?\s*ה?(?:קישור|לינק|כתובת)/,
  /תן\s*(?:לי)?\s*(?:את)?\s*ה?(?:קישור|לינק|כתובת)/,
  /איפה\s*(?:ה)?(?:קישור|לינק)/,
  /אפשר\s*(?:את)?\s*ה?(?:קישור|לינק)\s*$/,
  /תשלח.*?(?:קישור|לינק|כתובת)/,
  /תראה\s*(?:לי)?\s*(?:את)?\s*ה?(?:קישור|לינק)/,
  /^\s*לינק\s*\??\s*$/,           // "לינק?" alone
  /^\s*קישור\s*\??\s*$/,          // "קישור?" alone
  /רוצה\s+(?:את\s+)?ה?(?:קישור|לינק)/,
  /\bsend\s+(?:me\s+)?(?:the\s+)?link\b/i,
  /\bgive\s+(?:me\s+)?(?:the\s+)?link\b/i,
];

function isExplicitLinkRequest(message: string): boolean {
  return EXPLICIT_LINK_REQUEST_PATTERNS.some((p) => p.test(message));
}

// Pass A.2 Fix 3: detect complaint signals in user message. When active, inject
// a strong instruction into the system prompt telling the agent NOT to re-search
// and instead re-explain the previous recommendation. Prevents the "panic spiral"
// where a complaint triggers random re-searches that make things worse.
const COMPLAINT_PATTERNS = [
  /זה\s*לא\s*(?:מה|נכון|מתאים|טוב)/,
  /לא\s*ביקשתי/,
  /שגוי/,
  /טעות/,
  /למה\s*(?:נתת|שלחת|אמרת|זה)/,
  /לא\s*אהבתי/,
  /לא\s*מה\s*ש/,
  /שוב\s*אותו\s*דבר/,
  /שוב\s*לא/,
  /פעם\s*אחרי\s*פעם/,
  /חוזר\s*על\s*אותה/,
  /אתה\s*טועה/,
  /לא\s*זה\s*מה\s*ש/,
  /\bwrong\b/i,
  /not\s*what\s*i/i,
];

function detectComplaint(message: string): boolean {
  return COMPLAINT_PATTERNS.some((p) => p.test(message));
}

// Pass A.2 Fix 4: post-processing for common Hebrew word-order bugs.
// gpt-4o-mini repeatedly writes "איסוף נקודת" (wrong) instead of "נקודת איסוף"
// (correct) even when the prompt forbids it. Fix it deterministically in output.
function fixHebrewWordOrder(text: string): string {
  return text
    .replace(/איסוף\s*נקודת/g, 'נקודת איסוף')
    .replace(/נקודת\s*איסוף\s*UPS/g, 'נקודת איסוף UPS')
    .replace(/משלוחים\s*חינם\s*מעל/g, 'משלוח חינם בהזמנות מעל');
}

function mapEscalationReason(reason: string): EscalationReason {
  switch (reason) {
    case 'order_status': return 'order_status';
    case 'refund':
    case 'damaged_goods': return 'returns';
    case 'complaint': return 'complaint';
    case 'out_of_scope': return 'out_of_scope';
    case 'user_requested_human': return 'human_request';
    case 'unresolved_after_search':
    case 'price_negotiation':
    default:
      return 'low_confidence';
  }
}

async function fetchProductsBySkus(skus: string[]): Promise<RetrievedProduct[]> {
  if (skus.length === 0) return [];
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLES.products)
    .select('sku, title, short_description, description_plain, category, more_categories, tags, retail_price, sell_price, stock, permalink_url, image_urls')
    .in('sku', skus)
    .eq('is_active', true);

  if (error || !data) {
    console.warn('[productQA] fetchProductsBySkus error:', error);
    return [];
  }

  const bySku = new Map<string, RetrievedProduct>();
  for (const row of data) {
    bySku.set(row.sku, {
      sku: row.sku,
      title: row.title,
      short_description: row.short_description,
      description_plain: row.description_plain,
      category: row.category,
      more_categories: row.more_categories ?? [],
      tags: (row.tags as Record<string, string[]>) ?? {},
      retail_price: row.retail_price ? Number(row.retail_price) : null,
      sell_price: row.sell_price ? Number(row.sell_price) : null,
      stock: row.stock ?? null,
      permalink_url: row.permalink_url,
      image_urls: row.image_urls ?? [],
      similarity: 1.0,
    });
  }

  return skus.map((sku) => bySku.get(sku)).filter((p): p is RetrievedProduct => p !== undefined);
}

async function resolvePermalinksToSkus(permalinks: string[]): Promise<string[]> {
  if (permalinks.length === 0) return [];
  const unique = [...new Set(permalinks)];
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLES.products)
    .select('sku, permalink_url')
    .in('permalink_url', unique)
    .eq('is_active', true);
  if (error || !data) {
    console.warn('[productQA] resolvePermalinksToSkus error:', error);
    return [];
  }
  const byPermalink = new Map(data.map((r) => [r.permalink_url, r.sku]));
  return unique.map((p) => byPermalink.get(p)).filter((s): s is string => !!s);
}

export async function productQA(
  message: string,
  context: ConversationContext
): Promise<CapabilityResult> {
  const startTotal = Date.now();

  try {
    const config = getTenantConfig(DEFAULT_TENANT_ID);

    const storedActiveSku =
      typeof context.active_context.active_product_sku === 'string'
        ? context.active_context.active_product_sku
        : null;

    const storedLinkedSkus = Array.isArray(context.active_context.linked_product_skus)
      ? (context.active_context.linked_product_skus as string[])
      : [];

    // Fetch active product + all linked products with price for system prompt context
    let activeProductTitle: string | null = null;
    let activeProductPrice: number | null = null;
    const linkedProducts: Array<{ sku: string; title: string; price: number | null }> = [];
    if (storedActiveSku || storedLinkedSkus.length > 0) {
      const allNeeded = [...new Set([storedActiveSku, ...storedLinkedSkus].filter((s): s is string => !!s))];
      const fetched = await fetchProductsBySkus(allNeeded);
      const bySku = new Map(fetched.map((p) => [p.sku, p]));
      // Use || instead of ?? — sell_price=0 (which 0?? returns as 0) should
      // fall back to retail_price. Hundreds of DB rows have sell_price=0 and
      // the real price is in retail_price. Previous code hid all those prices.
      if (storedActiveSku) {
        const active = bySku.get(storedActiveSku);
        activeProductTitle = active?.title ?? null;
        activeProductPrice = (active?.sell_price || active?.retail_price) ?? null;
      }
      for (const sku of storedLinkedSkus) {
        const p = bySku.get(sku);
        if (p) {
          linkedProducts.push({
            sku: p.sku,
            title: p.title,
            price: (p.sell_price || p.retail_price) ?? null,
          });
        }
      }
    }

    let systemPrompt = buildSystemPrompt(config, {
      activeProductSku: storedActiveSku,
      activeProductTitle,
      activeProductPrice,
      linkedProductSkus: storedLinkedSkus,
      linkedProducts,
      queriesTriedThisTurn: [],
    });

    // Pass A.2 Fix 3: Dynamic panic-on-complaint injection. If the user's
    // current message contains complaint signals AND there was a previous
    // recommendation, append a high-priority instruction telling the agent
    // NOT to re-search. This prevents the "apology cascade" where the bot
    // re-searches and returns progressively worse results with each complaint.
    const userComplaining = detectComplaint(message);
    if (userComplaining && storedLinkedSkus.length > 0) {
      systemPrompt += `

---

**🚨 PANIC OVERRIDE — USER JUST COMPLAINED ABOUT YOUR PREVIOUS RECOMMENDATION 🚨**

הלקוח הביע אי-שביעות רצון מההמלצה הקודמת שלך. **אסור לך לקרוא ל-search_products בתור הזה.** חיפוש חוזר ייצור תוצאות אקראיות שיעשו את המצב גרוע יותר.

במקום זאת:
1. תסתכל על המוצרים שכבר הצגת בשיחה (מופיעים ב-current_context)
2. תשאל שאלה אחת קצרה וממוקדת כדי להבין מה הלקוח חושב שגוי: "מה בדיוק לא מתאים? המחיר, הסוג, התקנה, או משהו אחר?"
3. אם הלקוח כבר הבהיר מה הבעיה — תסביר מחדש את ההמלצה הקודמת באופן אחר, או תציע אלטרנטיבה ספציפית אחת שמתייחסת לבעיה.
4. **אסור לחזור על אותם מוצרים, אסור לצפצף "נראה שאין לי כרגע X במלאי", ואסור לחפש מוצר חדש על דעת עצמך**.

זו טעות ראינו במבחנים — הבוט עבר מ"יש האולימפי" ל"אין מיני ברים במלאי" תוך 3 תורים. זה אסור לקרות.`;
      console.log('[productQA] complaint detected — injecting panic-override');
    }

    const result = await runAgent({
      message,
      history: context.history,
      activeProductSku: storedActiveSku,
      linkedProductSkus: storedLinkedSkus,
      config,
      systemPrompt,
    });

    // Parse link tokens from agent's natural text.
    // Pass A.2 Fix 4: apply Hebrew word-order corrections BEFORE parsing, so
    // common grammar bugs ("איסוף נקודת" → "נקודת איסוף") are fixed in the
    // customer-visible text without relying on the model to self-correct.
    const correctedText = fixHebrewWordOrder(result.text);
    const { cleanedText, skus: tokenSkus, permalinks } = parseLinkTokens(correctedText);

    // Resolve any merital URLs (markdown or bare) to SKUs via DB lookup.
    // This lets newer models write natural markdown links while still attaching cards.
    const urlResolvedSkus = await resolvePermalinksToSkus(permalinks);

    // Guardrail 1: SKU validation — drop hallucinated SKUs via DB lookup
    const allSkuCandidates = [...tokenSkus, ...urlResolvedSkus];
    const validated = await fetchProductsBySkus(allSkuCandidates);
    const validSkus = validated.map((p) => p.sku);
    const droppedSkus = tokenSkus.filter((s) => !validSkus.includes(s));
    if (droppedSkus.length > 0) {
      console.warn('[productQA] dropped hallucinated SKUs:', droppedSkus);
    }

    // Guardrail 2: within-message dedup
    const uniqueSkus = [...new Set(validSkus)];
    let finalProducts = validated.filter(
      (p, i) => validated.findIndex((x) => x.sku === p.sku) === i
    );

    // Guardrail 3: strip already-linked products UNLESS user explicitly asked for a link.
    // Prevents the "bot re-links the same product every turn it gets mentioned" bug.
    // The agent's text still names the product naturally — we just don't re-render the card.
    const userAskedForLink = isExplicitLinkRequest(message);
    const strippedAlreadyLinked: string[] = [];
    if (!userAskedForLink && storedLinkedSkus.length > 0) {
      const beforeCount = finalProducts.length;
      finalProducts = finalProducts.filter((p) => {
        if (storedLinkedSkus.includes(p.sku)) {
          strippedAlreadyLinked.push(p.sku);
          return false;
        }
        return true;
      });
      const afterCount = finalProducts.length;
      if (beforeCount !== afterCount) {
        console.log(
          `[productQA] stripped ${beforeCount - afterCount} already-linked products:`,
          strippedAlreadyLinked
        );
      }
    }

    // Guardrail 4: explicit link request failsafe
    // If user explicitly asked for a link AND active product exists AND agent
    // didn't emit a token for it, force-inject the active product card.
    let forceInjected = false;
    const finalSkus = finalProducts.map((p) => p.sku);
    if (
      userAskedForLink &&
      storedActiveSku &&
      !finalSkus.includes(storedActiveSku)
    ) {
      const active = await fetchProductsBySkus([storedActiveSku]);
      if (active.length > 0) {
        finalProducts = [active[0], ...finalProducts];
        forceInjected = true;
        console.log('[productQA] force-injected link for active product on explicit request');
      }
    }

    const totalMs = Date.now() - startTotal;

    const metadata = {
      tenant: config.id,
      model: process.env.MODEL_ID ?? 'openai/gpt-4o-mini',
      agent_trace: result.trace,
      invalid_skus_dropped: droppedSkus,
      force_link_injected: forceInjected,
      stripped_already_linked: strippedAlreadyLinked,
      total_ms: totalMs,
    };

    if (result.escalated) {
      return {
        action: 'escalate',
        text: cleanedText || 'אני מעביר את הפנייה ליעקב, הוא יחזור אליך בהקדם.',
        reason: mapEscalationReason(result.escalationReason ?? 'unresolved_after_search'),
        capability: CAPABILITY_NAME,
        metadata: { ...metadata, escalation_summary: result.escalationSummary },
      };
    }

    // Provisional active product: if the agent searched successfully but didn't
    // emit a link token (e.g., asked a narrowing question), we still want to
    // remember the top search result so follow-up turns ("how much?") can recall it.
    // Only set this when finalProducts is empty — otherwise the first product
    // in finalProducts will become active_product_sku via state.ts.
    const provisionalActiveProductSku =
      finalProducts.length === 0 && result.topSearchResultSku
        ? result.topSearchResultSku
        : null;

    return {
      action: 'answer',
      text: cleanedText,
      products: finalProducts,
      provisionalActiveProductSku,
      capability: CAPABILITY_NAME,
      metadata: {
        ...metadata,
        provisional_active_product: provisionalActiveProductSku,
      },
    };
  } catch (err) {
    console.error('[productQA] error:', err);
    return {
      action: 'escalate',
      text: 'אירעה שגיאה טכנית. אני מעביר את הפנייה ליעקב.',
      reason: 'low_confidence',
      capability: CAPABILITY_NAME,
      metadata: {
        error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
      },
    };
  }
}
