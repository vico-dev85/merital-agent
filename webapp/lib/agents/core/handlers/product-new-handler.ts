/**
 * product_new handler — for broad new-system shopping requests.
 *
 * Flow:
 *   1. Extract structured DecisionInput (typed slots, not prose)
 *   2. Look up recommendation from decision map (deterministic)
 *   3. Fetch real catalog data from Supabase (prices, titles)
 *   4. Render a short, focused response (template, not LLM generation)
 *
 * When the decision map returns 'fallback' (use_case unknown / low confidence):
 *   → runRagFallbackHandler: embed query → pgvector top-25 → Cohere Rerank top-3
 *     → micro-LLM (~600 tokens) with only retrieved products as context
 *
 * Token budget: ~500 tokens for extraction, 0 for known use_cases, ~600 for RAG fallback.
 * Legacy agent-loop comparison: ~14,500 tokens.
 */

import { extractDecisionInput } from '../decision/slot-extractor';
import { lookupRecommendation } from '../../tenants/merital/decision-map';
import { runRagFallbackHandler } from './rag-fallback-handler';
import { runPolicyHandler } from './policy-handler';
import { identifyFamilyFromMessage } from '../../tenants/merital/product-knowledge-loader';
import { createServiceClient } from '@/lib/supabase/server';
import { TABLES } from '@/lib/supabase/schema';
import { withHandlerSpan } from '@/lib/telemetry/span';
import type { StoreConfig, ConversationTurn, RunAgentResult, AgentTrace, AgentStep } from '../types';
import type { DecisionInput, ProductRecommendation } from '../decision/types';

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

// ── Dual-need priority detection ────────────────────────────────────────────
// When a customer mentioned BOTH scale prevention AND drinking water in the same
// conversation, then asks "where to start with a limited budget?" — give a staged
// prioritization answer instead of flattening to one product.

const DUAL_NEED_START = /(?:ממה|מה)\s*(?:הכי\s*נכון\s*)?(?:להתחיל|כדאי\s*להתחיל)|להתחיל\s+(?:קודם|ראשון)|איפה\s+להתחיל/i;
const DUAL_NEED_BUDGET = /(?:מוגבל|מצומצם)\s*(?:ב)?תקציב|תקציב\s*(?:מוגבל|מצומצם|קטן)|לא\s+(?:חייב|רוצה)\s+הכל|לא\s+הכל\s+עכשיו/i;
const SCALE_SIGNAL_DN = /אבנית/i;
const DRINKING_SIGNAL_DN = /(?:מים\s+(?:טובים|נקיים|לשתייה|לשתיה)|שתייה|לשתות|טעם.*מים|פילטר.*שתי)/i;

export function detectDualNeedPriority(message: string, history: ConversationTurn[]): boolean {
  // Current message must be asking "where to start?" or signalling a budget limit
  if (!DUAL_NEED_START.test(message) && !DUAL_NEED_BUDGET.test(message)) return false;
  // Recent conversation must have mentioned BOTH scale AND drinking water
  const recentText = [message, ...history.slice(-6).map(t => t.content)].join(' ');
  return SCALE_SIGNAL_DN.test(recentText) && DRINKING_SIGNAL_DN.test(recentText);
}

// ── Uncertain-customer simplicity guard ────────────────────────────────────
// "יש משהו פשוט יותר?" with no established product context in message OR recent
// history should return a clarifying question, not jump to a cheap product.
// Guard: fires ONLY when there is no water/product context anywhere nearby.

const PURE_SIMPLICITY_RE = /(?:משהו|דבר)\s+(?:יותר\s+)?(?:פשוט|קל|בסיסי|זול)|(?:יותר\s+)?(?:פשוט|קל|זול)\s+(?:יותר|ממנו|מזה)|(?:פחות\s+יקר|הכי\s+זול|הכי\s+פשוט)/i;
const WATER_CONTEXT_RE = /מים|אבנית|פילטר|מסנן|ריח|טעם|אוסמוזה|שתיה|תמי|מיני\s*בר|ברז|צינור|דוד|קומקום|כלים|מקלחת|בית|דירה|קפה/i;

