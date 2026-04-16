import { generateObject } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { z } from 'zod';
import type { ConversationTurn } from '../types';
import type { DecisionInput } from './types';

function resolveModel() {
  const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  const [provider, ...rest] = id.split('/');
  const model = rest.join('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown model: ${id}`);
}

const DecisionSchema = z.object({
  use_case: z.enum([
    'drinking_water_filtration',
    'hot_cold_water_bar',
    'whole_house_scale',
    'appliance_scale',
    'ro_system',
    'pitcher_portable',
    'tami4_replacement',
    'aquarium',
    'coffee_machine',
    'unknown',
  ]).describe('What kind of product the customer needs'),
  install_constraint: z.enum([
    'renter_no_drill',
    'no_installation',
    'under_sink_ok',
    'countertop_only',
    'whole_house_entry',
    'no_constraint',
  ]).describe('Installation limits mentioned by customer'),
  budget_tier: z.enum(['budget', 'mid', 'premium', 'unspecified'])
    .describe('Budget preference'),
  family_hint: z.string().nullable()
    .describe('Brand or model name mentioned (Tami4, Aquaphor, Sapir, etc.), or null'),
  tami4_slot: z.enum([
    'filter_only',
    'set_with_uv',
    'annual_set',
    'uv_lamp',
    'bypass',
    'faucet',
    'unspecified',
  ]).describe('Tami4 part type. Only meaningful if use_case = tami4_replacement'),
  tami4_family: z.enum([
    'tami4_primo',
    'tami4_family',
    'tami4_bubblebar',
    'tami4_edge',
    'tami4_generic',
  ]).describe('Tami4 model variant. Default to tami4_generic if not specified'),
  confidence: z.enum(['high', 'medium', 'low'])
    .describe('How certain you are. Low = ambiguous message, needs clarification'),
  raw_reasoning: z.string()
    .describe('One sentence explaining your interpretation'),
});

const SYSTEM_PROMPT = `Extract structured slots from an Israeli customer's water filtration shopping request.

USE CASES:
- drinking_water_filtration: cleaner/tastier drinking water (general)
- hot_cold_water_bar: hot/cold water bar (mini bar) — "מיני בר", "בר מים חם קר"
- whole_house_scale: scale prevention for pipes/boiler — "אבנית בבית", "כל הבית"
- appliance_scale: scale for specific appliance — washer, kettle
- ro_system: explicit reverse osmosis — "אוסמוזה"
- pitcher_portable: portable pitcher jug ONLY — "קנקן", "Brita", "Aquaphor Provence". NEVER use for "מערכת/מסנן על השיש" or "לשיש" — those describe the ₪499 countertop plumbed filter unit (→ drinking_water_filtration + renter_no_drill)
- tami4_replacement: existing Tami4 needs filters — "יש לי תמי 4", "פילטרים לתמי"
- aquarium: for fish tank
- coffee_machine: filter for coffee machine
- unknown: unclear request

INSTALL CONSTRAINTS:
- renter_no_drill: rental apartment, can't drill counter — "דירה שכורה", "בלי לקדוח"
- no_installation: wants zero installation — "בלי התקנה כלל"
- under_sink_ok: standard under-sink is fine (default for most homes)
- countertop_only: wants on-counter (mini bar typically)
- whole_house_entry: install at water main / whole-house scope — "בכניסה לבית", "בכל הבית", "בכל הצנרת", "בכל הברזים" (when context is scale, not taste)
- no_constraint: not mentioned

BUDGET TIERS:
- budget: said cheap/simple/basic — "זול", "פשוט", "לא יקר"
- mid: said standard/balanced — "סטנדרטי", "רגיל"
- premium: said best/quality — "הכי טוב", "איכותי", "פרימיום"
- unspecified: not mentioned

CONFIDENCE:
- high: clear use case AND clear constraint (or default fits)
- medium: use case clear, constraint/budget unclear
- low: use case itself is ambiguous or multiple possible

DEFAULTING (important):
- If the customer mentions an install constraint (renter, no drill, no installation, under sink) but does NOT name the product type, default use_case to "drinking_water_filtration" with confidence=medium. Drinking water is the most common ask. Do NOT return "unknown" just because the product wasn't named.
- Only return use_case=unknown for genuinely unrelated or empty messages ("hi", "I have a question").
- "יש לי בעיה עם המים" / "מים לא טעימים" / "מים יותר טעימים" → drinking_water_filtration (high confidence).
- "בלי קידוח" / "דירה שכורה" alone → drinking_water_filtration + renter_no_drill (medium).
- "בלי התקנה" alone → pitcher_portable + no_installation (medium). EXCEPTION: if message also mentions "על השיש" or "לשיש", use drinking_water_filtration + renter_no_drill (countertop plumbed unit, not a pitcher).
- CRITICAL: "זה בכל הברזים" / "בכל ברזי הבית" / "בכל הבית" in the context of TASTE or SMELL complaints → still drinking_water_filtration (not whole_house_scale). Scale is a minerals/buildup problem, NOT a taste/smell problem. If conversation history mentions chlorine taste, bad smell, or off-taste, always use drinking_water_filtration even if "כל הבית" is mentioned.
- whole_house_scale is ONLY for scale buildup in pipes/boiler/appliances ("אבנית בצנרת", "אבנית בדוד"), NOT for taste or smell issues.
- CRITICAL (scale scope): If the message contains a house-scope signal ("כל הבית", "בכל הבית", "בדוד", "בצנרת", "בכל הברזים") AND also mentions appliance examples like "קומקום" or "מקלחת" or "מדיח" — the house-scope signal wins. Use whole_house_scale + whole_house_entry, NOT appliance_scale. Only use appliance_scale when there is NO house-scope signal and the message mentions a specific single appliance.

BRAND-TO-USE-CASE MAPPING (apply when the customer mentions one of these by name):
- "Aquaphor Morion" / "Morion" / "RO-101S" → use_case=drinking_water_filtration, install_constraint=renter_no_drill (this is the renter-friendly RO with combined faucet, no drilling)
- "Aquaphor OSMO Pro" / "OSMO Pro" → use_case=ro_system, install_constraint=under_sink_ok
- "Aquaphor Crystal A" / "Crystal A" → use_case=drinking_water_filtration, install_constraint=under_sink_ok
- "ROP DOMO" / "ROP DOMO 500" → use_case=ro_system, install_constraint=under_sink_ok
- "MicroFilter M9" / "M9-F2" → use_case=drinking_water_filtration, install_constraint=under_sink_ok
- "MicroFilter U1" / "U1" → use_case=drinking_water_filtration, install_constraint=under_sink_ok
- "Avnitron" / "אבניתון" → use_case=whole_house_scale
- "Sapir Alpha" / "ספיר אלפא" → use_case=whole_house_scale, budget_tier=premium
- "KalyxX" / "Klearbar" / "Klearbar Panamera" → use_case=hot_cold_water_bar
- "Olympic" (mini bar) → use_case=hot_cold_water_bar
- "Aquaphor Provence" / קנקן Aquaphor → use_case=pitcher_portable, install_constraint=no_installation

For brand-name queries, set confidence=high — the brand anchors the use_case unambiguously.

HISTORY LABELING:
- History lines labeled "Customer:" = actual customer statements → extract constraints and preferences from these.
- History lines labeled "Bot (context only):" = what the bot said → do NOT treat these as customer confirmations.
  The bot may have asked clarifying questions ("?האם אתה שוכר דירה") or framed options — this does NOT mean the
  customer confirmed any constraint. Only extract constraints from "Customer:" lines.

TAMI4 SLOT EXTRACTION (when use_case = tami4_replacement):
You MUST also extract tami4_slot and tami4_family for any Tami4 message.

tami4_slot rules:
- "רק פילטר" / "רק מסנן" / "רק סנן" / "בלי מנורה" / "בלי UV" / "סנן פחם" → filter_only
- "סט מלא" / "סט עם מנורה" / "סט פילטר ומנורה" / "פילטר וגם מנורה" / "ערכה מלאה" → set_with_uv
- "סט שנתי" / "זוג מסננים" / "ערכה שנתית" / "סט לשנה" → annual_set
- "רק מנורה" / "רק מנורת UV" / "מנורה חדשה" → uv_lamp
- "החלפתי כבר את המנורה" / "החלפתי מנורה" → filter_only (lamp already done, only filter left)
- "החלפתי כבר את הפילטר" / "החלפתי מסנן" → uv_lamp (filter already done, only lamp left)
- "מעקף" → bypass
- "ברז" / "ברז דולף" / "ברז להחלפה" → faucet
- Generic Tami4 question without specifics → unspecified (will default to set_with_uv hero)

tami4_family rules (model variant):
- "פרימו" / "primo" → tami4_primo
- "פמלי" / "פמילי" / "family" → tami4_family
- "באבל" / "באבלבר" / "bubble" → tami4_bubblebar
- "אדג" / "edge" → tami4_edge
- "ישן" / "old" / no model named → tami4_generic

For NON-Tami4 messages: set tami4_slot=unspecified, tami4_family=tami4_generic.

Return ONLY the structured JSON.`;

// Brand-name → family_hint overrides. When the customer explicitly names a
// product by brand, the LLM sometimes maps it to use_case/constraint but
// leaves family_hint=null. The decision map uses family_hint to return the
// named product directly (via BRAND_SKU_MAP) rather than falling to a default.
// Applied BEFORE the Tami4 part overrides so both can coexist.
const BRAND_HINT_OVERRIDES: Array<[RegExp, string]> = [
  [/ROP\s*DOMO/i,                          'ROP DOMO'],
  [/OSMO\s*Pro/i,                          'OSMO Pro'],
  [/Morion/i,                              'Morion'],
  [/Aquaphor\s*Provence|קנקן\s*Aquaphor/i, 'Aquaphor Provence'],
  [/MicroFilter\s*M9|M9-F2/i,              'MicroFilter M9'],
  [/ספיר\s*אלפא|Sapir\s*Alpha/i,           'Sapir Alpha'],
  [/אבניתון\s*כפול/i,                       'אבניתון כפול'],
  [/KalyxX/i,                              'KalyxX'],
  [/(?:^|[\s,])Olympic(?:\s|,|$)/i,        'Olympic'],
  [/Klearbar\s*Panamera/i,                 'Klearbar Panamera'],
];

// Keywords whose presence in a short message signals a new category — meaning
// the slot extractor must NOT be gated even when an established use_case exists.
// Covers: category pivots, Tami4 model names, scale/RO/bar/pitcher/aquarium triggers.
const NEW_CATEGORY_KEYWORDS =
  /אבנית|אוסמוזה|osmosis|\bRO\b|מיני\s*בר|בר\s*מים|קנקן|בריטה|provence|תמי\s*4|תמי4|טמי\s*4|טמי4|tami\s*?4|פרימו|primo|פמלי|פמילי|family|באבל|bubble|באבלבר|אדג|edge|בייסיק|basic|אקווריום|דגים|קפה|espresso|coffee|מערכת\s*חדשה|פילטר.*חדש|מים\s*נגד|דירה\s*שכורה|בלי\s*קידוח/i;

/**
 * Returns true when the LLM slot-extraction call can be safely skipped.
 *
 * Skip when ALL THREE hold:
 *  1. A use_case lane is already established from a prior turn.
 *  2. The message is short (≤8 words) — no room to introduce a new category.
 *  3. The message contains no new-category keywords that would signal a pivot.
 *
 * This prevents the LLM from hallucinating a new use_case by "reading" the
 * bot's own prior Hebrew text that appears in the history window.
 */
export function shouldSkipExtraction(
  message: string,
  establishedUseCase: string | undefined,
): boolean {
  if (!establishedUseCase || establishedUseCase === 'unknown') return false;
  // Budget-shift synthetic messages from product-followup-handler must always
  // run extraction so the decision map picks up the new budget tier.
  if (message.includes('[budget=')) return false;
  // Any new-category signal → must not gate
  if (NEW_CATEGORY_KEYWORDS.test(message)) return false;
  const wordCount = message.trim().split(/\s+/).filter(Boolean).length;
  return wordCount <= 8;
}

// Hard pre-overrides for inferences that the LLM gets wrong stochastically.
// These cover cases where misclassification is dangerous (recommending the
// part the customer JUST replaced). Applied AFTER the LLM call.
function applyHardOverrides(message: string, decision: DecisionInput, confirmedInstallConstraint?: string | null): DecisionInput {
  // Confirmed constraint override — always at the top, before all other overrides.
  // If the customer explicitly stated their install situation in a prior turn, the
  // LLM must not silently override it based on noisy transcript signals.
  if (confirmedInstallConstraint && decision.install_constraint !== confirmedInstallConstraint) {
    decision = {
      ...decision,
      install_constraint: confirmedInstallConstraint as DecisionInput['install_constraint'],
      raw_reasoning: `override: confirmed_install_constraint=${confirmedInstallConstraint} (customer stated explicitly in prior turn)`,
    };
  }

  // "על השיש" / "לשיש" in a water-filter context = the ₪499 countertop plumbed
  // filter unit (meri_top), NOT a portable pitcher jug (קנקן).
  // The LLM sees "על השיש" (on-counter, no drilling) and infers pitcher_portable
  // because pitchers are also no-install countertop items. Override it:
  // a "מערכת/מסנן על השיש" connects to the tap and is a proper filter — renter-friendly
  // but NOT a free-standing pitcher.
  if (
    /(?:על\s*ה?שיש|לשיש)/i.test(message) &&
    decision.use_case === 'pitcher_portable'
  ) {
    return {
      ...decision,
      use_case: 'drinking_water_filtration',
      install_constraint: 'renter_no_drill',
      confidence: 'high',
      raw_reasoning: 'override: "על השיש"/"לשיש" = countertop plumbed filter (meri_top), not a portable pitcher (קנקן)',
    };
  }

  // Brand-name lock: if the customer names a specific product, set family_hint
  // so the decision map can route to it directly (bypasses use_case lookup).
  if (!decision.family_hint) {
    for (const [re, hint] of BRAND_HINT_OVERRIDES) {
      if (re.test(message)) {
        decision = { ...decision, family_hint: hint };
        break;
      }
    }
  }

  // "הנורה מהבהבת" / "הנורה אדומה" = Tami4 filter indicator light blinking.
  // In everyday Hebrew "נורה" means both the UV lamp AND the indicator light.
  // When a blinking/red indicator is mentioned WITHOUT explicit "UV" or "מנורת",
  // the customer means the filter needs replacement — NOT that they want to buy a lamp.
  if (
    /(?:נורה|אור|אינדיקטור).*(?:מהבהב|אדומ)|(?:מהבהב|אדומ).*(?:נורה|אור)/i.test(message) &&
    !/(?:\bUV\b|מנורת|אולטרה\s*וולט)/i.test(message) &&
    decision.use_case === 'tami4_replacement'
  ) {
    return { ...decision, tami4_slot: 'filter_only', confidence: 'high', raw_reasoning: 'override: blinking/red indicator = filter replacement needed, not UV lamp purchase' };
  }

  // "החלפתי כבר את המנורה" → customer replaced the lamp, needs FILTER
  if (/החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)מנורה/i.test(message)) {
    return { ...decision, use_case: 'tami4_replacement', tami4_slot: 'filter_only', confidence: 'high', raw_reasoning: 'override: lamp already replaced → filter_only' };
  }
  // "החלפתי כבר את הפילטר" → customer replaced the filter, needs LAMP
  // Exception: if the complaint is taste/smell AFTER filter replacement, this is
  // troubleshooting — not a lamp purchase. isTami4TasteAfterFilter in
  // product-new-handler handles that path. Skip this override in that case.
  if (
    /החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)(?:פילטר|מסנן|סנן)/i.test(message) &&
    !/(?:(?:ה?)טעם[^.!?\n]{0,20}(?:לא|גרוע|רע|לוואי|מוזר)|(?:לא|גרוע|רע|מוזר)[^.!?\n]{0,20}(?:ה?)טעם|(?:לא\s+)טעימ|ריח\s*(?:רע|כלור|ביצים|טחב)|מים\s*(?:[^.!?\n]{0,15})?(?:לא\s*)(?:טוב|נעימ)|עדיין.*(?:טעם|ריח))/i.test(message)
  ) {
    return { ...decision, use_case: 'tami4_replacement', tami4_slot: 'uv_lamp', confidence: 'high', raw_reasoning: 'override: filter already replaced → uv_lamp' };
  }

  // "אבנית" corrections — LLM sometimes misclassifies scale questions.
  // Case 1: LLM said drinking_water_filtration but message is about scale → correct to whole_house/appliance.
  // Case 2: LLM said whole_house_scale but message only has appliance keywords → correct to appliance_scale.
  // Case 3: LLM said whole_house_scale with low confidence but whole-house keywords are explicit → boost confidence.
  if (
    /אבנית/i.test(message) &&
    !/(?:טעם\s*(?:רע|לוואי|מוזר)|ריח\s*(?:רע|כלור|ביצים|טחב)|מה\s*זה\s*אבנית)/i.test(message)
  ) {
    const wholeHouse = /בכל\s*ה?בית|בצנרת|בדוד(?!\s*שמש)|בכל\s*מקום|כניסה\s*לבית|בצינורות/i.test(message);
    const appliance  = /בקנקן|בכלים|בקומקום|במדיח|במכונה|במקלחת|בדוד\s*שמש/i.test(message);

    if (decision.use_case === 'drinking_water_filtration') {
      if (wholeHouse) {
        return { ...decision, use_case: 'whole_house_scale', confidence: 'high', raw_reasoning: 'override: explicit אבנית without taste/smell + whole-house scope → whole_house_scale' };
      }
      if (appliance) {
        return { ...decision, use_case: 'appliance_scale', confidence: 'high', raw_reasoning: 'override: explicit אבנית without taste/smell + appliance scope → appliance_scale' };
      }
    }

    if (decision.use_case === 'whole_house_scale') {
      // LLM said whole-house but only appliance keywords are present → correct down
      if (appliance && !wholeHouse) {
        return { ...decision, use_case: 'appliance_scale', confidence: 'high', raw_reasoning: 'override: whole_house_scale but only appliance keywords → appliance_scale' };
      }
      // Explicit whole-house scope → set install_constraint to whole_house_entry so the
      // decision map doesn't ask a clarifying question (no_constraint triggers clarification).
      if (wholeHouse) {
        return { ...decision, install_constraint: 'whole_house_entry', confidence: 'high', raw_reasoning: 'override: whole_house_scale + explicit whole-house keywords → whole_house_entry, high confidence' };
      }
    }
  }

  return decision;
}

