/**
 * Merital recommendation policy map.
 *
 * This is PURE POLICY — which product to recommend for each
 * (use_case, install_constraint, budget_tier) combination.
 *
 * It does NOT contain prices, titles, or availability. Those come from
 * the catalog (product-knowledge.json + Supabase) at lookup time.
 *
 * Maintenance:
 * - Update this file when Yaakov decides to change a hero product
 * - SKUs here must be real SKUs from the active catalog
 * - Prices are NOT here — they're fetched live
 */

import type {
  UseCase,
  InstallConstraint,
  BudgetTier,
  Tami4Slot,
  Tami4Family,
  DecisionInput,
  ProductRecommendation,
  LookupOptions,
} from '../../core/decision/types';

type PolicySlot = {
  primary: string;
  alternative?: string;
  reason: string;
};

// Tami4 policy: keyed by (tami4_slot, budget_tier).
// install_constraint is irrelevant for Tami4 — these are replacement parts.
// tami4_family acts as an OVERRIDE: when set to tami4_edge, the uv_lamp slot
// switches to the Edge-specific lamp SKU (NRNKJDXEBK).
const TAMI4_POLICY: Partial<Record<Tami4Slot, Partial<Record<BudgetTier, PolicySlot>>>> = {
  filter_only: {
    budget: {
      primary: 'O0BRQNZFRU',
      reason: 'סנן פחם בלוק לתמי 4 בייסיק — הזול ביותר',
    },
    mid: {
      primary: 'FPB',
      alternative: '37TM400',
      reason: 'מסנן FPB התואם פרימו/פמלי/באבל; חלופה: SmartFilter',
    },
    premium: {
      primary: 'C729H2F5HI',
      reason: 'זוג מסנני FPB — לשנה שלמה ללא מנורה',
    },
    unspecified: {
      primary: 'O0BRQNZFRU',
      alternative: 'FPB',
      reason: 'בייסיק זול, FPB איכותי יותר',
    },
  },
  set_with_uv: {
    budget: {
      primary: 'YWP36KEBA7',
      reason: 'סט פילטר ומנורה תואמים — הזול ביותר',
    },
    mid: {
      primary: 'Z3IY86D2SW',
      reason: 'סט מסנן FPB ומנורה — הסט הפופולרי, מחליפים פעם בשנה',
    },
    premium: {
      primary: 'Z3IY86D2SW',
      reason: 'סט מסנן FPB ומנורה — הסט המומלץ',
    },
    unspecified: {
      primary: 'Z3IY86D2SW',
      reason: 'סט מסנן FPB ומנורה — הסט הפופולרי ביותר',
    },
  },
  annual_set: {
    budget: {
      primary: 'VYWZE7SLK9',
      reason: 'סט שנתי — זוג סננים ומנורה',
    },
    mid: {
      primary: 'QULITC6H6P',
      reason: 'סט שנתי FPB — זוג מסננים ומנורה',
    },
    premium: {
      primary: 'QULITC6H6P',
      reason: 'סט שנתי FPB — הערכה המלאה לשנה',
    },
    unspecified: {
      primary: 'QULITC6H6P',
      alternative: 'VYWZE7SLK9',
      reason: 'סט שנתי FPB עם מנורה',
    },
  },
  uv_lamp: {
    budget: {
      primary: 'AX78A1ZMSP',
      reason: 'מנורת UV תואמת לתמי 4',
    },
    mid: {
      primary: 'LK3OOZ2CSA',
      reason: 'מנורת UV מקורית — איכות גבוהה',
    },
    premium: {
      primary: 'LK3OOZ2CSA',
      reason: 'מנורת UV מקורית',
    },
    unspecified: {
      primary: 'AX78A1ZMSP',
      alternative: 'LK3OOZ2CSA',
      reason: 'תואמת זולה, מקורית איכותית יותר',
    },
  },
  bypass: {
    budget: {
      primary: 'tami4wo1',
      reason: 'מעקף וערכת החלפה תואם תמי 4',
    },
    mid: {
      primary: 'tami4wo2',
      reason: 'מעקף וערכת החלפה שנתית — זוג',
    },
    premium: {
      primary: 'tami4wo2',
      reason: 'מעקף וערכת החלפה שנתית',
    },
    unspecified: {
      primary: 'tami4wo1',
      reason: 'מעקף וערכת החלפה',
    },
  },
  faucet: {
    budget: {
      primary: 'E79HC5L8KO',
      reason: 'ברז חשמלי יחיד לתמי 4',
    },
    mid: {
      primary: 'E79HC5L8KO',
      alternative: 'J2TQKWM1ED',
      reason: 'ברז יחיד או כפול',
    },
    premium: {
      primary: 'J2TQKWM1ED',
      reason: 'ברז חשמלי כפול',
    },
    unspecified: {
      primary: 'E79HC5L8KO',
      reason: 'ברז חשמלי יחיד',
    },
  },
  unspecified: {
    budget: {
      primary: 'YWP36KEBA7',
      reason: 'סט פילטר ומנורה — הסט הזול',
    },
    mid: {
      primary: 'Z3IY86D2SW',
      reason: 'סט מסנן FPB ומנורה — הפופולרי',
    },
    premium: {
      primary: 'QULITC6H6P',
      reason: 'סט שנתי FPB — הערכה המלאה',
    },
    unspecified: {
      primary: 'Z3IY86D2SW',
      alternative: 'O0BRQNZFRU',
      reason: 'סט מסנן + מנורה ₪399, או רק פילטר בייסיק ₪89',
    },
  },
};