export function isPureSimplicityWithNoContext(message: string, history: ConversationTurn[]): boolean {
  if (!PURE_SIMPLICITY_RE.test(message)) return false;
  if (WATER_CONTEXT_RE.test(message)) return false;
  // Check last 6 history turns for any water/product context
  const recentText = history.slice(-6).map(t => t.content).join(' ');
  return !WATER_CONTEXT_RE.test(recentText);
}

// ── Tami4 taste-after-filter detection ─────────────────────────────────────
// Customer says they already replaced the Tami4 filter but still has taste/smell
// issues. This is NOT a "buy UV lamp" situation — it needs troubleshooting guidance.
// Hard override: route to policy handler (troubleshooting_taste) instead of
// recommending another part.

// Broadened to catch noun forms in addition to the verb "החלפתי":
// "שינוי פילטר", "אחרי החלפת הפילטר", "החלפה של הפילטר", "עשיתי החלפת פילטר", "הוחלף הפילטר"
const FILTER_REPLACED_RE = /(?:החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)|אחרי\s+(?:ה?)החלפ(?:ת|ה)\s+(?:ה?)|שינוי\s+(?:ה?)|החלפה\s+(?:של\s+(?:ה?))?|עשיתי\s+החלפ(?:ת|ה)\s+(?:ה?)|הוחלף\s+(?:ה?))(?:פילטר|מסנן|סנן)/i;
// Matches taste/smell complaint in any natural phrasing, including when
// "עדיין" or "של המים" appears between "טעם" and "לא טוב".
// Window pattern: "טעם" then up to 20 chars then a negative marker, OR reversed.
const TASTE_SMELL_RE = /(?:(?:ה?)טעם[^.!?\n]{0,20}(?:לא|גרוע|רע|לוואי|מוזר)|(?:לא|גרוע|רע|מוזר)[^.!?\n]{0,20}(?:ה?)טעם|(?:לא\s+)טעימ|ריח\s*(?:רע|כלור|ביצים|טחב)|מים\s*(?:[^.!?\n]{0,15})?(?:לא\s*)(?:טוב|נעימ)|עדיין.*(?:טעם|ריח))/i;
const TAMI4_RE = /תמי\s*4|תמי4/i;
const BLINKING_LIGHT_RE = /(?:נורה|אור|אינדיקטור).*(?:מהבהב|אדומ)|(?:מהבהב|אדומ).*(?:נורה|אור)/i;

export function isTami4TasteAfterFilter(message: string, history: ConversationTurn[]): boolean {
  const recentText = [message, ...history.slice(-4).map(t => t.content)].join(' ');
  if (!FILTER_REPLACED_RE.test(recentText)) return false;
  if (!TASTE_SMELL_RE.test(recentText)) return false;
  if (!TAMI4_RE.test(recentText)) return false;
  // Blinking-light override takes precedence — that's a separate deterministic path
  if (BLINKING_LIGHT_RE.test(message)) return false;
  return true;
}

// ── Acknowledge the customer's greeting on the first/second turn.
// On WhatsApp people say "שלום" and expect a human response, not a product dump.
// Only applied to the first 2 turns (history.length ≤ 1 = no prior exchanges).
const GREETING_RE = /^(?:שלום|היי|הי|hello|hi|בוקר\s*טוב|ערב\s*טוב|אהלן|מה\s*שלומך)/i;
function maybeGreet(text: string, message: string, historyLen: number): string {
  if (historyLen > 1) return text;
  if (GREETING_RE.test(message.trim())) return `שלום! ${text}`;
  return text;
}

// Short context suffix for vague top-level product-type queries.
// Prevents the "bare product dump" tone that judges as robotic.
// Only fires when customer asked about a category without naming a brand.
function buildContextSuffix(decision: DecisionInput): string {
  if (decision.family_hint) return '';  // brand-named query: no extra context needed
  if (decision.use_case === 'ro_system') return ' — מסנן 95%+ מהזיהומים, מתחת לכיור';
  return '';
}

/**
 * Render a product recommendation response.
 * Deterministic template — no LLM generation, no rule-following to worry about.
 *
 * The link is sent as a separate follow-up message (link card) after a short delay.
 * This message ends with "רגע, מביא לך קישור" to prime the customer to expect it.
 */
