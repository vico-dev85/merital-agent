import fs from 'node:fs';
import path from 'node:path';

const KNOWLEDGE_PATH = path.join(
  process.cwd(),
  'lib',
  'agents',
  'tenants',
  'merital',
  'knowledge',
  'product-knowledge.json'
);

export type ProductKnowledgeItem = {
  sku: string;
  title: string;
  price_ils: number | null;
  item_type: string;
  youtube_url: string | null;
  stock: number | null;
  distinguishing: string;
};

export type FamilyGuide = {
  id: string;
  title_he: string;
  source_url: string;
};

export type FamilyFaq = {
  question: string;
  answer: string;
  source_sku: string;
};

export type RecommendationSlot = {
  slot: string;
  label_he: string;
  when_to_choose: string;
  default_product: { sku: string; title: string; price_ils: number | null };
  alternatives: Array<{ sku: string; title: string; price_ils: number | null }>;
};

export type ProductKnowledgeFamily = {
  family_id: string;
  family_name_he: string;
  hero_product: {
    sku: string;
    title: string;
    price_ils: number | null;
    item_type: string;
  };
  products: ProductKnowledgeItem[];
  guides: FamilyGuide[];
  faq_items: FamilyFaq[];
  compatibility_families: string[];
};

export type FamilyWithMenu = ProductKnowledgeFamily & {
  recommendation_menu: RecommendationSlot[];
};

