import { retrieve } from '../rag/retrieve';
import { decide } from '../rag/decide';
import { understandQuery } from '../rag/understand-query';
import { isFollowUpTurn } from '../rag/follow-up';
import type { CapabilityResult } from './types';
import type { ConversationContext } from '../conversation/state';
import type { EscalationReason, RetrievedProduct, BotDecision } from '../rag/types';

const CAPABILITY_NAME = 'productQA';

// Minimum length for a word to count as "distinctive" when scanning the LLM's reply
// for product mentions. 5+ chars is our heuristic floor — it captures brand/model
// names (אולימפיק, פנמרה, Klearbar, Aquaphor) while excluding short adjectives that
// might coincidentally appear in both the reply and an unrelated product's title.
const MIN_DISTINCTIVE_LEN = 5;

// Words too generic to be "distinctive" — they may be unique within a retrieval
// batch but appear as linguistic fillers in replies and cause false auto-attaches.
// Expanded 2026-04-11 after catching a false positive where "חינם" (free) in an
// Aquaphor product's title matched the bot's reply discussing free shipping.
const GENERIC_TITLE_WORDS = new Set([
  // Product category nouns
  'מים', 'בר', 'פילטר', 'מסנן', 'מערכת', 'סינון', 'טיהור', 'הפוכה', 'אוסמוזה',
  'סננים', 'מסננים', 'מנורת', 'מנורה', 'ממברנה', 'מחסנית', 'מחסניות', 'ברזים',
  // Product type modifiers
  'מיני', 'להחלפה', 'תואם', 'שלבים', 'אביזר', 'אביזרים', 'חלקי', 'חלפים',
  'כיורית', 'כיורי', 'בית', 'תת',
  // Sale/marketing adjectives (the original offender: "חינם")
  'חינם', 'מקורי', 'חדש', 'חדשה', 'איכותי', 'איכותית', 'מתקדם', 'מתקדמת', 'נוח',
  'נוחה', 'פשוט', 'פשוטה', 'מיוחד', 'מיוחדת', 'מבצע', 'מומלץ', 'פופולרי',
  // Generic feature words (common across many product titles)
  'קרים', 'חמים', 'פושרים', 'כולל', 'כולל', 'ללא', 'עם', 'של', 'ל',
  'סט', 'ערכת', 'ערכה', 'זוג', 'שני', 'שניים', 'שלוש', 'שלושה', 'ארבע', 'ארבעה',
  'התקנה', 'החלפה', 'החלפת',
  // Numbers that commonly appear as model suffixes but aren't distinctive alone
  '500', '1000', '200', '100', '250', '150', '300',
]);

// Extract "distinctive" words from a product title — words that are long enough,
// aren't in the generic stopword list, and appear in ONLY this product's title
// within the current retrieval batch.
function findDistinctiveWords(
  target: RetrievedProduct,
  allRetrieved: RetrievedProduct[]
): string[] {
  const tokenize = (s: string) =>
    s
      .split(/[\s\-\/():,.]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= MIN_DISTINCTIVE_LEN && !GENERIC_TITLE_WORDS.has(w));

  const targetWords = tokenize(target.title);
  const otherWords = new Set<string>();
  for (const p of allRetrieved) {
    if (p.sku === target.sku) continue;
    for (const w of tokenize(p.title)) otherWords.add(w.toLowerCase());
  }
  return targetWords.filter((w) => !otherWords.has(w.toLowerCase()));
}

