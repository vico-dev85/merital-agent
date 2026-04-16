/**
 * product_followup handler — for short follow-up turns about a previously
 * recommended product. Reads the active lane from conversation context and
 * answers deterministically without burning the legacy 14.5k token budget.
 *
 * Patterns handled (in priority order):
 *   1. link request    → emit active product URL
 *   2. price ask       → return price from DB
 *   3. stock check     → return stock count
 *   4. budget shift    → re-run product_new with shifted budget tier
 *
 * Anything else returns null so the caller falls through to the legacy handler.
 */

import { createServiceClient } from '@/lib/supabase/server';
import { TABLES } from '@/lib/supabase/schema';
import { runProductNewHandler } from './product-new-handler';
import { runProductElaborationHandler } from './product-elaboration-handler';
import { runRagFallbackHandler } from './rag-fallback-handler';
import { RECALL_SIGNAL } from '../decision/recall-constants';
import type { StoreConfig, ConversationTurn, RunAgentResult, AgentTrace, AgentStep } from '../types';
import { withHandlerSpan } from '@/lib/telemetry/span';

// followupPattern is surfaced in metadata so state.ts can promote
// candidate_product_sku → confirmed_product_sku on explicit affirm.
type FollowupResult = (RunAgentResult & { productSkus?: string[]; followupPattern?: string | null }) | null;

type ProductRow = {
  sku: string;
  title: string;
  sell_price: number | null;
  retail_price: number | null;
  permalink_url: string | null;
  stock: number | null;
};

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

function priceOf(p: ProductRow): number | null {
  return p.sell_price || p.retail_price;
}

function productUrl(p: ProductRow, domain: string): string {
  if (!p.permalink_url) return '';
  const path = p.permalink_url.startsWith('page/') ? p.permalink_url : `p/${p.permalink_url}`;
  return `https://www.${domain}/${path}`;
}

// Link / "send me X" — the customer wants the URL of the active product.
// Includes pure link words (קישור / לינק / כתובת) AND demonstrative requests
// like "send me this" / "send it" which refer to the active recommendation.
// Built as alternation of clear shapes; \b doesn't work after Hebrew chars
// in default JS regex so we use explicit anchors / boundaries instead.
const LINK_REQUEST = new RegExp([
  // verb + optional pronouns + link word (Aquaphor-style)
  '(?:שלח|תשלח|תן|אפשר|תראה|רוצה|איפה|מה\\s*ה)\\s*(?:לי\\s*)?(?:את\\s*)?ה?(?:קישור|לינק|כתובת)',
  // verb + לי + filler word (שוב/עוד פעם/etc.) + link word
  // catches "תן לי שוב קישור" / "שלח לי עוד פעם את הלינק"
  '(?:שלח|תשלח|תן)\\s+לי\\s+(?:שוב|עוד\\s*פעם|גם|רק|בבקשה)\\s+(?:את\\s*)?ה?(?:קישור|לינק|כתובת)',
  // bare link word ("לינק?" / "קישור?")
  '^\\s*(?:לינק|קישור)\\s*\\??\\s*$',
  // imperative + demonstrative ("שלח לי את זה", "תשלח את זה", "שלח את זה")
  '^(?:תשלח|שלח)\\s+(?:לי\\s+)?(?:את\\s+)?(?:זה|זאת|הזה)\\s*$',
  // bare imperative ("שלח לי", "תשלח לי")
  '^(?:תשלח|שלח)\\s+לי\\s*$',
  // order verb
  '(?:תזמין|הזמן)\\s*לי',
].join('|'), 'i');
const PRICE_ASK = /^(?:כמה(?:\s*זה)?|המחיר|מחיר|כמה\s*עולה)\s*\??$|כמה\s*(?:זה|זה\s*עולה|עולה)/i;
const STOCK_CHECK = /יש\s*(?:את\s*זה\s*)?ב?מלאי|במלאי\s*\?|זמין/i;
// Budget down — including superlative shapes like "הכי זול" / "הכי פשוט"
const BUDGET_DOWN = /(?:יותר|משהו)\s*זול|זול(?:ה)?\s*יותר|הכי\s*זול|הכי\s*פשוט|זול\s*ביותר|פחות\s*יקר|לא\s*(?:כל\s*כך\s*)?יקר|לא\s+\S+\s+להגזים|לא\s*להגזים|להוזיל|(?:פשוט|טוב)?\s*וזול|זול\s*וטוב|במחיר\s*נמוך|זול\s*שאפשר/i;
const BUDGET_UP = /(?:יותר|משהו)\s*יקר|יקר\s*יותר|(?:טוב|יותר\s*טוב)\s*יותר?|יותר\s*טוב|איכותי\s*יותר|פרימיום|הכי\s*טוב/i;