function renderRecommendation(
  decision: DecisionInput,
  rec: ProductRecommendation,
  primary: ProductRow,
  alternative: ProductRow | null,
  _config: StoreConfig
): string {
  const primaryPrice = priceOf(primary);
  const priceStr = primaryPrice ? ` ב-₪${primaryPrice}` : '';
  const contextSuffix = buildContextSuffix(decision);

  // Short, commit-first template
  let text = `${primary.title}${priceStr}${contextSuffix}.`;

  // Offer alternative if present — short form, no preamble
  if (alternative) {
    const altPrice = priceOf(alternative);
    const altPriceStr = altPrice ? ` ב-₪${altPrice}` : '';
    text += ` יש גם ${alternative.title}${altPriceStr}.`;
  }

  // Prime the customer — the actual link arrives as a separate follow-up message.
  text += '\nרגע, מביא לך קישור.';

  return text;
}

function renderClarification(rec: ProductRecommendation): string {
  return rec.clarifying_question ?? 'תן לי עוד פרט אחד ואני אמצא את המתאים לך.';
}

export async function runProductNewHandler(params: {
  message: string;
  history: ConversationTurn[];
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
  excludeSkus?: string[];    // SKUs already shown this session — skip in recommendation
  refinementMode?: boolean;  // true = budget shift or alternatives, skip clarifying questions
  activeContext?: Record<string, unknown>;  // persistent context from prior turns
}): Promise<RunAgentResult & { decision?: DecisionInput; recommendation?: ProductRecommendation; productSkus?: string[]; confirmedInstallConstraint?: string | null; confirmedHomeType?: string | null; constraintQuestionAsked?: boolean }> {
  return withHandlerSpan('handler:product_new', { chatId: params.chatId, customerName: params.customerName, message: params.message }, async (span) => {
    return runProductNewInner(params, span);
  });
}