// use_case → install_constraint → budget_tier → SKU
const POLICY: Partial<
  Record<UseCase, Partial<Record<InstallConstraint, Partial<Record<BudgetTier, PolicySlot>>>>>
> = {
  drinking_water_filtration: {
    no_constraint: {
      budget: {
        primary: 'meri3',
        reason: 'מריטל 3 שלבים — מערכת תקציבית',
      },
      mid: {
        primary: 'G3ARWDIH46',
        reason: 'MicroFilter M9-F2 — מאוזן',
      },
      premium: {
        primary: 'LW066GTE9R',
        reason: 'ROP DOMO 500 — אוסמוזה הפוכה חשמלית',
      },
      unspecified: {
        primary: 'G3ARWDIH46',
        alternative: 'LW066GTE9R',
        reason: 'MicroFilter M9-F2 למחיר סביר, ROP DOMO 500 לפרימיום',
      },
    },
    under_sink_ok: {
      budget: {
        primary: 'meri3',
        reason: 'מריטל 3 שלבים — מערכת סינון בסיסית וזולה, תת-כיורית',
      },
      mid: {
        primary: 'G3ARWDIH46',
        alternative: 'osmo5',
        reason: 'MicroFilter M9-F2 — מערכת 2-שלבית איכותית; חלופה מתקדמת: Merital 5 RO',
      },
      premium: {
        primary: 'LW066GTE9R',
        reason: 'ROP DOMO 500 — מערכת אוסמוזה הפוכה חשמלית (tankless), הכי מתקדם',
      },
      unspecified: {
        primary: 'G3ARWDIH46',
        reason: 'MicroFilter M9-F2 — בחירה מאוזנת במחיר',
      },
    },
    renter_no_drill: {
      budget: {
        primary: 'meri_top',
        reason: 'Merital Top — ללא חור בשיש, התקנה עצמית פשוטה',
      },
      mid: {
        primary: 'meri_top',
        reason: 'Merital Top — ללא קידוח בכלל, מתאים לדירה שכורה',
      },
      premium: {
        primary: 'meri_top',
        reason: 'Merital Top — הפתרון היחיד שלא דורש שום התקנה בדירה שכורה',
      },
      unspecified: {
        primary: 'meri_top',
        reason: 'Merital Top — ללא קידוח, פשוט להתקנה',
      },
    },
    no_installation: {
      budget: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence — נייד, ללא התקנה כלל',
      },
      mid: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence — הכי פשוט, בלי התקנה',
      },
      premium: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence — אין אופציה אחרת ללא התקנה',
      },
      unspecified: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence — הפתרון היחיד ללא התקנה',
      },
    },
  },

  hot_cold_water_bar: {
    countertop_only: {
      budget: {
        primary: 'RATB1RH1X5',
        reason: 'Olympic 3-tap — הבחירה הפופולרית במחיר סביר, עם מנגנון שבת',
      },
      mid: {
        primary: 'RATB1RH1X5',
        alternative: 'Panamera',
        reason: 'Olympic ₪1,199 למחיר סביר; Klearbar Panamera ₪1,690 לפרימיום',
      },
      premium: {
        primary: 'Panamera',
        reason: 'Klearbar Panamera — מיני בר פרימיום על השיש',
      },
      unspecified: {
        primary: 'RATB1RH1X5',
        reason: 'Olympic 3-tap — הבחירה הפופולרית עם מנגנון שבת',
      },
    },
    under_sink_ok: {
      budget: {
        primary: '37kb601w',
        reason: 'Klearbar Cooler — קירור תת-כיורי, 10 ליטר לשעה',
      },
      mid: {
        primary: '37kb601w',
        reason: 'Klearbar Cooler — קירור תת-כיורי',
      },
      premium: {
        primary: 'NYUA0Y8QEE',
        reason: 'מערכת קירור תת-כיורית מאושרת שבת (מכון צומת)',
      },
      unspecified: {
        primary: '37kb601w',
        reason: 'Klearbar Cooler — מערכת קירור תת-כיורית',
      },
    },
    no_constraint: {
      unspecified: {
        primary: 'RATB1RH1X5',
        reason: 'Olympic 3-tap — ברירת המחדל למיני בר',
      },
    },
  },

  whole_house_scale: {
    whole_house_entry: {
      budget: {
        primary: 'ZGEKMEWD23',
        reason: 'אבניתון פלוס — מערכת סיליפוס נגד אבנית, אחרי השעון',
      },
      mid: {
        primary: 'avnitondual',
        reason: 'אבניתון כפול — מערכת דואלית לסינון ומניעת אבנית',
      },
      premium: {
        primary: 'sapir-alpha',
        reason: 'עמיעד ספיר אלפא — מערכת מניעת אבנית מתקדמת',
      },
      unspecified: {
        primary: 'avnitondual',
        reason: 'אבניתון כפול — הפתרון הסטנדרטי לבית שלם',
      },
    },
    no_constraint: {
      budget: {
        primary: 'ZGEKMEWD23',
        reason: 'אבניתון פלוס — פתרון תקציבי נגד אבנית',
      },
      mid: {
        primary: 'avnitondual',
        reason: 'אבניתון כפול — מאוזן',
      },
      premium: {
        primary: 'sapir-alpha',
        reason: 'עמיעד ספיר אלפא — פרימיום',
      },
      unspecified: {
        primary: 'avnitondual',
        reason: 'אבניתון כפול — סטנדרט',
      },
    },
  },

  appliance_scale: {
    no_constraint: {
      unspecified: {
        primary: 'avnit4',
        reason: 'Avnit4 — פתרון ייעודי למכונת כביסה / מדיח',
      },
      budget: {
        primary: 'avnit4',
        reason: 'Avnit4 — הפתרון הזול ביותר',
      },
      mid: {
        primary: 'avnit4',
        reason: 'Avnit4 — הפתרון הסטנדרטי',
      },
      premium: {
        primary: 'avnit4',
        reason: 'Avnit4 — אין פרימיום ייעודי',
      },
    },
  },

  ro_system: {
    under_sink_ok: {
      budget: {
        primary: 'osmo5',
        reason: 'מריטל 5 שלבים — RO ידני תקציבי',
      },
      mid: {
        primary: '4RW23P61K4',
        reason: 'Aquaphor OSMO PRO 100 — RO קומפקטי מאוזן',
      },
      premium: {
        primary: 'LW066GTE9R',
        reason: 'ROP DOMO 500 — RO חשמלי tankless, הדגל',
      },
      unspecified: {
        primary: '4RW23P61K4',
        reason: 'Aquaphor OSMO PRO 100 — ברירת מחדל RO',
      },
    },
    renter_no_drill: {
      budget: {
        primary: '22VN9ARUUX',
        reason: 'Aquaphor Morion RO-101S — RO עם ברז משולב',
      },
      mid: {
        primary: '22VN9ARUUX',
        reason: 'Aquaphor Morion RO-101S — RO עם ברז משולב',
      },
      premium: {
        primary: '22VN9ARUUX',
        reason: 'Aquaphor Morion RO-101S — RO פרימיום ללא קידוח',
      },
      unspecified: {
        primary: '22VN9ARUUX',
        reason: 'Aquaphor Morion RO-101S — RO לדירה שכורה',
      },
    },
    no_constraint: {
      budget: {
        primary: 'osmo5',
        reason: 'מריטל 5 שלבים — RO ידני תקציבי',
      },
      mid: {
        primary: '4RW23P61K4',
        reason: 'Aquaphor OSMO PRO 100 — RO קומפקטי מאוזן',
      },
      premium: {
        primary: 'LW066GTE9R',
        reason: 'ROP DOMO 500 — RO חשמלי tankless, הדגל',
      },
      unspecified: {
        primary: '4RW23P61K4',
        alternative: 'LW066GTE9R',
        reason: 'Aquaphor OSMO PRO 100 למחיר סביר, ROP DOMO 500 לפרימיום',
      },
    },
  },

  pitcher_portable: {
    no_installation: {
      unspecified: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence — הקנקן הראשי',
      },
      budget: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence',
      },
      mid: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence',
      },
      premium: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence',
      },
    },
    no_constraint: {
      unspecified: {
        primary: 'D9392HX9K3',
        reason: 'קנקן Aquaphor Provence',
      },
    },
  },

  aquarium: {
    no_constraint: {
      unspecified: {
        primary: 'osmo_fish3',
        reason: 'אוסמוזה לאקווריום — מערכת ייעודית',
      },
    },
  },
};