function buildMenu(family: ProductKnowledgeFamily): RecommendationSlot[] {
  const byType = new Map<string, ProductKnowledgeItem[]>();
  for (const p of family.products) {
    const list = byType.get(p.item_type) ?? [];
    list.push(p);
    byType.set(p.item_type, list);
  }

  const bestDefault = (items: ProductKnowledgeItem[], titleKeyword?: string) => {
    let candidates = items.filter((p) => p.price_ils);
    if (titleKeyword) {
      const matched = candidates.filter((p) => p.title.includes(titleKeyword));
      if (matched.length > 0) candidates = matched;
    }
    return candidates.sort((a, b) => (a.price_ils ?? 999999) - (b.price_ils ?? 999999))[0];
  };
  const pick = (items: ProductKnowledgeItem[] | undefined, titleKeyword?: string) => {
    if (!items || items.length === 0) return null;
    return bestDefault(items, titleKeyword) ?? items[0];
  };
  const toRef = (p: ProductKnowledgeItem) => ({ sku: p.sku, title: p.title, price_ils: p.price_ils });

  let slots: RecommendationSlot[] = [];

  const filterOnly = byType.get('filter_only');
  if (filterOnly && filterOnly.length > 0) {
    const def = pick(filterOnly)!;
    slots.push({
      slot: 'filter_only',
      label_he: 'רק מסנן (בלי מנורה)',
      when_to_choose: 'הלקוח רוצה רק מסנן פחם להחלפה, בלי מנורת UV. הפתרון הזול ביותר.',
      default_product: toRef(def),
      alternatives: filterOnly.filter((p) => p.sku !== def.sku).slice(0, 2).map(toRef),
    });
  }

  const setUv = byType.get('set_with_uv');
  if (setUv && setUv.length > 0) {
    const def = pick(setUv)!;
    slots.push({
      slot: 'set_with_uv',
      label_he: 'סט מסנן + מנורת UV',
      when_to_choose: 'ברירת המחדל הפופולרית. כולל מסנן FPB + נורת UV. מחליפים פעם בשנה.',
      default_product: toRef(def),
      alternatives: setUv.filter((p) => p.sku !== def.sku).slice(0, 2).map(toRef),
    });
  }

  const annual = byType.get('annual_set');
  if (annual && annual.length > 0) {
    const def = pick(annual)!;
    slots.push({
      slot: 'annual_set',
      label_he: 'סט שנתי מלא (זוג מסננים + מנורה)',
      when_to_choose: 'סט מלא לשנה עם 2 מסננים ומנורת UV. יותר יקר אבל מכסה הכל.',
      default_product: toRef(def),
      alternatives: annual.filter((p) => p.sku !== def.sku).slice(0, 2).map(toRef),
    });
  }

  const lamp = byType.get('uv_lamp');
  if (lamp && lamp.length > 0) {
    const def = pick(lamp, 'מנורת')!;
    slots.push({
      slot: 'uv_lamp',
      label_he: 'רק מנורת UV',
      when_to_choose: 'הלקוח כבר החליף מסנן ורוצה רק את המנורה.',
      default_product: toRef(def),
      alternatives: lamp.filter((p) => p.sku !== def.sku).slice(0, 2).map(toRef),
    });
  }

  const bypass = byType.get('bypass');
  if (bypass && bypass.length > 0) {
    const def = pick(bypass)!;
    slots.push({
      slot: 'bypass',
      label_he: 'מעקף (תחליף לפילטר הפנימי)',
      when_to_choose: 'הלקוח רוצה לעקוף את המסנן הפנימי ולהשתמש בפילטר חיצוני עם תו תקן.',
      default_product: toRef(def),
      alternatives: bypass.filter((p) => p.sku !== def.sku).slice(0, 2).map(toRef),
    });
  }

  const faucet = byType.get('faucet');
  if (faucet && faucet.length > 0) {
    const def = pick(faucet)!;
    slots.push({
      slot: 'faucet',
      label_he: 'ברז להחלפה',
      when_to_choose: 'הלקוח צריך ברז חדש (שבור/נוזל). לא קשור לפילטרים.',
      default_product: toRef(def),
      alternatives: faucet.filter((p) => p.sku !== def.sku).slice(0, 2).map(toRef),
    });
  }

  // Tami4-style slots (filter_only, set_with_uv, etc.) only make sense for Tami4 families.
  // For non-Tami4, skip to price-tier menus regardless of how many Tami4-style slots matched.
  const isTami4 = family.family_id.startsWith('tami4');
  if (isTami4 && slots.length >= 2) return slots;
  if (!isTami4) slots = []; // clear any false Tami4-style matches for non-Tami4 families

  // Fallback: price-tier menu for non-Tami4 families (main units, systems)
  // CRITICAL: only include actual systems/devices, NOT replacement parts.
  // annual_set is excluded here because in non-Tami4 families it's a replacement
  // cartridge set, not a purchasable system (e.g., siliphos refill for Amiad).
  const partTypes = new Set(['filter', 'filter_only', 'seal', 'uv_lamp', 'bypass', 'annual_set', 'set_with_uv']);
  const servicePatterns = /התקנ|תיקון|שירות|חידוש|ספק כח|מאוורר|רגש|גוף חימום|כפתור|פנל|סורג|פיה/;
  const isSystem = (p: ProductKnowledgeItem) => {
    if (servicePatterns.test(p.title)) return false;
    if (p.item_type === 'other' && (p.price_ils ?? 0) >= 300) return true;
    if ((p.price_ils ?? 0) >= 500) return true;
    if (partTypes.has(p.item_type)) return false;
    return false;
  };
  const allWithPrice = family.products
    .filter((p) => p.price_ils && p.price_ils > 50 && isSystem(p))
    .sort((a, b) => (a.price_ils ?? 0) - (b.price_ils ?? 0));

  // Only build price tiers if we have at least 2 system-level products
  const mainProducts = allWithPrice.filter((p) => (p.price_ils ?? 0) >= 100);
  if (mainProducts.length >= 2) {
    const cheapest = mainProducts[0];
    const mostExpensive = mainProducts[mainProducts.length - 1];
    const mid = mainProducts.length >= 3 ? mainProducts[Math.floor(mainProducts.length / 2)] : null;

    if (cheapest.sku !== mostExpensive.sku) {
      slots.push({
        slot: 'budget',
        label_he: 'אפשרות חסכונית',
        when_to_choose: 'הלקוח מחפש את הפתרון הזול ביותר במשפחה הזו.',
        default_product: toRef(cheapest),
        alternatives: mainProducts.filter((p) => p.sku !== cheapest.sku).slice(0, 1).map(toRef),
      });

      if (mid && mid.sku !== cheapest.sku && mid.sku !== mostExpensive.sku) {
        slots.push({
          slot: 'recommended',
          label_he: 'מומלץ / ביניים',
          when_to_choose: 'ברירת מחדל טובה — יחס מחיר/ביצועים מאוזן.',
          default_product: toRef(mid),
          alternatives: [],
        });
      }

      slots.push({
        slot: 'premium',
        label_he: 'פרימיום',
        when_to_choose: 'הלקוח רוצה את הכי טוב, תקציב לא מגביל.',
        default_product: toRef(mostExpensive),
        alternatives: mainProducts.filter((p) => p.sku !== mostExpensive.sku).slice(-1).map(toRef),
      });
    }
  }

  // Also add replacement parts slot if they exist and we're not a Tami4 family
  const replacements = allWithPrice.filter((p) =>
    p.item_type === 'filter' || p.item_type === 'filter_only' || p.item_type === 'seal'
  );
  if (replacements.length > 0 && !family.family_id.startsWith('tami4')) {
    const def = replacements[0];
    slots.push({
      slot: 'replacement_part',
      label_he: 'חלק חילוף / מסנן להחלפה',
      when_to_choose: 'הלקוח כבר יש לו מערכת ומחפש חלק להחלפה.',
      default_product: toRef(def),
      alternatives: replacements.filter((p) => p.sku !== def.sku).slice(0, 2).map(toRef),
    });
  }

  return slots;
}

