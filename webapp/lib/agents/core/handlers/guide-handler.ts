/**
 * guide handler — strict mode.
 *
 * Rules (per Yaakov):
 *   1. Confident match → send short reply + verified URL. NO copied steps,
 *      NO paraphrasing, NO "approximately" matching.
 *   2. No confident match → honest "I couldn't find a guide that matches
 *      this exactly. Want me to pass it to Yaakov?" — no LLM guessing,
 *      no invented URLs, no "maybe this will help".
 *
 * Matching strategy (priority order):
 *   1. Direct regex match against an entry's message_patterns
 *   2. Topic detection (Tami4 / mini bar / RO / etc.) + operation detection
 *      (install / replace_filter / replace_lamp / troubleshoot)
 *   3. Topic-only match if exactly one entry exists for that topic
 *   4. Otherwise → honest fallback
 *
 * The handler is fully deterministic — no LLM calls. Token cost: ~0.
 */

import { GUIDES } from '../../tenants/merital/guide-map';
import type { GuideEntry, GuideTopic, GuideOperation } from '../../tenants/merital/guide-map';
import type { StoreConfig, ConversationTurn, RunAgentResult, AgentTrace, AgentStep } from '../types';
import { withHandlerSpan } from '@/lib/telemetry/span';
import { classifyGuideIntent } from './guide-intent-classifier';
import type { GuideIntent } from './guide-intent-classifier';
import { resolveGuide } from '../../tenants/merital/guide-resolver';

// ── Topic detection ──────────────────────────────────────────────────────
const TOPIC_PATTERNS: Array<{ topic: GuideTopic; pattern: RegExp }> = [
  // More specific patterns first
  { topic: 'compact_mini_bar', pattern: /מיני\s*בר\s*קומפקט|קומפקט/i },
  { topic: 'electra_bar', pattern: /אלקטרה\s*בר|ECP\s*\d+/i },
  { topic: 'spirit_bar', pattern: /ספיריט\s*טאץ/i },
  { topic: 'aquaphor_morion', pattern: /Morion|RO-?101/i },
  { topic: 'aquaphor_osmo_pro', pattern: /OSMO\s*Pro|אוסמו\s*פרו/i },
  { topic: 'aquaphor_crystal', pattern: /Crystal\s*A/i },
  { topic: 'aquaphor_faucet', pattern: /ברז.*Aquaphor|Aquaphor.*ברז/i },
  { topic: 'microfilter_m9', pattern: /\bM9\b|מיקרופילטר\s*M9/i },
  { topic: 'microfilter_u1', pattern: /\bU1\b|מיקרופילטר\s*U1/i },
  { topic: 'noga', pattern: /Noga|נוגה/i },
  { topic: 'everpure', pattern: /Everpure|H-?104/i },
  { topic: 'sapir_alpha', pattern: /ספיר\s*אלפא|Sapir\s*Alpha/i },
  { topic: 'amiad_sapir', pattern: /עמיעד|Amiad/i },
  { topic: 'tami4', pattern: /תמי\s*4|תמי4|tami\s*?4/i },
  { topic: 'mini_bar', pattern: /מיני\s*בר/i },
  { topic: 'ro_generic', pattern: /אוסמוזה|RO\b/i },
  { topic: 'scale_entry', pattern: /אבנית.*(?:כניסה|בית)|כניסה.*אבנית/i },
  { topic: 'inline_filter', pattern: /מסנן\s*קו/i },
  { topic: 'merital_undersink', pattern: /תת.?כיור|מערכת\s*תת/i },
];

function detectTopic(message: string, history: ConversationTurn[]): GuideTopic | null {
  const recentText = history.slice(-4).map(t => t.content).join(' ');
  for (const { topic, pattern } of TOPIC_PATTERNS) {
    if (pattern.test(message)) return topic;
  }
  // Try history if current message has no topic signal
  for (const { topic, pattern } of TOPIC_PATTERNS) {
    if (pattern.test(recentText)) return topic;
  }
  return null;
}

// ── Operation detection ──────────────────────────────────────────────────
const OPERATION_PATTERNS: Array<{ op: GuideOperation; pattern: RegExp }> = [
  { op: 'replace_lamp', pattern: /החלפת?\s*(?:מנורה|נורה)|מנורה\s*חדשה/i },
  { op: 'replace_filter', pattern: /החלפת?\s*(?:פילטר|מסנן|סנן)|איך\s*מחליפים\s*(?:פילטר|מסנן)/i },
  { op: 'replace_faucet', pattern: /(?:החלפת?|איך\s*מחליפים)\s*(?:פיה|ברז)/i },
  { op: 'replace_gasket', pattern: /גומיה|O-?ring|דולפת|נזילה/i },
  { op: 'error_codes', pattern: /קוד\s*(?:שגיאה|תקלה)|error\s*code/i },
  { op: 'troubleshoot', pattern: /תקלה|בעיה|לא\s*עובד|זרם\s*חלש/i },
  { op: 'install', pattern: /איך\s*מתקינ|התקנ|להתקין|מדריך\s*התקנ/i },
  { op: 'maintain', pattern: /תחזוק/i },
];