// Scan the LLM's Hebrew reply for distinctive words of retrieved products.
// If a distinctive word appears in the reply but its SKU isn't in product_skus,
// auto-attach the SKU. Fixes the recurring "LLM mentions a product but returns
// empty product_skus" bug in a deterministic, prompt-independent way.
function autoAttachMentionedProducts(
  replyText: string,
  retrieved: RetrievedProduct[],
  currentSkus: string[],
  alreadyLinked: string[]
): { result: string[]; added: string[] } {
  const lowerReply = replyText.toLowerCase();
  const result = [...currentSkus];
  const resultSet = new Set(currentSkus);
  const added: string[] = [];

  for (const product of retrieved) {
    if (resultSet.has(product.sku)) continue;
    if (alreadyLinked.includes(product.sku)) continue;

    const distinctive = findDistinctiveWords(product, retrieved);
    for (const word of distinctive) {
      if (lowerReply.includes(word.toLowerCase())) {
        result.push(product.sku);
        resultSet.add(product.sku);
        added.push(product.sku);
        break;
      }
    }
    if (result.length >= 3) break; // cap auto-attach at 3 products
  }
  return { result, added };
}

// Detect when the customer explicitly asks for a link / URL / reference.
// When true, if the LLM forgot to attach any product, we force-attach the top retrieval
// result so the customer actually gets what they asked for.
const LINK_REQUEST_RE =
  /(קישור|לינק|הכתובת|URL|\blink\b|תשלח(?:ה)? (?:לי )?(?:את )?ה?(?:כתובת|לינק|קישור)|אפשר לראות|תן (?:לי )?את ה(?:כתובת|לינק|קישור)|תל לי קישור|שלח (?:לי )?(?:את )?ה?(?:כתובת|לינק|קישור))/i;

function isExplicitLinkRequest(message: string): boolean {
  return LINK_REQUEST_RE.test(message);
}