let cached: Map<string, FamilyWithMenu> | null = null;

export function loadProductKnowledge(): Map<string, FamilyWithMenu> {
  if (cached) return cached;

  const raw = JSON.parse(
    fs.readFileSync(KNOWLEDGE_PATH, 'utf-8')
  ) as ProductKnowledgeFamily[];

  cached = new Map(
    raw.map((f) => [f.family_id, { ...f, recommendation_menu: buildMenu(f) }])
  );
  return cached;
}

/**
 * Find the family and item entry for a given SKU.
 * Searches all products in all families. Returns null if SKU is not found.
 */
export function findFamilyBySku(sku: string): { family: FamilyWithMenu; item: ProductKnowledgeItem } | null {
  const families = loadProductKnowledge();
  for (const family of families.values()) {
    const item = family.products.find((p) => p.sku === sku);
    if (item) return { family, item };
  }
  return null;
}

// Static map: product name / brand patterns → family_id.
// Used by RAG fallback to narrow search when the customer mentions a specific system they own.
// Ordered from most-specific to least-specific so "תמי 4 פרימו" beats "תמי 4".
const FAMILY_PATTERNS: Array<{ pattern: RegExp; familyId: string }> = [
  // Tami4 — specific models first
  { pattern: /(?:תמי|טמי)\s*4\s*(?:פרימו|primo)/i,        familyId: 'tami4_primo' },
  { pattern: /(?:תמי|טמי)\s*4\s*(?:פמילי|פמלי|family)/i,  familyId: 'tami4_family' },
  { pattern: /(?:תמי|טמי)\s*4\s*(?:באבל|bubble)/i,        familyId: 'tami4_bubblebar' },
  { pattern: /(?:תמי|טמי)\s*4\s*(?:אדג|edge)/i,           familyId: 'tami4_edge' },
  { pattern: /(?:תמי|טמי)\s*4/i,                          familyId: 'tami4_generic' },
  // RO systems
  { pattern: /(?:rop\s*domo|רופ\s*דומו|domo\s*500|domo)/i, familyId: 'rop_domo' },
  { pattern: /(?:aquaphor|אקוואפור|aqua\s*phor|osmo\s*pro|morion|אוסמו\s*פרו)/i, familyId: 'aquaphor' },
  { pattern: /(?:noga|נוגה)/i,                              familyId: 'noga' },
  // Under-sink filters
  { pattern: /(?:microfilter|מיקרופילטר|m9[-\s]|m9f|m9\b|מ9)/i, familyId: 'microfilter' },
  { pattern: /(?:omnipure|אומניפיור)/i,                     familyId: 'omnipure' },
  // Scale prevention
  { pattern: /(?:amiad\s*sapir|עמיעד\s*ספיר|sapir|ספיר)/i, familyId: 'amiad_sapir' },
  { pattern: /(?:amiad|עמיעד)/i,                            familyId: 'amiad_generic' },
  { pattern: /(?:kalyxx|קלייקס)/i,                          familyId: 'kalyxx' },
  // Water bars
  { pattern: /(?:klearbar|קלירבר|קליר\s*בר)/i,             familyId: 'klearbar' },
  { pattern: /(?:olympic|אולימפיק)/i,                       familyId: 'olympic' },
  // Pitchers
  { pattern: /(?:brita|בריטה)/i,                            familyId: 'brita' },
];

/**
 * Identify which product family the customer is referring to from their message.
 * Returns a family_id string if a known product/brand name is detected, null otherwise.
 * Used by RAG fallback to filter search results to the relevant family.
 */
export function identifyFamilyFromMessage(text: string): string | null {
  for (const { pattern, familyId } of FAMILY_PATTERNS) {
    if (pattern.test(text)) return familyId;
  }
  return null;
}