// Affirm / buying intent / "I'll take it" — customer is committing to the
// active product. Must NOT re-open search or recommend something else.
// Covers both short affirmations and explicit "I'll take this" phrasing.
// "מתאים" / "זה מתאים" are affirmations ONLY when they stand alone or are
// followed by לי/לנו (and optional punctuation). "זה מתאים לדירה שכורה?" is
// a suitability question — it must NOT fire the affirm pattern.
// The lookahead (?=\s*(?:לי|לנו)?\s*[?!.]?\s*$) enforces this boundary.
//
// REMOVED from this set: "אני צריך" (too often a troubleshooting question),
// "מה עוד / מה נשאר / מה להחליף" (questions, not confirmations),
// "אז מה" (too broad — appears in troubleshooting follow-ups).
const AFFIRM = /^(?:כן|אוקיי|אוקי|ok|אישור|בטח|בסדר|סבבה|תן\s*לי|אני\s*רוצה|מתאים(?=\s*(?:לי|לנו)?\s*[?!.]?\s*$)|זה\s*מתאים(?=\s*(?:לי|לנו)?\s*[?!.]?\s*$)|זה\s*טוב|זה\s*מצוין|מושלם|תזמין|נשמע\s*טוב|אם\s*זה\s*מדויק)|(?:אני\s*לוקח|לוקח\s*(?:את\s*זה|אותו)|נלך\s*על\s*זה|יאללה(?:\s*נלך|\s*תשלח|\s*קח)?|קח\s*לי|זה\s*טוב\s*לי|אחלה\s*(?:תשלח|קח|לוקח)|טוב\s*(?:לקחתי|אני\s*לוקח))/i;

// Guard: do NOT treat a message as a purchase affirmation when it contains
// question signals. Troubleshooting questions ("מה צריך לבדוק?", "איך מחליפים?")
// must NOT fire the affirm→checkout path even if the message starts with an
// affirmative-looking word.
const AFFIRM_QUESTION_GUARD = /\?|(?:^|\s)(?:איך|למה)\b|\bלבדוק\b|(?:^|\s)מה\s+(?:צריך|אפשר|קורה|הבעיה|הסיבה)|\bצריך\s+(?:לבדוק|לשנות|לנקות|לתקן|להחליף)/i;

// Guard: do NOT treat as affirm when the message signals exit / deferral.
// "בסדר אני אחשוב ואחזור" starts with "בסדר" which matches AFFIRM —
// the exit phrase that follows reveals the real intent.
const AFFIRM_EXIT_GUARD = /אחשוב|אשקול|לא\s*עכשיו|בהמשך|אחר\s*כך|אחזור\s*אליכם|אחזור|צריך\s*לחשוב|אדבר\s*עם|לא\s*בטוח|עוד\s*לא\s*החלטתי|אני\s*אחליט|תן\s*לי\s*לחשוב|לא\s*היום/i;

// Elaboration — "tell me more" / "what's special about it" / "why this one".
// Customer wants more information about the ACTIVE product (not comparing,
// not shopping for a new one). Routes to the micro-LLM elaboration handler
// which uses only the product's DB row as context.
// F3: "מה זה?" (standalone) added — must route to elaboration, not price.
const ELABORATE = /תספר\s*לי\s*(?:עוד)?|ספר\s*לי|עוד\s*פרטים|מה\s*מיוחד|מה\s*(?:כל\s*כך\s*)?(?:טוב|יוצא\s*דופן)|למה\s*(?:דווקא|זה\s*(?:טוב|עדיף|שווה))|תרחיב|יותר\s*פרטים|מה\s*זה\s*עושה|^מה\s*זה\s*\??$|^מה\s*(?:זה|הוא|זאת)\s*(?:עושה|מתאים\s*ל)/i;