// Jaccard-ish similarity between two short strings (like clarification questions).
// Used to detect when the decide layer is about to re-ask the same question we
// just asked the customer — a loop that frustrates users fast.
function clarificationTooSimilar(a: string, b: string): boolean {
  if (!a || !b) return false;
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[?!.,،؟:;"'״׳()\[\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return true;
  if (na.length < 5 || nb.length < 5) return false;
  const wordsA = new Set(na.split(/\s+/).filter((w) => w.length >= 2));
  const wordsB = new Set(nb.split(/\s+/).filter((w) => w.length >= 2));
  if (wordsA.size === 0 || wordsB.size === 0) return false;
  const intersection = [...wordsA].filter((w) => wordsB.has(w)).length;
  const union = new Set([...wordsA, ...wordsB]).size;
  return intersection / union > 0.55; // >55% word overlap = same question
}

// Full debug trace captured per turn and persisted to merital_messages.metadata.debug
// so we can later analyze what the LLM originally produced vs what post-processing
// did to it, how long each step took, and whether any errors were caught.
interface DebugTrace {
  timings_ms: {
    understand?: number;
    retrieve?: number;
    decide?: number;
    total?: number;
  };
  raw_llm_decision: BotDecision | null;
  post_processing: {
    auto_attached: string[];
    link_request_detected: boolean;
    link_request_force_attached: string[];
    stripped_already_linked: string[];
    final_skus: string[];
    changed_from_raw: boolean;
  };
  error: string | null;
}

// The main "brain" capability. Uses an LLM query understanding step
// (Phase 6 Tier 1) before retrieval, so the LLM emits structured intent +
// product_type + rewritten_query, and retrieval runs on that cleaned query
// with the product_type as a hard filter.
export async function productQA(
  message: string,
  context: ConversationContext
): Promise<CapabilityResult> {
  const startTotal = Date.now();
  const debug: DebugTrace = {
    timings_ms: {},
    raw_llm_decision: null,
    post_processing: {
      auto_attached: [],
      link_request_detected: false,
      link_request_force_attached: [],
      stripped_already_linked: [],
      final_skus: [],
      changed_from_raw: false,
    },
    error: null,
  };

  try {
    const storedActiveSku =
      typeof context.active_context.active_product_sku === 'string'
        ? context.active_context.active_product_sku
        : null;

    const alreadyLinkedSkus = Array.isArray(context.active_context.linked_product_skus)
      ? (context.active_context.linked_product_skus as string[])
      : [];

    const lastClarificationAsked =
      typeof context.active_context.last_clarification_asked === 'string'
        ? context.active_context.last_clarification_asked
        : null;

    // Step 1: understand the query — what does the customer actually want?
    const t1 = Date.now();
    const understanding = await understandQuery({
      message,
      history: context.history,
      activeProductSku: storedActiveSku,
      lastClarificationAsked,
    });
    debug.timings_ms.understand = Date.now() - t1;

    // Step 2: short-circuit on definitive signals from understanding
    if (understanding.should_escalate) {
      debug.timings_ms.total = Date.now() - startTotal;
      return {
        action: 'escalate',
        text: 'אני מעביר את הפנייה לבעל החנות, הוא יחזור אליך בהקדם.',
        reason: (understanding.escalation_reason ?? 'low_confidence') as EscalationReason,
        capability: CAPABILITY_NAME,
        metadata: { understanding, debug },
      };
    }

    if (understanding.needs_clarification && understanding.clarification_question) {
      debug.timings_ms.total = Date.now() - startTotal;
      return {
        action: 'clarify',
        text: understanding.clarification_question,
        capability: CAPABILITY_NAME,
        metadata: { understanding, debug },
      };
    }

    // Step 3: pinning policy
    // - If understanding says refers_to_previous AND we have an active product, pin it
    // - Fallback: the old isFollowUpTurn heuristic still pins on pronouns/short turns
    const isFollowUp = understanding.refers_to_previous || isFollowUpTurn(message);
    const activeSku = isFollowUp ? storedActiveSku : null;

    // Step 4: retrieve using the rewritten query + product_type hard filter
    const t2 = Date.now();
    const retrieval = await retrieve(understanding.rewritten_query, {
      pinnedSku: activeSku,
      productType: understanding.product_type,
    });
    debug.timings_ms.retrieve = Date.now() - t2;

    // Step 5: decide — LLM picks one of answer / clarify / escalate from candidates
    const t3 = Date.now();
    let rawDecision = await decide({
      message,
      history: context.history,
      products: retrieval.products,
      activeProductSku: activeSku,
      alreadyLinkedSkus,
    });

    // Step 5.5: clarify-loop detection.
    // If the decide layer wants to ask a clarification that's essentially the
    // same as one we just asked in the previous turn, re-call decide in
    // force-answer mode so the bot commits to an answer instead of looping.
    if (
      rawDecision.action === 'clarify' &&
      lastClarificationAsked &&
      clarificationTooSimilar(rawDecision.question_hebrew, lastClarificationAsked)
    ) {
      console.log('[productQA] clarify loop detected — forcing answer');
      rawDecision = await decide({
        message,
        history: context.history,
        products: retrieval.products,
        activeProductSku: activeSku,
        alreadyLinkedSkus,
        forceAnswer: true,
        previousClarification: lastClarificationAsked,
      });
    }

    debug.timings_ms.decide = Date.now() - t3;
    debug.raw_llm_decision = rawDecision;

    // Step 6: deterministic post-processing on the LLM's decision.
    //
    // We enforce THREE rules in code because the LLM keeps violating them in prompt:
    //   (a) Auto-attach — if the reply mentions a retrieved product by its distinctive
    //       title word, auto-add that SKU to product_skus.
    //   (b) Link-request guarantee — if the customer explicitly asked for a link and
    //       we still have no SKUs, force-attach the top retrieval result.
    //   (c) Already-linked strip — don't re-attach products the customer saw this chat.
    let decision = rawDecision;

    if (rawDecision.action === 'answer') {
      // (0) validate product_skus against retrieval — drop any SKU the LLM
      // emitted that isn't actually in the retrieved candidate set. Catches the
      // "LLM put the product TITLE in the SKU field" hallucination class.
      const retrievedSkuSet = new Set(retrieval.products.map((p) => p.sku));
      const validatedSkus = rawDecision.product_skus.filter((s) =>
        retrievedSkuSet.has(s)
      );
      if (validatedSkus.length !== rawDecision.product_skus.length) {
        const dropped = rawDecision.product_skus.filter((s) => !retrievedSkuSet.has(s));
        console.log(`[productQA] dropped invalid SKUs not in retrieval: ${dropped.join(', ')}`);
        rawDecision = { ...rawDecision, product_skus: validatedSkus };
      }

      // (a) auto-attach mentioned products
      const autoRes = autoAttachMentionedProducts(
        rawDecision.reply_hebrew,
        retrieval.products,
        rawDecision.product_skus,
        alreadyLinkedSkus
      );
      debug.post_processing.auto_attached = autoRes.added;
      let finalSkus = autoRes.result;

      // (b) link-request safety net.
      // If the customer EXPLICITLY asked for a link, we force-attach a product
      // even if it's in alreadyLinkedSkus. The whole point of the "strip
      // already-linked" rule is to prevent unprompted spam — explicit requests
      // are not spam.
      //
      // Priority: active product (if any) > top retrieval result.
      const linkRequested = isExplicitLinkRequest(message);
      debug.post_processing.link_request_detected = linkRequested;
      const forcedByLinkRequest = new Set<string>();
      if (linkRequested) {
        let skuToLink: string | null = null;
        if (storedActiveSku && retrieval.products.some((p) => p.sku === storedActiveSku)) {
          skuToLink = storedActiveSku;
        } else if (retrieval.products.length > 0) {
          skuToLink = retrieval.products[0].sku;
        }
        if (skuToLink) {
          if (!finalSkus.includes(skuToLink)) finalSkus = [skuToLink, ...finalSkus];
          forcedByLinkRequest.add(skuToLink);
          debug.post_processing.link_request_force_attached = [skuToLink];
        }
      }

      // (c) strip already-linked SKUs — but NOT ones that were just force-attached
      // because the customer explicitly asked for them
      if (alreadyLinkedSkus.length > 0) {
        const before = finalSkus;
        finalSkus = finalSkus.filter(
          (sku) => forcedByLinkRequest.has(sku) || !alreadyLinkedSkus.includes(sku)
        );
        debug.post_processing.stripped_already_linked = before.filter((s) =>
          !finalSkus.includes(s)
        );
      }

      debug.post_processing.final_skus = finalSkus;
      debug.post_processing.changed_from_raw =
        finalSkus.length !== rawDecision.product_skus.length ||
        finalSkus.some((s, i) => s !== rawDecision.product_skus[i]);

      if (debug.post_processing.changed_from_raw) {
        decision = {
          ...rawDecision,
          product_skus: finalSkus,
        };
      }
    }

    debug.timings_ms.total = Date.now() - startTotal;

    const metadata = {
      understanding,
      retrieved_count: retrieval.products.length,
      retrieved_skus: retrieval.products.map((p) => p.sku),
      retrieved_titles: retrieval.products.map((p) => p.title),
      retrieved_scores: retrieval.products.map((p) => Number(p.similarity.toFixed(3))),
      tag_filter: retrieval.tagFilter,
      query_tokens: retrieval.queryTokens,
      pinned_sku: retrieval.pinnedSku,
      debug,
    };

    if (decision.action === 'answer') {
      const selected = retrieval.products.filter((p) =>
        decision.product_skus.includes(p.sku)
      );
      return {
        action: 'answer',
        text: decision.reply_hebrew,
        products: selected,
        capability: CAPABILITY_NAME,
        metadata,
      };
    }

    if (decision.action === 'clarify') {
      return {
        action: 'clarify',
        text: decision.question_hebrew,
        capability: CAPABILITY_NAME,
        metadata,
      };
    }

    return {
      action: 'escalate',
      text: decision.message_hebrew,
      reason: decision.reason,
      capability: CAPABILITY_NAME,
      metadata,
    };
  } catch (err) {
    debug.error = err instanceof Error ? `${err.name}: ${err.message}\n${err.stack}` : String(err);
    debug.timings_ms.total = Date.now() - startTotal;
    console.error('[productQA] error:', err);
    return {
      action: 'escalate',
      text: 'אירעה שגיאה טכנית. אני מעביר את הפנייה לבעל החנות.',
      reason: 'low_confidence',
      capability: CAPABILITY_NAME,
      metadata: { debug },
    };
  }
}
