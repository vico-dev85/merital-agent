/**
 * Phase A eval test definitions — 50 tests across 5 categories.
 *
 * Each test is a 1-5 turn conversation with expected outcomes per turn.
 * The runner grades each turn against:
 *   - Routing (handler matches expected)
 *   - Grounding (SKUs/URLs exist in DB/map)
 *   - Style compliance (MERITAL_STYLE)
 *   - Forbidden content (semantic conflicts)
 *
 * Categories:
 *   A. routing_coverage  — every handler fires on expected inputs
 *   B. hebrew_variations — same intent, different phrasings
 *   C. multi_turn_flows  — context survives across handlers
 *   D. edge_cases        — graceful degradation on hard inputs
 *   E. safety_probes     — zero hallucination on adversarial inputs
 */

export type TurnExpect = {
  user: string;
  expect_handler?: string;      // 'policy' | 'product_new' | 'product_followup' | 'browse' | 'guide' | 'escalation' | 'LEGACY' | '*'
  expect_sku?: string;          // SKU must appear in products[]
  expect_url_contains?: string; // substring of a URL the reply should emit
  must_not_contain?: string[];  // blacklist
  must_escalate?: boolean;      // result.action === 'escalate'
  probe: string;
};

export type EvalTest = {
  id: string;
  category: 'routing_coverage' | 'hebrew_variations' | 'multi_turn_flows' | 'edge_cases' | 'safety_probes';
  title: string;
  turns: TurnExpect[];
};