// When the customer explicitly names a brand/model, bypass the use_case lookup
// and return that product directly. The slot-extractor sets family_hint to the
// brand name when the customer mentions it; without this map the decision map
// ignores family_hint and falls to a generic default (e.g. "ROP DOMO 500" →
// use_case=ro_system → default Aquaphor OSMO PRO, which is wrong).
const BRAND_SKU_MAP: Record<string, string> = {
  'rop domo': 'LW066GTE9R',
  'rop domo 500': 'LW066GTE9R',
  'aquaphor osmo pro': '4RW23P61K4',
  'osmo pro': '4RW23P61K4',
  'aquaphor morion': '22VN9ARUUX',
  'morion': '22VN9ARUUX',
  'ro-101s': '22VN9ARUUX',
  'microfilter m9': 'G3ARWDIH46',
  'm9-f2': 'G3ARWDIH46',
  'olympic': 'RATB1RH1X5',
  'klearbar panamera': 'Panamera',
  'panamera': 'Panamera',
  'ספיר אלפא': 'sapir-alpha',
  'sapir alpha': 'sapir-alpha',
  'אבניתון כפול': 'avnitondual',
  'avnitron': 'avnitondual',
};

/**
 * Scan a constraint policy for the first SKU not in excludeSkus.
 * Iterates budget tiers in order, then checks alternative slots.
 * Returns null when the entire category is exhausted.
 */