// Alternatives — "show me more options" / "something else" / "any other options".
// Customer already received a recommendation and wants to see what else is available.
// Checked AFTER budget shifts so "משהו יותר זול" hits BUDGET_DOWN first.
const ALTERNATIVES = /(?:עוד\s*)?אפשרויות(?:\s*(?:אחרות|נוספות))?|עוד\s*(?:אפשרות|אופציה)|אופציות(?:\s*(?:אחרות|נוספות))?|משהו\s*(?:אחר|שונה|נוסף)|מה\s*עוד\s*(?:יש|אפשר)|יש\s*עוד(?:\s*(?:אפשרויות|אחר))?|הראה\s*(?:לי\s*)?(?:עוד|אחר|נוספות)|לא\s*(?:בדיוק\s*)?מה\s*שחיפשתי|אלטרנטיב/i;

// Product redirect — customer affirms BUT names a DIFFERENT product type
// than what's currently active. Fall through to product_new so the decision
// map picks up the new product from the message context.
// Example: active=FPB (single filter), customer says "אני לוקח את הסט השנתי"
// → must NOT re-send FPB, should route to the annual_set SKU.
// Exported so product-qa.ts can skip the continuation handler and go straight
// to product_new when the customer names a DIFFERENT product in an affirmation.
export const AFFIRM_PRODUCT_REDIRECT = /סט\s*ה?שנתי|ערכה\s*ה?שנתית|סט\s*עם\s*מנורה|סט\s*פילטר\s*ומנורה|ערכה\s*מלאה|מנורה\s*חדשה|רק\s*מנורה|סט\s*מלא/i;

function matchPattern(message: string): 'link' | 'price' | 'stock' | 'budget_down' | 'budget_up' | 'affirm' | 'elaborate' | 'alternatives' | null {
  if (LINK_REQUEST.test(message)) return 'link';
  if (PRICE_ASK.test(message)) return 'price';
  if (STOCK_CHECK.test(message)) return 'stock';
  if (BUDGET_DOWN.test(message)) return 'budget_down';
  if (BUDGET_UP.test(message)) return 'budget_up';
  if (AFFIRM.test(message.trim()) && !AFFIRM_QUESTION_GUARD.test(message) && !AFFIRM_EXIT_GUARD.test(message)) {
    // If the affirmation names a specific different product, don't re-send
    // the active product — let product_new handle the redirect.
    if (AFFIRM_PRODUCT_REDIRECT.test(message)) return null;
    return 'affirm';
  }
  if (ELABORATE.test(message)) return 'elaborate';
  if (ALTERNATIVES.test(message)) return 'alternatives';
  return null;
}

function buildResult(text: string, steps: AgentStep[], started: number, productSkus: string[], followupPattern?: string | null): FollowupResult {
  const trace: AgentTrace = {
    steps,
    totalTokens: 0,
    totalDurationMs: Date.now() - started,
    flags: {
      duplicate_query: false,
      no_results: false,
      stopped_at_max_steps: false,
      answered_without_search: true,
      escalated: false,
    },
    linkTokensFound: [],
    linkTokensInvalid: [],
  };
  return {
    text,
    trace,
    escalated: false,
    topSearchResultSku: productSkus[0] ?? null,
    productSkus,
    followupPattern: followupPattern ?? null,
  };
}