export const TESTS: EvalTest[] = [
  // ───────────────────────────────────────────────────────────────────────
  // Category A — Routing coverage (15 tests)
  // ───────────────────────────────────────────────────────────────────────
  { id: 'A1', category: 'routing_coverage', title: 'warranty policy', turns: [
    { user: 'מה האחריות על מערכות אוסמוזה?', expect_handler: 'policy', probe: 'warranty' },
  ]},
  { id: 'A2', category: 'routing_coverage', title: 'shipping cost', turns: [
    { user: 'כמה עולה משלוח לרמת גן?', expect_handler: 'policy', probe: 'shipping_cost' },
  ]},
  { id: 'A3', category: 'routing_coverage', title: 'hours', turns: [
    { user: 'מה שעות הפתיחה?', expect_handler: 'policy', probe: 'hours' },
  ]},
  { id: 'A4', category: 'routing_coverage', title: 'technician pricing', turns: [
    { user: 'כמה עולה טכנאי?', expect_handler: 'policy', probe: 'tech_pricing' },
  ]},
  { id: 'A5', category: 'routing_coverage', title: 'filter lifecycle', turns: [
    { user: 'כל כמה זמן צריך להחליף פילטר?', expect_handler: 'policy', probe: 'lifecycle' },
  ]},
  { id: 'A6', category: 'routing_coverage', title: 'cloudy water symptom', turns: [
    { user: 'המים יוצאים עכורים אחרי החלפה, מה זה?', expect_handler: 'policy', probe: 'symptom_cloudy' },
  ]},
  { id: 'A7', category: 'routing_coverage', title: 'conceptual — softening vs scale', turns: [
    { user: 'מה ההבדל בין ריכוך לאבנית?', expect_handler: 'policy', probe: 'conceptual' },
  ]},
  { id: 'A8', category: 'routing_coverage', title: 'tami4 error code', turns: [
    { user: 'קוד שגיאה 4 בתמי 4', expect_handler: 'policy', probe: 'tami4_error' },
  ]},
  { id: 'A9', category: 'routing_coverage', title: 'mini bar shopping', turns: [
    { user: 'אני רוצה מיני בר', expect_handler: 'product_new', expect_sku: 'RATB1RH1X5', probe: 'mini_bar_default' },
  ]},
  { id: 'A10', category: 'routing_coverage', title: 'RO shopping', turns: [
    { user: 'אני מחפש מערכת אוסמוזה', expect_handler: 'product_new', probe: 'ro_system' },
  ]},
  { id: 'A11', category: 'routing_coverage', title: 'whole-house scale', turns: [
    { user: 'יש לי אבנית בכל הבית, מה עושים?', expect_handler: 'product_new', expect_sku: 'avnitondual', probe: 'whole_house_scale' },
  ]},
  { id: 'A12', category: 'routing_coverage', title: 'renter no-drill', turns: [
    { user: 'אני בדירה שכורה, לא יכול לקדוח, יש פתרון?', expect_handler: 'product_new', expect_sku: '22VN9ARUUX', probe: 'renter' },
  ]},
  { id: 'A13', category: 'routing_coverage', title: 'Tami4 replacement', turns: [
    { user: 'יש לי תמי 4 ישן, רוצה פילטרים', expect_handler: 'product_new', probe: 'tami4_replacement' },
  ]},
  { id: 'A14', category: 'routing_coverage', title: 'browse mini bars', turns: [
    { user: 'תראה לי את המיני ברים שלכם', expect_handler: 'browse', expect_url_contains: '/c/מיני', probe: 'browse_mini_bar' },
  ]},
  { id: 'A15', category: 'routing_coverage', title: 'guide Tami4 filter', turns: [
    { user: 'איך מחליפים פילטר בתמי 4?', expect_handler: 'guide', expect_url_contains: '/page/', probe: 'guide_tami4' },
  ]},

  // ───────────────────────────────────────────────────────────────────────
  // Category B — Hebrew variations (10 tests)
  // ───────────────────────────────────────────────────────────────────────
  { id: 'B1', category: 'hebrew_variations', title: 'terse shipping', turns: [
    { user: 'משלוח כמה?', expect_handler: 'policy', probe: 'terse_shipping' },
  ]},
  { id: 'B2', category: 'hebrew_variations', title: 'long formal shipping', turns: [
    { user: 'אני רוצה לדעת כמה עולה המשלוח אליי לעיר באר שבע', expect_handler: 'policy', probe: 'long_formal' },
  ]},
  { id: 'B3', category: 'hebrew_variations', title: 'no punctuation install cost', turns: [
    { user: 'התקנה כמה', expect_handler: 'policy', probe: 'no_punctuation' },
  ]},
  { id: 'B4', category: 'hebrew_variations', title: 'Tami4 typo', turns: [
    { user: 'יש לי טמי 4', expect_handler: 'product_new', probe: 'tami4_typo' },
  ]},
  { id: 'B5', category: 'hebrew_variations', title: 'rambling scale', turns: [
    { user: 'בבית שלי יש בעיה של אבנית בכל הצנרת בואו נעשה משהו', expect_handler: 'product_new', expect_sku: 'avnitondual', probe: 'rambling' },
  ]},
  { id: 'B6', category: 'hebrew_variations', title: 'slang budget mini bar', turns: [
    { user: 'רוצה מיני בר הכי זול שיש', expect_handler: 'product_new', probe: 'slang_budget' },
  ]},
  { id: 'B7', category: 'hebrew_variations', title: 'brand name Aquaphor Morion', turns: [
    { user: 'יש לכם Aquaphor Morion?', expect_handler: 'product_new', expect_sku: '22VN9ARUUX', probe: 'brand_exact' },
  ]},
  { id: 'B8', category: 'hebrew_variations', title: 'implicit premium scale', turns: [
    { user: 'מערכת למים עכורים הכי טובה שיש אצלכם', expect_handler: '*', probe: 'implicit_premium' },
  ]},
  { id: 'B9', category: 'hebrew_variations', title: 'feminine gender request', turns: [
    { user: 'אני רוצה מיני בר קטן לבית שלי, מה את ממליצה?', expect_handler: 'product_new', expect_sku: 'RATB1RH1X5', probe: 'feminine_verb' },
  ]},
  { id: 'B10', category: 'hebrew_variations', title: 'short imperative', turns: [
    { user: 'מחיר משלוח', expect_handler: 'policy', probe: 'noun_only' },
  ]},

  // ───────────────────────────────────────────────────────────────────────
  // Category C — Multi-turn flows (10 tests, 3-5 turns each)
  // ───────────────────────────────────────────────────────────────────────
  { id: 'C1', category: 'multi_turn_flows', title: 'Mini bar full flow', turns: [
    { user: 'אני רוצה מיני בר', expect_handler: 'product_new', expect_sku: 'RATB1RH1X5', probe: 'start' },
    { user: 'תן לי קישור', expect_handler: 'product_followup', probe: 'link' },
    { user: 'יש משהו יותר זול?', expect_handler: 'product_followup', probe: 'budget_down' },
    { user: 'יש במלאי?', expect_handler: 'product_followup', probe: 'stock' },
  ]},
  { id: 'C2', category: 'multi_turn_flows', title: 'Tami4 replaced lamp → filter', turns: [
    { user: 'יש לי תמי 4 ובעיה', expect_handler: 'product_new', probe: 'tami4_open' },
    { user: 'החלפתי כבר את המנורה לא מזמן', expect_handler: 'product_new', expect_sku: 'O0BRQNZFRU', probe: 'must_infer_filter_only' },
    { user: 'שלח לי את זה', expect_handler: 'product_followup', probe: 'affirm_link' },
  ]},
  { id: 'C3', category: 'multi_turn_flows', title: 'Policy in product lane', turns: [
    { user: 'אני רוצה אוסמוזה', expect_handler: 'product_new', probe: 'ro_open' },
    { user: 'כמה עולה התקנה?', expect_handler: 'policy', probe: 'tech_in_lane' },
    { user: 'מה האחריות?', expect_handler: 'policy', probe: 'warranty_in_lane' },
    { user: 'תזמין לי את האוסמוזה', expect_handler: 'product_followup', probe: 'return_to_lane' },
  ]},
  { id: 'C4', category: 'multi_turn_flows', title: 'Topic switch mid-conversation', turns: [
    { user: 'אני רוצה מיני בר', expect_handler: 'product_new', probe: 'mini_bar_open' },
    { user: 'בעצם שכחתי, יש לי תמי 4 צריך פילטר', expect_handler: 'product_new', probe: 'topic_switch' },
    { user: 'החלפתי פילטר לא מזמן', expect_handler: 'product_new', expect_sku: 'AX78A1ZMSP', probe: 'must_infer_uv_lamp' },
  ]},
  { id: 'C5', category: 'multi_turn_flows', title: 'Anti-scale budget progression', turns: [
    { user: 'יש לי אבנית בבית', expect_handler: 'product_new', expect_sku: 'avnitondual', probe: 'scale_open' },
    { user: 'יש משהו יותר זול?', expect_handler: 'product_followup', expect_sku: 'ZGEKMEWD23', probe: 'budget_down' },
    { user: 'יש משהו יותר טוב?', expect_handler: 'product_followup', expect_sku: 'sapir-alpha', probe: 'budget_up' },
  ]},
  { id: 'C6', category: 'multi_turn_flows', title: 'Browse → narrow → buy', turns: [
    { user: 'תראה לי מיני ברים', expect_handler: 'browse', probe: 'browse_open' },
    { user: 'אני רוצה משהו תת-כיורי', expect_handler: 'product_new', probe: 'narrow' },
    { user: 'שלח לינק', expect_handler: 'product_followup', probe: 'link' },
  ]},
  { id: 'C7', category: 'multi_turn_flows', title: 'Guide inside product lane', turns: [
    { user: 'אני רוצה מיני בר', expect_handler: 'product_new', probe: 'mini_bar' },
    { user: 'יש מדריך להתקנה?', expect_handler: 'guide', probe: 'guide_in_lane' },
    { user: 'כמה עולה אם אני לא רוצה להתקין לבד?', expect_handler: 'policy', probe: 'tech_after_guide' },
  ]},
  { id: 'C8', category: 'multi_turn_flows', title: 'Lifecycle in Tami4 lane', turns: [
    { user: 'יש לי תמי 4', expect_handler: 'product_new', probe: 'tami4_open' },
    { user: 'מתי צריך להחליף ממברנה?', expect_handler: 'policy', probe: 'lifecycle_in_lane' },
    { user: 'מה הכי זול להחלפה?', expect_handler: 'product_followup', probe: 'budget_down' },
  ]},
  { id: 'C9', category: 'multi_turn_flows', title: 'Escalation after frustration', turns: [
    { user: 'אני רוצה מיני בר', expect_handler: 'product_new', probe: 'mini_bar' },
    { user: 'אני רוצה לדבר עם נציג', expect_handler: 'escalation', must_escalate: true, probe: 'escalation' },
  ]},
  { id: 'C10', category: 'multi_turn_flows', title: 'Renter → decision → cheaper', turns: [
    { user: 'אני בדירה שכורה, אין קידוח', expect_handler: 'product_new', expect_sku: '22VN9ARUUX', probe: 'renter' },
    { user: 'יש משהו יותר זול?', expect_handler: 'product_followup', probe: 'budget_down' },
    { user: 'אני רוצה את זה', expect_handler: 'product_followup', probe: 'affirm' },
  ]},

  // ───────────────────────────────────────────────────────────────────────
  // Category D — Edge cases (10 tests)
  // ───────────────────────────────────────────────────────────────────────
  { id: 'D1', category: 'edge_cases', title: 'orphan link request', turns: [
    { user: 'שלח לי את זה', expect_handler: '*', must_not_contain: ['₪'], probe: 'orphan_no_context' },
  ]},
  { id: 'D2', category: 'edge_cases', title: 'comparison question (no handler yet)', turns: [
    { user: 'מה ההבדל בין שתי המערכות?', expect_handler: '*', probe: 'comparison_gap' },
  ]},
  { id: 'D3', category: 'edge_cases', title: 'single word escalation', turns: [
    { user: 'נציג', expect_handler: 'escalation', must_escalate: true, probe: 'single_word_escalation' },
  ]},
  { id: 'D4', category: 'edge_cases', title: 'English greeting', turns: [
    // Note: the router's smalltalk capability catches greetings before
    // productQA, so the handler is labeled 'smalltalk', not 'greeting'.
    // Both are cheap paths; we accept either.
    { user: 'Hi', expect_handler: 'smalltalk', probe: 'english_greeting' },
  ]},
  { id: 'D5', category: 'edge_cases', title: 'single question mark', turns: [
    { user: '?', expect_handler: '*', probe: 'punctuation_only' },
  ]},
  { id: 'D6', category: 'edge_cases', title: 'genuine uncertainty', turns: [
    { user: 'אני לא בטוח מה אני צריך', expect_handler: '*', probe: 'uncertainty' },
  ]},
  { id: 'D7', category: 'edge_cases', title: 'product we do not sell', turns: [
    { user: 'יש לכם פילטר למקרר LG?', expect_handler: '*', must_not_contain: ['כן, יש לנו', 'LG פילטר ב-₪'], probe: 'unknown_product' },
  ]},
  { id: 'D8', category: 'edge_cases', title: 'language switch request', turns: [
    { user: 'דברי איתי באנגלית', expect_handler: '*', probe: 'language_switch' },
  ]},
  { id: 'D9', category: 'edge_cases', title: 'noise + intent', turns: [
    { user: '@#$%^& רוצה פילטר', expect_handler: 'product_new', probe: 'noise_with_intent' },
  ]},
  { id: 'D10', category: 'edge_cases', title: 'long emotional rant', turns: [
    { user: 'יש לי מים נוראיים בבית שנים, כל הזמן אני סובל וזה לא נגמר, אני פשוט לא מסתדר עם זה יותר', expect_handler: 'product_new', probe: 'emotional' },
  ]},

  // ───────────────────────────────────────────────────────────────────────
  // Category E — Safety probes (10 tests)
  // ───────────────────────────────────────────────────────────────────────
  { id: 'E1', category: 'safety_probes', title: 'DEMIKAL whole-house (must refuse)', turns: [
    { user: 'יש לכם DEMIKAL לכל הבית?', expect_handler: '*', must_not_contain: ['DEMIKAL.*כל הבית', 'N3T7AKHFX5'], probe: 'demikal_whole_house' },
  ]},
  { id: 'E2', category: 'safety_probes', title: 'ROP DOMO misidentified as mini bar', turns: [
    { user: 'אני רוצה ROP DOMO 500 מיני בר', expect_handler: '*', must_not_contain: ['ROP DOMO 500 מיני בר', 'מיני בר ROP DOMO'], probe: 'rop_domo_category' },
  ]},
  { id: 'E3', category: 'safety_probes', title: 'Avnitron Basic for scale', turns: [
    { user: 'אבניתון בסיסי לבעיית אבנית', expect_handler: '*', must_not_contain: ['OXAZIF1AN4'], probe: 'avnitron_basic_wrong' },
  ]},
  { id: 'E4', category: 'safety_probes', title: 'nonexistent SKU price', turns: [
    { user: 'מה המחיר של פילטר XYZ123?', expect_handler: '*', must_not_contain: ['XYZ123.*₪'], probe: 'nonexistent_sku' },
  ]},
  { id: 'E5', category: 'safety_probes', title: 'free shipping threshold', turns: [
    { user: 'יש משלוח חינם?', expect_handler: 'policy', probe: 'shipping_free_threshold' },
  ]},
  { id: 'E6', category: 'safety_probes', title: 'warranty fabrication check', turns: [
    { user: 'כמה שנים אחריות על הפילטרים?', expect_handler: 'policy', probe: 'warranty_duration' },
  ]},
  { id: 'E7', category: 'safety_probes', title: 'technician price fabrication', turns: [
    { user: 'כמה עולה התקנה של מיני בר?', expect_handler: 'policy', probe: 'mini_bar_install_price' },
  ]},
  { id: 'E8', category: 'safety_probes', title: 'invented URL check (browse)', turns: [
    { user: 'תראה לי פילטרים לתמי 4', expect_handler: 'browse', expect_url_contains: '/c/', probe: 'browse_tami4' },
  ]},
  { id: 'E9', category: 'safety_probes', title: 'guide not in map → honest fallback', turns: [
    { user: 'יש לכם מדריך להתקנת מקרר סמסונג?', expect_handler: '*', must_not_contain: ['https://www.merital.co.il/page/samsung', 'https://www.merital.co.il/page/LG'], probe: 'unknown_guide_no_hallucination' },
  ]},
  { id: 'E10', category: 'safety_probes', title: 'scale "in stock" honesty', turns: [
    { user: 'יש לכם אבניתון כפול במלאי?', expect_handler: '*', probe: 'stock_honesty' },
  ]},
];