export async function extractDecisionInput(
  message: string,
  history: ConversationTurn[],
  establishedUseCase?: string,
  confirmedInstallConstraint?: string | null,
  confirmedHomeType?: string | null
): Promise<DecisionInput> {
  // Gate: if the lane is established and the message is a short continuation with
  // no new-category keywords, skip the LLM call entirely to prevent use_case drift
  // caused by the LLM reading the bot's own prior Hebrew text in the history window.
  if (shouldSkipExtraction(message, establishedUseCase)) {
    console.log(`[slot-extractor] gated (established=${establishedUseCase}, words=${message.trim().split(/\s+/).length})`);
    return applyHardOverrides(message, {
      use_case: establishedUseCase as DecisionInput['use_case'],
      install_constraint: (confirmedInstallConstraint as DecisionInput['install_constraint']) ?? 'no_constraint',
      budget_tier: 'unspecified',
      family_hint: null,
      tami4_slot: 'unspecified',
      tami4_family: 'tami4_generic',
      confidence: 'high',
      raw_reasoning: 'gated: short continuation with established use_case — LLM skipped',
    }, confirmedInstallConstraint);
  }

  const historyText = history.slice(-6)
    .map(t => `${t.role === 'user' ? 'Customer' : 'Bot (context only)'}: ${t.content.slice(0, 200)}`)
    .join('\n');

  const contextNote = establishedUseCase
    ? `\n[Established context: customer previously confirmed need for "${establishedUseCase}". Default to this use_case unless the current message clearly pivots to a different category.]\n`
    : '';

  // Build a confirmed-state block so the LLM does not waste inference effort
  // re-deriving something the customer already stated explicitly.
  let confirmedBlock = '';
  if (confirmedInstallConstraint) {
    confirmedBlock += `\n[CONFIRMED INSTALL CONSTRAINT from earlier in this conversation: ${confirmedInstallConstraint}]`;
    confirmedBlock += `\nDo NOT override this. The customer explicitly stated it. Use this value for install_constraint.`;
  }
  if (confirmedHomeType) {
    confirmedBlock += `\n[CONFIRMED HOME TYPE: ${confirmedHomeType}]`;
    if (confirmedHomeType === 'private_house') {
      confirmedBlock += `\nThis customer owns a private house. Do NOT infer renter_no_drill unless they explicitly say they cannot drill in the CURRENT message.`;
    }
  }

  try {
    const { object } = await generateObject({
      model: resolveModel(),
      schema: DecisionSchema,
      system: SYSTEM_PROMPT + confirmedBlock,
      prompt: historyText
        ? `${contextNote}Recent history:\n${historyText}\n\nCurrent message: ${message}`
        : `${contextNote}Current message: ${message}`,
    });
    return applyHardOverrides(message, object, confirmedInstallConstraint);
  } catch (err) {
    console.error('[slot-extractor] error:', err);
    return {
      use_case: 'unknown',
      install_constraint: 'no_constraint',
      budget_tier: 'unspecified',
      family_hint: null,
      tami4_slot: 'unspecified',
      tami4_family: 'tami4_generic',
      confidence: 'low',
      raw_reasoning: 'extraction failed',
    };
  }
}