// ── Context-aware affirm response (persona spec) ──────────────────────────────
// "מעולה! הנה הקישור להזמנה:" is explicitly bad per the persona spec.
// Build a warm, context-aware one-liner that acknowledges the customer's situation.
function buildAffirmText(product: ProductRow, activeContext: Record<string, unknown>, domain: string): string {
  const url = productUrl(product, domain);
  const constraint = activeContext.confirmed_install_constraint as string | undefined;
  const homeType = activeContext.confirmed_home_type as string | undefined;
  const useCase = activeContext.active_use_case as string | undefined;

  let prefix: string;
  if (constraint === 'renter_no_drill') {
    prefix = 'בדיוק מה שצריך לדירה שכורה.';
  } else if (homeType === 'private_house') {
    prefix = 'מצוין, מתאים לבית.';
  } else if (useCase === 'tami4_replacement') {
    prefix = 'על זה.';
  } else if (useCase === 'whole_house_scale') {
    prefix = 'מעולה, על זה.';
  } else if (useCase === 'hot_cold_water_bar') {
    prefix = 'כיף, על זה.';
  } else {
    prefix = 'מצוין.';
  }
  return `${prefix}\n${url}`;
}

// ── Product recall lookup ─────────────────────────────────────────────────────
// When the customer references a previously discussed product by description or
// price ("ה₪499 שדיברנו עליו"), find it in linked_product_skus rather than
// running the slot extractor from scratch (which can misclassify the message).
async function tryRecallProduct(
  message: string,
  linkedSkus: string[],
): Promise<{ sku: string; product: ProductRow } | null> {
  if (linkedSkus.length === 0) return null;

  // Price-anchored recall: customer named a price → find the linked product closest to it
  const priceMatch = message.match(/₪\s*(\d{3,4})|(\d{3,4})\s*₪/);
  if (priceMatch) {
    const mentioned = parseInt(priceMatch[1] ?? priceMatch[2]);
    const sb = createServiceClient();
    const { data } = await sb
      .from(TABLES.products)
      .select('sku, title, sell_price, retail_price, permalink_url, stock')
      .in('sku', linkedSkus)
      .eq('is_active', true);

    if (data && data.length > 0) {
      let best: ProductRow | null = null;
      let bestDiff = Infinity;
      for (const row of data as ProductRow[]) {
        const p = (row.sell_price || row.retail_price) as number | null;
        if (p) {
          const diff = Math.abs(p - mentioned);
          if (diff < bestDiff && diff <= 80) { bestDiff = diff; best = row; }
        }
      }
      if (best) {
        console.log(`[product-followup] recall by price: ₪${mentioned} → ${best.sku}`);
        return { sku: best.sku, product: best };
      }
    }
  }

  // No price match — return the most-recently-shown linked product
  const firstSku = linkedSkus[0];
  const product = await fetchProduct(firstSku);
  if (product) {
    console.log(`[product-followup] recall by reference → ${firstSku}`);
    return { sku: firstSku, product };
  }
  return null;
}

export async function runProductFollowupHandler(params: {
  message: string;
  history: ConversationTurn[];
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
  activeContext: Record<string, unknown>;
}): Promise<FollowupResult> {
  const pattern = matchPattern(params.message);
  if (!pattern) return null;

  return withHandlerSpan(`handler:product_followup:${pattern}`, { chatId: params.chatId, customerName: params.customerName, message: params.message }, async (span) => {
    return runFollowup(params, pattern, span);
  });
}