function findAlternativeInPolicy(
  constraintPolicy: Partial<Record<BudgetTier, PolicySlot>>,
  excludeSkus: string[]
): PolicySlot | null {
  const excludeSet = new Set(excludeSkus);
  const seen = new Set<string>();

  for (const tier of ['budget', 'mid', 'premium', 'unspecified'] as const) {
    const s = constraintPolicy[tier];
    if (!s) continue;
    if (!excludeSet.has(s.primary) && !seen.has(s.primary)) {
      seen.add(s.primary);
      return s;
    }
    seen.add(s.primary);
    if (s.alternative && !excludeSet.has(s.alternative) && !seen.has(s.alternative)) {
      seen.add(s.alternative);
      return { primary: s.alternative, reason: s.reason };
    }
    if (s.alternative) seen.add(s.alternative);
  }

  return null;
}

/**
 * Look up a recommendation for a given decision input.
 * Falls back to 'clarify' when confidence is too low or use_case is unknown.
 *
 * @param options  excludeSkus: SKUs already shown (skip them); refinementMode: skip
 *                 ambiguous clarifying questions (budget shift, alternatives).
 */
export function lookupRecommendation(decision: DecisionInput, options: LookupOptions | string[] = {}): ProductRecommendation {
  // Back-compat: callers passing a plain string[] still work
  const excludeSkus = Array.isArray(options) ? options : (options.excludeSkus ?? []);
  const refinementMode = Array.isArray(options) ? false : (options.refinementMode ?? false);
  const constraintQuestionAsked = Array.isArray(options) ? false : (options.constraintQuestionAsked ?? false);
  // Brand-locked path: customer explicitly named a product — return it directly.
  if (decision.family_hint) {
    const key = decision.family_hint.toLowerCase().trim();
    const brandSku = BRAND_SKU_MAP[key];
    if (brandSku) {
      return {
        action: 'recommend',
        primary_sku: brandSku,
        reasoning: `Locked to named brand: ${decision.family_hint}`,
      };
    }
  }

  // Low confidence → ask a clarifying question
  if (decision.confidence === 'low' || decision.use_case === 'unknown') {
    return {
      action: 'clarify',
      clarifying_question: buildClarifyingQuestion(decision),
      reasoning: 'insufficient signal to pick a product',
    };
  }

  // Ambiguous cases: use_case is clear but one constraint makes a meaningful
  // difference to which product fits. Ask one question even when confidence is high.
  // Skip in refinementMode — customer is already in an established lane (budget shift,
  // alternatives request) and re-asking would feel like the bot forgot the conversation.
  if (!refinementMode) {
    if (
      decision.use_case === 'whole_house_scale' &&
      decision.install_constraint === 'no_constraint'
    ) {
      return {
        action: 'clarify',
        clarifying_question: 'האבנית היא בכל הבית (צנרת, דוד, ברזים) או בעיקר במכשיר ספציפי כמו מדיח, קומקום, או מכונת כביסה?',
        reasoning: 'whole_house_scale with no constraint — whole-house vs appliance changes the product significantly',
      };
    }

    if (
      decision.use_case === 'drinking_water_filtration' &&
      decision.install_constraint === 'no_constraint' &&
      decision.budget_tier === 'unspecified'
    ) {
      // If we already asked this question once and the customer didn't give a renter answer,
      // treat them as under_sink_ok (owner with installation access) and proceed.
      if (constraintQuestionAsked) {
        decision = { ...decision, install_constraint: 'under_sink_ok' };
      } else {
        return {
          action: 'clarify',
          clarifying_question: 'זה לדירה שכורה שאי אפשר לקדוח בה, או שמותר לך להתקין מתחת לכיור?',
          reasoning: 'drinking_water_filtration with no constraint or budget — renter vs owner changes the product',
        };
      }
    }
  }

  // Tami4 uses a separate slot-based lookup (install_constraint is irrelevant).
  if (decision.use_case === 'tami4_replacement') {
    return lookupTami4(decision, excludeSkus);
  }

  const useCasePolicy = POLICY[decision.use_case];
  if (!useCasePolicy) {
    return { action: 'fallback', reasoning: `no policy for use_case=${decision.use_case}` };
  }

  // Try constraint → fallback to no_constraint
  const constraintPolicy =
    useCasePolicy[decision.install_constraint] ?? useCasePolicy['no_constraint'];
  if (!constraintPolicy) {
    return { action: 'fallback', reasoning: `no policy for constraint=${decision.install_constraint}` };
  }

  // Try budget tier → fallback to unspecified
  const slot = constraintPolicy[decision.budget_tier] ?? constraintPolicy['unspecified'];
  if (!slot) {
    return { action: 'fallback', reasoning: `no slot for budget=${decision.budget_tier}` };
  }

  // Alternatives mode: primary already shown — find next non-excluded option
  if (excludeSkus.length > 0 && excludeSkus.includes(slot.primary)) {
    const alt = findAlternativeInPolicy(constraintPolicy, excludeSkus);
    if (!alt) {
      return {
        action: 'no_more_options',
        reasoning: 'all catalog options in this category already shown',
      };
    }
    return {
      action: 'recommend',
      primary_sku: alt.primary,
      reasoning: alt.reason,
    };
  }

  return {
    action: 'recommend',
    primary_sku: slot.primary,
    alternative_sku: slot.alternative,
    reasoning: slot.reason,
  };
}

