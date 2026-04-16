/**
 * Guide resolver — SKU-keyed guide lookup over the normalized 99-record dataset.
 *
 * Implements the warm path from the resolver contract:
 *   Step 1 — exact activeSku + exact guide type → high confidence, send URL
 *   Step 2/3 — display-name / family matching — NOT implemented in v1
 *              (active_context has no reliable product-name field beyond SKU;
 *               added as a contract note — deferred to v2)
 *   Fallback — caller falls through to existing guide-map.ts cold path
 *
 * Key rule: better no guide than wrong guide.
 * Only populates guideUrl at 'high' confidence.
 *
 * Tami4 sub-operation handling:
 *   The dataset collapses all Tami4 "replace" guides into one type.
 *   If the matched record is Tami4 AND intent is replace AND the message
 *   contains lamp keywords → override the URL with the guide-map lamp URL.
 *   This preserves the existing replace_filter / replace_lamp distinction.
 */

import GUIDES_RAW from './knowledge/guides-normalized.json';
import { GUIDES as GUIDE_MAP } from './guide-map';
import type { GuideIntent } from '../../core/handlers/guide-intent-classifier';

// ── Dataset types ────────────────────────────────────────────────────────────

type GuideDataRecord = {
  sku: string;
  product_family: string;
  product_display_name: string;
  data_main: string;
  available_guide_types: string[];
  guide_urls: Partial<Record<string, string>>;
  purchase_urls: string[];
  matching_aliases: string[];
};

const DATASET = GUIDES_RAW as GuideDataRecord[];

// ── Blocked aliases (computed once at module load) ───────────────────────────
// Aliases appearing in 3+ records cannot discriminate — blocked as identifiers.
const _aliasCount = new Map<string, number>();
for (const r of DATASET) {
  for (const alias of r.matching_aliases) {
    _aliasCount.set(alias, (_aliasCount.get(alias) ?? 0) + 1);
  }
}
export const BLOCKED_ALIASES = new Set<string>(
  [..._aliasCount.entries()].filter(([, n]) => n >= 3).map(([alias]) => alias)
);

// ── Tami4 lamp URL (pulled from guide-map to avoid hardcoding) ───────────────
const _lampEntry = GUIDE_MAP.find(g => g.id === 'tami4_replace_lamp');
const TAMI4_LAMP_URL = _lampEntry?.url ?? 'https://www.merital.co.il/page/החלפת_נורה_בתמי4';

const LAMP_RE = /מנורה|נורה|UV|אולטרה|lamp/i;

// ── Public types ─────────────────────────────────────────────────────────────

export type GuideResolverInput = {
  /** Preferred trust order: confirmed → candidate → active_product_sku */
  activeSku: string | null;
  message: string;
  guideIntent: GuideIntent;
};

export type GuideResolverResult = {
  confidence: 'high' | 'medium' | 'low';
  guideType: GuideIntent;
  matchedSku: string | null;
  matchedProduct: string | null;
  /** Non-null only at 'high' confidence */
  guideUrl: string | null;
  /** Internal audit trail — never shown to customer */
  reason: string;
  needsClarification: boolean;
  clarificationQuestion: string | null;
  /** Set for undersink install guides — prompt customer to consider technician option */
  installServiceHint: string | null;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function low(
  guideIntent: GuideIntent,
  reason: string,
  matchedSku: string | null = null,
  matchedProduct: string | null = null
): GuideResolverResult {
  return {
    confidence: 'low',
    guideType: guideIntent,
    matchedSku,
    matchedProduct,
    guideUrl: null,
    reason,
    needsClarification: false,
    clarificationQuestion: null,
    installServiceHint: null,
  };
}

// ── Main resolver ────────────────────────────────────────────────────────────

export function resolveGuide(input: GuideResolverInput): GuideResolverResult {
  const { activeSku, message, guideIntent } = input;

  // ── Pre-condition checks ─────────────────────────────────────────────────

  if (!activeSku) {
    return low(guideIntent, 'no active SKU in conversation state');
  }

  if (guideIntent === 'unknown') {
    return low(guideIntent, 'guide intent unknown — cannot resolve without type');
  }

  // ── Step 1: exact SKU lookup ─────────────────────────────────────────────

  const skuRecords = DATASET.filter(r => r.sku === activeSku);

  if (skuRecords.length === 0) {
    return low(guideIntent, `SKU=${activeSku} not found in guides dataset`);
  }

  // Filter to records that declare this guide type
  const withType = skuRecords.filter(r =>
    r.available_guide_types.includes(guideIntent)
  );

  if (withType.length === 0) {
    // Case A: SKU is known but has no guide for this type.
    // Do NOT fall through — caller should return honest "no guide" response.
    return low(
      guideIntent,
      `SKU=${activeSku} found in dataset but has no ${guideIntent} guide`,
      activeSku,
      skuRecords[0].product_display_name
    );
  }

  // ── Tami4 lamp override ──────────────────────────────────────────────────
  // The dataset's replace URL for Tami4 filter products points to the filter
  // replacement guide. If the customer is asking about the UV lamp, override
  // with the lamp-specific URL from guide-map.ts.
  const isTami4 = withType[0].data_main === 'תמי4';
  if (isTami4 && guideIntent === 'replace' && LAMP_RE.test(message)) {
    return {
      confidence: 'high',
      guideType: 'replace',
      matchedSku: activeSku,
      matchedProduct: withType[0].product_display_name,
      guideUrl: TAMI4_LAMP_URL,
      reason: `tami4 lamp override: activeSku=${activeSku} is filter product, lamp keyword in message`,
      needsClarification: false,
      clarificationQuestion: null,
      installServiceHint: null,
    };
  }

  // ── Resolve URL (handle duplicate-SKU entries) ───────────────────────────
  // Some SKUs appear in multiple records (e.g. a "main product" record and a
  // "troubleshoot category" record). Prefer the main product record
  // (data_main !== 'תקלות ותחזוקה') when URLs differ.
  const mainRecord =
    withType.find(r => r.data_main !== 'תקלות ותחזוקה') ?? withType[0];

  const url = mainRecord.guide_urls[guideIntent];

  if (!url) {
    // Defensive: available_guide_types claimed this type but guide_urls is empty.
    return low(
      guideIntent,
      `SKU=${activeSku}: available_guide_types claims ${guideIntent} but guide_urls entry is missing`,
      activeSku,
      mainRecord.product_display_name
    );
  }

  const installServiceHint =
    guideIntent === 'install' && mainRecord.data_main === 'טיהור מים תת כיורי'
      ? 'אפשר להתקין לבד לפי המדריך, או לתאם טכנאי מריטל ב-₪350.'
      : null;

  return {
    confidence: 'high',
    guideType: guideIntent,
    matchedSku: activeSku,
    matchedProduct: mainRecord.product_display_name,
    guideUrl: url,
    reason: `exact SKU match: SKU=${activeSku}, type=${guideIntent}`,
    needsClarification: false,
    clarificationQuestion: null,
    installServiceHint,
  };
}