async function runFollowup(
  params: Parameters<typeof runProductFollowupHandler>[0],
  pattern: ReturnType<typeof matchPattern>,
  span: import('@opentelemetry/api').Span
): Promise<FollowupResult> {
  const started = Date.now();
  const steps: AgentStep[] = [];

  console.log(`[product-followup] pattern=${pattern}`);
  span.setAttribute('followup.pattern', String(pattern));
  steps.push({ kind: 'tool_call', name: 'match_followup_pattern', args: { pattern }, result: { ok: true, data: { pattern } }, durationMs: 0 });

  // Three-tier product resolution (Fix B):
  //   1. confirmed_product_sku — set only after explicit customer affirm, highest trust
  //   2. candidate_product_sku (= active_product_sku) — LLM inference, medium trust
  //   3. linkedSkus[0] — last-shown product, fallback
  const confirmedSku = typeof params.activeContext.confirmed_product_sku === 'string'
    ? params.activeContext.confirmed_product_sku : null;
  const candidateSku = typeof params.activeContext.candidate_product_sku === 'string'
    ? params.activeContext.candidate_product_sku
    : (typeof params.activeContext.active_product_sku === 'string'
      ? params.activeContext.active_product_sku : null);
  const linkedSkus = Array.isArray(params.activeContext.linked_product_skus)
    ? (params.activeContext.linked_product_skus as string[])
    : [];
  // Affirm always uses confirmed if available; other patterns use candidate/linked
  const targetSku = confirmedSku ?? candidateSku ?? linkedSkus[0] ?? null;

  // ── Budget shifts: re-run product_new with budget hint prepended ──
  // refinementMode=true: we're in an established lane, skip clarifying questions.
  if (pattern === 'budget_down' || pattern === 'budget_up') {
    const activeUseCase = typeof params.activeContext.active_use_case === 'string'
      ? params.activeContext.active_use_case
      : null;

    // If there's no established lane (no active use_case and no active product),
    // a budget-shift request has nothing concrete to refine. Fall through to the
    // continuation handler so the bot can ask what category the customer means
    // rather than jumping to a random product.
    if (!activeUseCase && !candidateSku) {
      return null;
    }

    // RAG-only lanes (use cases with no decision map policy) must stay in RAG
    // for budget follow-ups — product_new would lose the lane context.
    // Map each RAG-only use_case to a search-friendly Hebrew label.
    const RAG_ONLY_LANE_LABELS: Record<string, string> = {
      coffee_machine: 'מסנן מים למכונת קפה',
    };

    if (activeUseCase && RAG_ONLY_LANE_LABELS[activeUseCase]) {
      const budgetHint = pattern === 'budget_down'
        ? 'זול יותר, מחיר נמוך'
        : 'פרימיום, איכות גבוהה';
      const ragQuery = `${RAG_ONLY_LANE_LABELS[activeUseCase]} ${budgetHint}`;
      span.setAttribute('followup.rag_lane_budget', activeUseCase);
      const ragResult = await runRagFallbackHandler({
        message: ragQuery,
        history: params.history,
        config: params.config,
        chatId: params.chatId,
        customerName: params.customerName,
      });
      if (ragResult) {
        return { ...ragResult, productSkus: ragResult.productSkus ?? [] };
      }
      // RAG came up empty — fall through to normal product_new path
    }

    const hint = pattern === 'budget_down' ? 'budget=cheap' : 'budget=premium';
    const newResult = await runProductNewHandler({
      message: `${params.message} [${hint}]`,
      history: params.history,
      config: params.config,
      chatId: params.chatId,
      customerName: params.customerName,
      refinementMode: true,
    });

    // F1: Budget cross-category fallback for ro_system.
    // If the cheapest RO returned is the same product already shown, the customer
    // needs a cross-category alternative (M9-F2, non-RO filter, ₪499).
    if (
      pattern === 'budget_down' &&
      activeUseCase === 'ro_system' &&
      newResult.topSearchResultSku != null &&
      (newResult.topSearchResultSku === candidateSku ||
        (newResult.topSearchResultSku === 'osmo5' && candidateSku === 'osmo5'))
    ) {
      const m9 = await fetchProduct('meri3');
      if (m9) {
        const price = priceOf(m9);
        const m9Price = price ? ` ב-₪${price}` : '';
        const crossText = `האוסמוזה שהצגתי היא כבר הכי תקציבית שיש. אם מספיק סינון רגיל (לא אוסמוזה), יש גם ${m9.title}${m9Price} — 2 שלבי סינון בלי אוסמוזה.\nרגע, מביא לך קישור.`;
        const crossUrl = productUrl(m9, params.config.domain);
        steps.push({ kind: 'final_text', text: crossText });
        const crossResult = buildResult(crossText, steps, started, [m9.sku], 'budget_down_crosscategory')!;
        crossResult.followupMessages = crossUrl ? [
          { text: crossUrl, delayMs: 3000 },
          { text: 'אם יש לך עוד שאלות, אני כאן.', delayMs: 1500 },
        ] : undefined;
        return crossResult;
      }
    }

    return {
      ...newResult,
      productSkus: newResult.productSkus ?? [],
    };
  }

  // ── Alternatives: customer wants different products from the same category ──
  // Pass all SKUs shown so far so the decision map skips them.
  // refinementMode=true: already in a lane, skip clarifying questions.
  if (pattern === 'alternatives') {
    const excludeSkus = Array.from(new Set([
      ...(candidateSku ? [candidateSku] : []),
      ...linkedSkus,
    ]));
    span.setAttribute('followup.exclude_skus', excludeSkus.join(','));
    const newResult = await runProductNewHandler({
      message: params.message,
      history: params.history,
      config: params.config,
      chatId: params.chatId,
      customerName: params.customerName,
      excludeSkus,
      refinementMode: true,
    });
    return {
      ...newResult,
      productSkus: newResult.productSkus ?? [],
    };
  }

  // ── Link / price / stock / elaborate require an active product ──
  if (!targetSku) {
    return null; // No active product → fall through to legacy
  }

  const product = await fetchProduct(targetSku);
  if (!product) {
    return null;
  }

  // ── Elaboration — micro-LLM call with product as only context ──
  if (pattern === 'elaborate') {
    const elab = await runProductElaborationHandler({
      message: params.message,
      history: params.history,
      activeProductSku: targetSku,
      config: params.config,
      chatId: params.chatId,
      customerName: params.customerName,
    });
    if (elab) {
      return { ...elab, productSkus: elab.productSkus ?? [targetSku] };
    }
    return null; // elaboration failed → fall through to legacy
  }

  if (pattern === 'link' || pattern === 'affirm') {
    // ── Fix C: Recall path ────────────────────────────────────────────────
    // When the customer references a past recommendation by description or price,
    // find the right product from linked_product_skus BEFORE using the current
    // candidate (which may have drifted). Only for explicit link requests.
    if (pattern === 'link' && RECALL_SIGNAL.test(params.message)) {
      const recalled = await tryRecallProduct(params.message, linkedSkus);
      if (recalled) {
        const url = productUrl(recalled.product, params.config.domain);
        if (url) {
          const price = priceOf(recalled.product);
          const priceStr = price ? ` ב-₪${price}` : '';
          // Persona spec: briefly confirm the product, then send the link
          const text = `*${recalled.product.title}*${priceStr}\n${url}`;
          steps.push({ kind: 'final_text', text });
          return buildResult(text, steps, started, [recalled.sku], 'link_recall');
        }
      }
    }

    // ── Standard link / affirm path ───────────────────────────────────────
    const url = productUrl(product, params.config.domain);
    if (!url) return null;

    // Affirm price-mismatch guard: if the customer mentioned a specific price
    // in their message and it doesn't match the active product, the active_product
    // context is stale/corrupted and we should NOT confirm the wrong product.
    // Fall through to continuation/product_new which can re-identify the right one.
    if (pattern === 'affirm') {
      const priceInMsg = params.message.match(/(?:עולה?\s*|מחיר[:]?\s*)₪?\s*(\d{3,4})|₪\s*(\d{3,4})/i);
      if (priceInMsg) {
        const mentioned = parseInt(priceInMsg[1] ?? priceInMsg[2]);
        const actual = priceOf(product);
        if (actual && Math.abs(mentioned - actual) > 100) {
          console.log(`[product-followup] affirm price mismatch: msg=₪${mentioned}, active=₪${actual} — falling through`);
          return null;
        }
      }
    }

    // Persona spec: affirm response must be context-aware, not generic "מעולה!"
    const text = pattern === 'affirm'
      ? buildAffirmText(product, params.activeContext, params.config.domain)
      : `${product.title}\n${url}`;
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, [product.sku], pattern);
  }

  if (pattern === 'price') {
    const price = priceOf(product);
    if (!price) return null;
    // Persona spec: lead with the price, don't re-describe or push the link.
    // Customer asking price ≠ buying intent — don't attach a purchase URL.
    const text = `₪${price}.`;
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, [product.sku], 'price');
  }

  if (pattern === 'stock') {
    const stock = product.stock ?? 0;
    const text = stock > 0 ? 'כן, יש במלאי.' : `${product.title} לא זמין כרגע.`;
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, [product.sku], 'stock');
  }

  return null;
}