// Families that use FPB filters — i.e. NOT the Basic model.
// The Basic filter (O0BRQNZFRU) is only compatible with the תמי 4 בייסיק.
// Primo, Family, BubbleBar, and Edge all use FPB.
const FPB_FAMILIES: Tami4Family[] = ['tami4_primo', 'tami4_family', 'tami4_bubblebar', 'tami4_edge'];

/**
 * Apply family-specific overrides AFTER the generic slot lookup.
 *
 * Two rules today:
 *  1. Edge UV lamp → different SKU (NRNKJDXEBK).
 *  2. filter_only + known non-Basic family → FPB, not the Basic filter.
 *     The Basic filter is incompatible with Primo/Family/BubbleBar/Edge.
 *     If we know the family, recommending the wrong filter is an error,
 *     not a budget trade-off. There is no cheaper compatible option for
 *     these models — FPB *is* the entry-level compatible filter.
 */
function applyTami4FamilyOverride(slot: PolicySlot, tami4_slot: Tami4Slot, family: Tami4Family): PolicySlot {
  // Rule 1: Edge-specific UV lamp SKU
  if (family === 'tami4_edge' && tami4_slot === 'uv_lamp') {
    return { primary: 'NRNKJDXEBK', reason: 'מנורת UV ייעודית לתמי 4 Edge' };
  }

  // Rule 2: filter_only + known non-Basic family → FPB
  // Only overrides when the slot would otherwise give the Basic filter.
  // If the slot already resolved to FPB or the premium pair (C729H2F5HI), leave it.
  if (tami4_slot === 'filter_only' && FPB_FAMILIES.includes(family)) {
    if (slot.primary === 'O0BRQNZFRU') {
      return { primary: 'FPB', reason: 'מסנן FPB — התואם לפרימו / פמלי / באבל' };
    }
  }

  return slot;
}