async function runProductNewInner(
  params: Parameters<typeof runProductNewHandler>[0],
  span: import('@opentelemetry/api').Span
): Promise<RunAgentResult & { decision?: DecisionInput; recommendation?: ProductRecommendation; productSkus?: string[]; confirmedInstallConstraint?: string | null; confirmedHomeType?: string | null; constraintQuestionAsked?: boolean }> {
  const started = Date.now();
  const steps: AgentStep[] = [];

  // ── Uncertain-customer without context ─────────────────────────────────────
  // "יש משהו פשוט יותר?" with no water/product context in message or history.
  // Return clarification — do NOT jump to a cheap product recommendation.
  if (isPureSimplicityWithNoContext(params.message, params.history)) {
    const text = 'בטח! מה תרצה לסנן — מים לשתייה, נגד אבנית, מיני בר, או משהו אחר?';
    steps.push({ kind: 'final_text', text });
    const noCtxDecision: DecisionInput = {
      use_case: 'unknown', install_constraint: 'no_constraint',
      budget_tier: 'unspecified', family_hint: null, tami4_slot: 'unspecified',
      tami4_family: 'tami4_generic', confidence: 'low',
      raw_reasoning: 'pure simplicity signal with no water context → clarify',
    };
    return buildResult(text, steps, started, false, noCtxDecision, { action: 'clarify', reasoning: 'no context' }, []);
  }

  // ── Tami4 taste-after-filter override ──────────────────────────────────────
  // Customer already replaced the Tami4 filter but still has taste/smell issues.
  // Do NOT recommend buying a UV lamp or another part. Route to policy handler
  // which will call get_shop_facts(troubleshooting_taste) and give guidance.
  if (isTami4TasteAfterFilter(params.message, params.history)) {
    console.log('[product-new] tami4-taste-after-filter → policy troubleshooting');
    // F6: Inject context so policy handler knows the filter was recently replaced
    // and won't suggest replacing it again. Guides LLM to flush/purge advice.
    const recentFilterCtx = FILTER_REPLACED_RE.test(params.message)
      ? '[הקשר: הלקוח כבר החליף פילטר לאחרונה — אל תמליץ להחליף שוב. ספר מה לעשות כשהטעם לא משתפר אחרי החלפה (שטיפה/ניקוי/UV).] '
      : '';
    const policyResult = await runPolicyHandler({
      message: `${recentFilterCtx}${params.message}`,
      history: params.history,
      config: params.config,
      chatId: params.chatId,
      customerName: params.customerName,
    });
    const tasteDecision: DecisionInput = {
      use_case: 'unknown', install_constraint: 'no_constraint',
      budget_tier: 'unspecified', family_hint: null, tami4_slot: 'unspecified',
      tami4_family: 'tami4_generic', confidence: 'low',
      raw_reasoning: 'taste-after-filter: redirected to policy troubleshooting',
    };
    const tasteRec: ProductRecommendation = { action: 'fallback', reasoning: 'taste-after-filter override' };
    steps.push({ kind: 'final_text', text: policyResult.text });
    return buildResult(policyResult.text, steps, started, false, tasteDecision, tasteRec, []);
  }

  // ── Dual-need priority path ─────────────────────────────────────────────
  // Customer asked about both scale + drinking water, now asks where to start
  // with a limited budget. Give a staged prioritization answer instead of
  // flattening to one product recommendation.
  if (detectDualNeedPriority(params.message, params.history)) {
    const drinkPrimary = await fetchProduct('meri3');
    const fallbackDecision: DecisionInput = {
      use_case: 'drinking_water_filtration', install_constraint: 'no_constraint',
      budget_tier: 'budget', family_hint: null, tami4_slot: 'unspecified',
      tami4_family: 'tami4_generic', confidence: 'high',
      raw_reasoning: 'dual-need priority: drinking water first',
    };
    const fallbackRec: ProductRecommendation = {
      action: 'recommend', primary_sku: 'meri3',
      reasoning: 'dual-need priority override',
    };
    const text = drinkPrimary
      ? `אם התקציב מוגבל, הייתי מתחיל בפתרון המים לשתייה — זה הצורך היומיומי. ${drinkPrimary.title}${priceOf(drinkPrimary) ? ` ב-₪${priceOf(drinkPrimary)}` : ''}.\n${productUrl(drinkPrimary, params.config.domain)}\nפתרון האבנית אפשר להוסיף אחר כך.`
      : 'אם התקציב מוגבל, הייתי מתחיל בפתרון המים לשתייה — הצורך היומיומי. פתרון האבנית אפשר להוסיף אחר כך.';
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, false, fallbackDecision, fallbackRec, drinkPrimary ? [drinkPrimary.sku] : []);
  }

  // ── "One product for both?" direct answer ──────────────────────────────────
  // When the customer has BOTH a drinking water need AND a scale need in context,
  // and explicitly asks if one product covers both, answer honestly instead of
  // routing through the slot extractor which would flatten to one use_case.
  {
    const ONE_PRODUCT_RE = /(?:מוצר|מערכת|פתרון|דבר)\s*(?:אחד|אחת)\s*(?:ש|ל|שי?פתור|שיטפל|שי?עשה|ל?כל|שמכס)/i;
    const BOTH_NEEDS_RE = /(?:גם.*וגם|שניהם|שתי\s*ה?בעיות|הכל\s*ב?בת\s*אחת|כל\s*ה?בעיות|שני\s*ה?דברים)/i;

    if (ONE_PRODUCT_RE.test(params.message) || BOTH_NEEDS_RE.test(params.message)) {
      const recentText = [params.message, ...params.history.slice(-6).map(t => t.content)].join(' ');
      const activeUseCase = params.activeContext?.active_use_case as string | null;
      const hasDrinkingNeed = activeUseCase === 'drinking_water_filtration' ||
        /טעם|שתייה|מי\s*שתייה|מים\s*לשתייה|מים\s*טעימ|מים\s*נקי/i.test(recentText);
      const hasScaleNeed = activeUseCase === 'whole_house_scale' ||
        /אבנית/i.test(recentText);

      if (hasDrinkingNeed && hasScaleNeed) {
        const honestAnswer = [
          'אלה שתי מערכות נפרדות — אין מוצר אחד שפותר גם טעם וגם אבנית.',
          '',
          'לטעם המים / שתייה — מערכת סינון תת-כיורית או על-כיורית (מ-₪499).',
          'לאבנית בצנרת / דוד — מערכת מניעת אבנית בכניסה לבית (מ-₪499).',
          '',
          'ממליץ להתחיל עם מה שמפריע יותר. במה תרצה להתחיל?',
        ].join('\n');
        const dualDecision: DecisionInput = {
          use_case: 'unknown', install_constraint: 'no_constraint',
          budget_tier: 'unspecified', family_hint: null, tami4_slot: 'unspecified',
          tami4_family: 'tami4_generic', confidence: 'high',
          raw_reasoning: 'dual-need honest answer: no single product covers scale + taste',
        };
        steps.push({ kind: 'final_text', text: honestAnswer });
        return buildResult(honestAnswer, steps, started, false, dualDecision, { action: 'fallback', reasoning: 'dual-need: honest one-product-for-both answer' }, []);
      }
    }
  }

  // ── "I own system X, need replacement parts" fast-path ───────────────────
  // When the customer names a specific system they own AND signals they need
  // replacement parts, skip the slot extractor entirely (it would wrongly map
  // "need membrane for ROP DOMO" → use_case=ro_system → recommend a new system).
  // Instead go straight to RAG with family context + parts filter.
  {
    const OWNS_SIGNALS = /(?:יש\s*לי|יש\s*לנו|קניתי|רכשתי|יש\s*לנו\s*בבית|הייתה\s*לי|יש\s*לנו\s*(?:את|ה)|יש\s*(?:לי|לנו)\s*(?:ה|את)?)/i;
    const PARTS_SIGNALS_GUARD = /(?:להחלפה|ערכת\s*החלפה|חלקי?\s*חילוף|מחסנית|ממברנ|קרטרידג|cartridge|החלפת?\s*(?:פילטר|מסנן|סנן)|סט\s*שנתי|חלף|חלפים|חידוש|ערכה\s*ל|פילטר\s*חדש|להחליף)/i;
    const recentText = [params.message, ...params.history.slice(-3).map(t => t.content)].join(' ');
    const familyId = identifyFamilyFromMessage(recentText);

    if (
      familyId &&
      OWNS_SIGNALS.test(params.message) &&
      PARTS_SIGNALS_GUARD.test(recentText)
    ) {
      console.log(`[product-new] owns+parts fast-path → RAG family=${familyId}`);
      const ragResult = await runRagFallbackHandler({
        message: params.message,
        history: params.history,
        config: params.config,
        chatId: params.chatId,
        customerName: params.customerName,
        activeFamilyId: familyId,
        forceProductTypeFilter: 'replacement_part',
      });

      if (ragResult) {
        const fastDecision: DecisionInput = {
          use_case: 'unknown', install_constraint: 'no_constraint',
          budget_tier: 'unspecified', family_hint: familyId, tami4_slot: 'unspecified',
          tami4_family: 'tami4_generic', confidence: 'high',
          raw_reasoning: `owns+parts fast-path: family=${familyId}`,
        };
        const fastRec: ProductRecommendation = { action: 'fallback', reasoning: `owns+parts family=${familyId}` };
        steps.push({ kind: 'final_text', text: ragResult.text });
        return buildResult(ragResult.text, steps, started, false, fastDecision, fastRec, ragResult.productSkus ?? []);
      }
      // If RAG returns null (no results), fall through to normal slot extraction
      console.log('[product-new] owns+parts fast-path: RAG returned null — falling through');
    }
  }

  // Step 1: Extract structured decision input
  // Pass established use_case from prior turns so long conversations don't
  // re-derive the wrong use_case when the original context slips out of history.
  const establishedUseCase = (
    typeof params.activeContext?.active_use_case === 'string' &&
    params.activeContext.active_use_case !== 'unknown'
  ) ? params.activeContext.active_use_case : undefined;

  // Read confirmed constraint from prior turns (set by an earlier turn's extraction)
  let confirmedConstraint: string | null =
    (params.activeContext?.confirmed_install_constraint as string | null) ?? null;
  let confirmedHomeType: string | null =
    (params.activeContext?.confirmed_home_type as string | null) ?? null;

  let decision = await extractDecisionInput(params.message, params.history, establishedUseCase, confirmedConstraint, confirmedHomeType);
  console.log(`[product-new] extraction gated=${decision.raw_reasoning.startsWith('gated')}`);

  // ── Confirmed constraint extraction from CURRENT message ─────────────────
  // Direct customer statements override both the slot extractor and prior state.
  // Only fires on explicit statements — never infers from silence.
  if (/אסור\s*(?:לי\s*)?(?:ל)?קדוח|(?:לא|אין)\s*(?:אפשרות|רשות|מורשה)\s*לקדוח|לא\s*מורשה\s*לקדוח|בלי\s*קידוח|ללא\s*קידוח/i.test(params.message)) {
    confirmedConstraint = 'renter_no_drill';
  } else if (/(?:אפשר|מותר|ניתן)\s*לקדוח|(?:אפשר|מותר)\s*להתקין\s*(?:תחת|מתחת)\s*(?:ל)?כיור/i.test(params.message)) {
    confirmedConstraint = 'under_sink_ok';
  }

  if (/בית\s*פרטי|וילה|קוטג[׳']?/i.test(params.message)) {
    confirmedHomeType = 'private_house';
  } else if (/(?:דירה\s*שכורה|שוכר(?:ת)?|בשכירות)/i.test(params.message)) {
    confirmedHomeType = 'rental';
  } else if (/^דירה\b|דירת\s*(?:גן|קרקע|פנטהאוז)/i.test(params.message)) {
    confirmedHomeType = 'apartment_owned';
  }

  // Private house owner without explicit drill constraint → default to under_sink_ok
  if (confirmedHomeType === 'private_house' && confirmedConstraint === null) {
    confirmedConstraint = 'under_sink_ok';
  }

  // Override slot extractor's inference with the confirmed constraint
  if (confirmedConstraint && decision.install_constraint !== confirmedConstraint) {
    console.log(`[product-new] confirmed_constraint override: ${decision.install_constraint} → ${confirmedConstraint}`);
    decision = { ...decision, install_constraint: confirmedConstraint as DecisionInput['install_constraint'] };
  }

  // Promote inferred constraint → confirmedConstraint so it persists across turns.
  // When the slot extractor's LLM infers a real constraint (e.g. renter_no_drill from
  // "שוכר דירה, לא מורשה לקדוח") but the explicit regex above didn't match, the
  // decision still has the right constraint. Promoting it ensures the next search_new
  // call (e.g. search_new|alternatives) doesn't silently reset to no_constraint.
  if (!confirmedConstraint && decision.install_constraint !== 'no_constraint') {
    confirmedConstraint = decision.install_constraint;
  }

  console.log(`[product-new] decision: use_case=${decision.use_case} constraint=${decision.install_constraint} budget=${decision.budget_tier} confidence=${decision.confidence}`);
  span.setAttribute('decision.use_case', decision.use_case);
  span.setAttribute('decision.install_constraint', decision.install_constraint);
  span.setAttribute('decision.budget_tier', decision.budget_tier);
  span.setAttribute('decision.confidence', decision.confidence);
  span.setAttribute('decision.tami4_slot', decision.tami4_slot);
  span.setAttribute('decision.tami4_family', decision.tami4_family);

  steps.push({
    kind: 'tool_call',
    name: 'extract_decision',
    args: decision,
    result: { ok: true, data: decision },
    durationMs: 0,
  });

  // Step 2: Look up recommendation from decision map
  const constraintQuestionAsked =
    (params.activeContext?.constraint_question_asked as boolean | undefined) ?? false;
  const rec = lookupRecommendation(decision, {
    excludeSkus: params.excludeSkus ?? [],
    refinementMode: params.refinementMode ?? false,
    constraintQuestionAsked,
  });
  console.log(`[product-new] recommendation: action=${rec.action} primary=${rec.primary_sku ?? '—'} alt=${rec.alternative_sku ?? '—'}`);
  span.setAttribute('recommendation.action', rec.action);
  if (rec.primary_sku) span.setAttribute('recommendation.primary_sku', rec.primary_sku);
  if (rec.alternative_sku) span.setAttribute('recommendation.alternative_sku', rec.alternative_sku);

  steps.push({
    kind: 'tool_call',
    name: 'lookup_recommendation',
    args: { decision },
    result: { ok: true, data: rec },
    durationMs: 0,
  });

  // Handle clarify and fallback early
  if (rec.action === 'clarify') {
    const text = maybeGreet(renderClarification(rec), params.message, params.history.length);
    steps.push({ kind: 'final_text', text });
    // Mark that the constraint question was asked so the next turn won't loop.
    const isConstraintQuestion =
      decision.use_case === 'drinking_water_filtration' &&
      decision.install_constraint === 'no_constraint';
    return {
      ...buildResult(text, steps, started, false, decision, rec, []),
      confirmedInstallConstraint: confirmedConstraint,
      confirmedHomeType: confirmedHomeType,
      constraintQuestionAsked: isConstraintQuestion,
    };
  }

  if (rec.action === 'no_more_options') {
    const text = 'זה מה שיש לנו בקטגוריה הזו. אם אתה מחפש משהו שונה, ספר לי מה לא מתאים ואני אנסה לעזור.';
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, false, decision, rec, []);
  }

  if (rec.action === 'fallback' || !rec.primary_sku) {
    // Try RAG — embed the raw message, retrieve top products, let a small LLM answer.
    // This handles queries that don't fit any known use_case in the decision map.
    //
    // Identify if the customer mentioned a specific product family (e.g. "I have a M9-F2").
    // If so, pass it to RAG so it can filter candidates to compatible parts/accessories.
    const recentText = [params.message, ...params.history.slice(-3).map(t => t.content)].join(' ');
    const activeFamilyId = identifyFamilyFromMessage(recentText);
    if (activeFamilyId) {
      console.log(`[product-new] family identified from message: ${activeFamilyId}`);
    }

    const ragResult = await runRagFallbackHandler({
      message: params.message,
      history: params.history,
      config: params.config,
      chatId: params.chatId,
      customerName: params.customerName,
      activeFamilyId,
    });
    if (ragResult) {
      // RAG found something — return its result directly (trace, productSkus, text all set)
      return {
        text: ragResult.text,
        trace: ragResult.trace,
        escalated: ragResult.escalated,
        topSearchResultSku: ragResult.topSearchResultSku,
        decision,
        recommendation: rec,
        productSkus: ragResult.productSkus ?? [],
      };
    }
    // RAG came up empty (no results or LLM failure) — fall back to canned message
    const text = 'רגע, אני צריך עוד פרט אחד כדי להמליץ לך. מה אתה מחפש — מערכת טיהור, מיני בר, נגד אבנית, או משהו אחר?';
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, false, decision, rec, []);
  }

  // Step 3: Fetch real product data
  const primary = await fetchProduct(rec.primary_sku);
  if (!primary) {
    console.warn(`[product-new] primary SKU ${rec.primary_sku} not found in DB`);
    const text = 'רגע, אני בודק את הזמינות. שנייה.';
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, false, decision, rec, []);
  }

  const alternative = rec.alternative_sku ? await fetchProduct(rec.alternative_sku) : null;

  // Step 4: Render response deterministically
  const text = maybeGreet(
    renderRecommendation(decision, rec, primary, alternative, params.config),
    params.message,
    params.history.length
  );
  steps.push({ kind: 'final_text', text });

  // Build follow-up messages: link card (3s delay) + "I'm here" (1.5s after link).
  // Only fires on first-time product_new recommendations — not on followup/continuation turns.
  const url = productUrl(primary, params.config.domain);
  const followupMessages: Array<{ text: string; delayMs: number }> | undefined = url ? [
    { text: url, delayMs: 3000 },
    { text: 'אם יש לך עוד שאלות, אני כאן.', delayMs: 1500 },
  ] : undefined;

  // Only the primary gets a product card — alternative is a text mention only.
  // Including the alternative SKU causes the poller to append a second card+URL
  // which looks like the bot is recommending two products equally.
  const productSkus = [primary.sku];
  return {
    ...buildResult(text, steps, started, false, decision, rec, productSkus),
    confirmedInstallConstraint: confirmedConstraint,
    confirmedHomeType: confirmedHomeType,
    followupMessages,
  };
}

function buildResult(
  text: string,
  steps: AgentStep[],
  started: number,
  escalated: boolean,
  decision: DecisionInput,
  rec: ProductRecommendation,
  productSkus: string[]
): RunAgentResult & { decision: DecisionInput; recommendation: ProductRecommendation; productSkus: string[] } {
  const trace: AgentTrace = {
    steps,
    totalTokens: 0,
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
  };
  return {
    text,
    trace,
    escalated,
    topSearchResultSku: productSkus[0] ?? null,
    decision,
    recommendation: rec,
    productSkus,
  };
}