function detectOperation(message: string): GuideOperation | null {
  for (const { op, pattern } of OPERATION_PATTERNS) {
    if (pattern.test(message)) return op;
  }
  return null;
}

// ── Lookup ───────────────────────────────────────────────────────────────
function findByPatterns(message: string): GuideEntry | null {
  for (const entry of GUIDES) {
    if (!entry.message_patterns) continue;
    if (entry.message_patterns.some(p => p.test(message))) return entry;
  }
  return null;
}

function findByTopicAndOperation(topic: GuideTopic, op: GuideOperation): GuideEntry | null {
  const matches = GUIDES.filter(g => g.topic === topic && g.operation === op);
  if (matches.length === 1) return matches[0];
  // If multiple, return null — we don't pick "approximately" right
  return null;
}

function findByTopicOnly(topic: GuideTopic): GuideEntry | null {
  const matches = GUIDES.filter(g => g.topic === topic);
  // Only return when there's a SINGLE guide for this topic — otherwise we'd
  // be picking arbitrarily among options.
  if (matches.length === 1) return matches[0];
  return null;
}

export function lookupGuide(message: string, history: ConversationTurn[]): GuideEntry | null {
  // Priority 1: direct pattern match
  const direct = findByPatterns(message);
  if (direct) return direct;

  // Priority 2: topic + operation
  const topic = detectTopic(message, history);
  if (!topic) return null;
  const op = detectOperation(message);
  if (op) {
    const tupleMatch = findByTopicAndOperation(topic, op);
    if (tupleMatch) return tupleMatch;
  }

  // Priority 3: topic-only when there's exactly one guide for that topic
  return findByTopicOnly(topic);
}

// ── Response shapes ──────────────────────────────────────────────────────
function renderGuide(entry: GuideEntry): string {
  return `${entry.title_he}:\n${entry.url}`;
}

function renderNoMatch(): string {
  return `לא מצאתי מדריך ספציפי לזה. תוכל לבדוק בדפי המידע באתר, או שאעביר ישירות ליעקב שיוכל לעזור.`;
}

const GUIDE_TYPE_HE: Record<GuideIntent, string> = {
  install:      'התקנה',
  replace:      'החלפה',
  troubleshoot: 'תקלות',
  errors:       'קודי שגיאה',
  unknown:      'מדריך',
};

function renderResolvedGuide(product: string | null, type: GuideIntent, url: string): string {
  const label = GUIDE_TYPE_HE[type];
  return product
    ? `מדריך ${label} ל${product}:\n${url}`
    : `מדריך ${label}:\n${url}`;
}

// ── Handler ──────────────────────────────────────────────────────────────
function buildResult(text: string, steps: AgentStep[], started: number, escalated: boolean): RunAgentResult {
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
    topSearchResultSku: null,
  };
}

// Meta-questions about the guide itself — "is this accurate?", "if wrong tell me",
// "is this the right one?" — should not re-trigger the same guide lookup.
const META_QUESTION = /אם\s*(?:זה|המדריך)\s*(?:לא\s*)?(?:מדויק|נכון|מתאים)|אם\s*אין|תגיד\s*(?:שאין|אם)|האם\s*זה\s*(?:נכון|מדויק)|בטוח\s*(?:שזה|שמתאים)|זה\s*(?:נכון|מדויק)\??|האם\s*(?:המדריך|זה)\s*מתאים/i;