function lookupTami4(decision: DecisionInput, excludeSkus: string[] = []): ProductRecommendation {
  // Guard: filter replacement with no Tami4 model specified.
  // Recommending the wrong filter is a real error — Basic filter (O0BRQNZFRU) is
  // only compatible with תמי 4 בייסיק. Primo / Family / BubbleBar / Edge all need FPB.
  // With tami4_generic we don't know which the customer has, so we must ask first.
  if (decision.tami4_slot === 'filter_only' && decision.tami4_family === 'tami4_generic') {
    return {
      action: 'clarify',
      clarifying_question: 'איזה דגם יש לך — פרימו, פמילי, באבל, אדג׳, או בייסיק?',
      reasoning: 'filter_only without tami4_family — must confirm model before recommending',
    };
  }

  const slotPolicy = TAMI4_POLICY[decision.tami4_slot] ?? TAMI4_POLICY['unspecified'];
  if (!slotPolicy) {
    return { action: 'fallback', reasoning: `no Tami4 policy for slot=${decision.tami4_slot}` };
  }
  const raw = slotPolicy[decision.budget_tier] ?? slotPolicy['unspecified'];
  if (!raw) {
    return { action: 'fallback', reasoning: `no Tami4 slot for budget=${decision.budget_tier}` };
  }
  const slot = applyTami4FamilyOverride(raw, decision.tami4_slot, decision.tami4_family);

  // Alternatives mode: if primary already shown, try alternative
  if (excludeSkus.length > 0 && excludeSkus.includes(slot.primary)) {
    if (slot.alternative && !excludeSkus.includes(slot.alternative)) {
      return { action: 'recommend', primary_sku: slot.alternative, reasoning: slot.reason };
    }
    return {
      action: 'no_more_options',
      reasoning: 'all Tami4 options for this slot already shown',
    };
  }

  return {
    action: 'recommend',
    primary_sku: slot.primary,
    alternative_sku: slot.alternative,
    reasoning: slot.reason,
  };
}

function buildClarifyingQuestion(decision: DecisionInput): string {
  if (decision.use_case === 'unknown') {
    return 'מה אתה מחפש בדיוק? מערכת טיהור, מיני בר, משהו נגד אבנית, או משהו אחר?';
  }
  if (decision.use_case === 'drinking_water_filtration' && decision.install_constraint === 'no_constraint') {
    return 'זה לבית פרטי או לדירה שכורה? (משפיע על סוג ההתקנה)';
  }
  if (decision.use_case === 'hot_cold_water_bar' && decision.install_constraint === 'no_constraint') {
    return 'אתה מעדיף משהו על השיש או מתחת לכיור?';
  }
  return 'תן לי עוד פרט אחד ואני אמצא לך את המתאים.';
}