export async function runGuideHandler(params: {
  message: string;
  history: ConversationTurn[];
  config: StoreConfig;
  chatId: string;
  customerName: string | null;
  activeGuideId?: string | null;
  /** Resolved by caller: confirmed_product_sku → candidate_product_sku → active_product_sku */
  activeSku?: string | null;
}): Promise<RunAgentResult & { guideId?: string }> {
  return withHandlerSpan('handler:guide', { chatId: params.chatId, customerName: params.customerName, message: params.message }, async (span) => {
    const started = Date.now();
    const steps: AgentStep[] = [];

    // If the customer is asking a meta-question about the guide we already sent
    // (accuracy, relevance) — reaffirm the exact guide if we already found one
    // with confidence. Only collapse into uncertainty if there was no prior match.
    if (META_QUESTION.test(params.message)) {
      span.setAttribute('guide.meta_question', true);
      if (params.activeGuideId) {
        const knownEntry = GUIDES.find(g => g.id === params.activeGuideId);
        if (knownEntry) {
          // We already found this guide confidently — reaffirm it
          const text = renderGuide(knownEntry);
          steps.push({ kind: 'final_text', text });
          span.setAttribute('guide.reaffirm', true);
          span.setAttribute('guide.id', knownEntry.id);
          return { ...buildResult(text, steps, started, false), guideId: knownEntry.id };
        }
      }
      // No prior confident match — honest uncertainty
      const text = 'אני לא יכול לערוב לדיוק מאה אחוז. אם תרצה, אני מעביר ליעקב לאישור.';
      steps.push({ kind: 'final_text', text });
      return buildResult(text, steps, started, false);
    }

    // ── Warm path: SKU-keyed resolver (dataset lookup) ────────────────────────
    // Try this before the cold pattern-matching path.
    // Only produces a URL at high confidence — falls through otherwise.
    const guideIntent = classifyGuideIntent(params.message);
    if (params.activeSku) {
      const resolved = resolveGuide({
        activeSku: params.activeSku,
        message: params.message,
        guideIntent,
      });

      if (resolved.confidence === 'high' && resolved.guideUrl) {
        console.log(`[guide] resolver warm: SKU=${resolved.matchedSku} type=${resolved.guideType} url=${resolved.guideUrl}`);
        span.setAttribute('guide.resolver', 'warm_high');
        span.setAttribute('guide.resolver.sku', resolved.matchedSku ?? '');
        span.setAttribute('guide.resolver.type', resolved.guideType);

        const baseText = renderResolvedGuide(resolved.matchedProduct, resolved.guideType, resolved.guideUrl);
        const text = resolved.installServiceHint
          ? `${baseText}\n\n${resolved.installServiceHint}`
          : baseText;
        steps.push({ kind: 'final_text', text });
        return { ...buildResult(text, steps, started, false) };
      }

      if (resolved.confidence === 'medium' && resolved.needsClarification && resolved.clarificationQuestion) {
        console.log(`[guide] resolver warm: medium confidence, asking clarification`);
        span.setAttribute('guide.resolver', 'warm_medium');

        steps.push({ kind: 'final_text', text: resolved.clarificationQuestion });
        return { ...buildResult(resolved.clarificationQuestion, steps, started, false) };
      }

      // Case A: SKU is known but has no guide for this type — honest no-guide, no fallback.
      // (matchedSku non-null means the dataset found the product but lacks the guide type.)
      if (resolved.matchedSku !== null && resolved.guideUrl === null) {
        const label = guideIntent !== 'unknown' ? GUIDE_TYPE_HE[guideIntent] : 'מדריך';
        const text = `אין לי מדריך ${label} ספציפי לדגם הזה. אוכל להעביר ליעקב אם תרצה.`;
        console.log(`[guide] resolver warm: Case A — SKU found, no ${guideIntent} guide`);
        span.setAttribute('guide.resolver', 'warm_case_a');
        span.setAttribute('guide.resolver.reason', resolved.reason);

        steps.push({ kind: 'final_text', text });
        return { ...buildResult(text, steps, started, false) };
      }

      // SKU not in dataset or unknown intent → fall through to cold path
      console.log(`[guide] resolver warm: low confidence (${resolved.reason}), falling through to cold path`);
      span.setAttribute('guide.resolver', 'warm_fallthrough');
      span.setAttribute('guide.resolver.reason', resolved.reason);
    }

    // ── Cold path: deterministic pattern-matching against guide-map.ts ────────
    const entry = lookupGuide(params.message, params.history);

    steps.push({
      kind: 'tool_call',
      name: 'lookup_guide',
      args: { message: params.message },
      result: { ok: true, data: { matched: entry?.id ?? null, url: entry?.url ?? null } },
      durationMs: 0,
    });

    if (entry) {
      console.log(`[guide] matched id=${entry.id} url=${entry.url}`);
      span.setAttribute('guide.matched', true);
      span.setAttribute('guide.id', entry.id);
      span.setAttribute('guide.url', entry.url);
      span.setAttribute('guide.topic', entry.topic);
      span.setAttribute('guide.operation', entry.operation);
      const text = renderGuide(entry);
      steps.push({ kind: 'final_text', text });
      return { ...buildResult(text, steps, started, false), guideId: entry.id };
    }

    console.log(`[guide] no confident match — honest fallback`);
    span.setAttribute('guide.matched', false);
    span.setAttribute('guide.fallback_reason', 'no_confident_match');
    const text = renderNoMatch();
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, false);
  });
}
