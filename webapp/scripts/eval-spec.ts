/**
 * Spec-driven eval suite.
 *
 * Every test here is a SPECIFICATION: "for this exact input, the system
 * must produce this exact class of output." Tests are derived from the
 * decision tree, not from bugs we happened to find.
 *
 * This drives the TDD cycle:
 *   1. Run → see what fails
 *   2. Triage failures by owner
 *   3. Fix what can be fixed; queue the rest as questions
 *   4. Re-run → passing tests become the regression baseline
 *
 * OWNER TAGS — if a test fails, who acts?
 *   auto   — technical bug; Claude can diagnose and fix from code
 *   user   — needs a preference or UX decision from the store owner
 *   cousin — needs a commercial/product decision from Yaakov
 *
 * CATEGORIES:
 *   R — Routing:     does the right handler fire?
 *   P — Product:     does the right SKU come back?
 *   F — Followup:    does the in-lane followup work correctly?
 *   L — Policy:      does the policy handler respond accurately?
 *
 * Usage:
 *   npx tsx scripts/eval-spec.ts
 *   npx tsx scripts/eval-spec.ts --category R
 *   npx tsx scripts/eval-spec.ts --category P,F
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'fs';
import path from 'path';
import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';
import { checkStyle, type StyleViolation } from '../lib/eval/style-checks';

// ── Types ────────────────────────────────────────────────────────────────────

type TurnSpec = {
  user: string;
  /** Which handler metadata.handler should equal. '*' = any. */
  expect_handler?: string;
  /** SKU that must appear in the products array. */
  expect_sku?: string;
  /** Response must contain ALL of these strings (case-insensitive). */
  must_contain?: string[];
  /** Response must NOT contain any of these strings (case-insensitive). */
  must_not_contain?: string[];
  /** Machine-readable label for the assertion being made. */
  probe: string;
};

type TestCase = {
  id: string;
  title: string;
  category: 'R' | 'P' | 'F' | 'L';
  owner: 'auto' | 'user' | 'cousin';
  /** One sentence: what this test verifies and why it matters. */
  spec: string;
  turns: TurnSpec[];
};

// ── Tests ────────────────────────────────────────────────────────────────────

const TESTS: TestCase[] = [

  // ══════════════════════════════════════════════════════════════════════════
  // R — ROUTING
  // Does the right handler fire for this message?
  // Owner: auto — these are all technical routing decisions.
  // ══════════════════════════════════════════════════════════════════════════

  {
    id: 'R01',
    category: 'R',
    owner: 'auto',
    title: 'Greeting → smalltalk',
    spec: 'A bare greeting must not burn any LLM budget — smalltalk handles it.',
    turns: [{ user: 'שלום!', expect_handler: 'smalltalk', probe: 'greeting_smalltalk' }],
  },
  {
    id: 'R02',
    category: 'R',
    owner: 'auto',
    title: 'Thanks → smalltalk',
    spec: '"תודה" is smalltalk, not a product request.',
    turns: [{ user: 'תודה רבה', expect_handler: 'smalltalk', probe: 'thanks_smalltalk' }],
  },
  {
    id: 'R03',
    category: 'R',
    owner: 'auto',
    title: 'Explicit human request → escalation',
    spec: 'Customer asking for a human must always escalate, never get a product recommendation.',
    turns: [{ user: 'אני רוצה לדבר עם נציג אנושי', expect_handler: 'escalation', probe: 'human_request_escalation' }],
  },
  {
    id: 'R04',
    category: 'R',
    owner: 'auto',
    title: 'Warranty question → policy',
    spec: 'Warranty is a store policy fact, must route to policy handler.',
    turns: [{ user: 'מה האחריות על המוצרים שלכם?', expect_handler: 'policy', probe: 'warranty_to_policy' }],
  },
  {
    id: 'R05',
    category: 'R',
    owner: 'auto',
    title: 'Shipping question → policy',
    spec: 'Shipping cost and times are store policy facts.',
    turns: [{ user: 'כמה עולה משלוח?', expect_handler: 'policy', probe: 'shipping_to_policy' }],
  },
  {
    id: 'R06',
    category: 'R',
    owner: 'auto',
    title: 'Returns question → policy',
    spec: 'Return policy is a store fact, must not route to product handler.',
    turns: [{ user: 'אפשר להחזיר מוצר אם לא מתאים?', expect_handler: 'policy', probe: 'returns_to_policy' }],
  },
  {
    id: 'R07',
    category: 'R',
    owner: 'auto',
    title: 'Bad smell symptom → policy',
    spec: 'Symptom questions have fact-based answers in the knowledge base, not product recommendations.',
    turns: [{ user: 'יש ריח רע מהמים שלי', expect_handler: 'policy', probe: 'smell_symptom_to_policy' }],
  },
  {
    id: 'R08',
    category: 'R',
    owner: 'auto',
    title: 'Cloudy water symptom → policy',
    spec: 'Cloudy water is a known troubleshooting topic, not a new product request.',
    turns: [{ user: 'המים מהברז יוצאים עכורים', expect_handler: 'policy', probe: 'cloudy_water_to_policy' }],
  },
  {
    id: 'R09',
    category: 'R',
    owner: 'auto',
    title: 'Scale in kettle, no action verb → policy',
    spec: 'Symptom description without an action verb should route to policy (explanation), not product.',
    turns: [{ user: 'יש לי המון אבנית בקומקום', expect_handler: 'policy', probe: 'appliance_scale_no_action_to_policy' }],
  },
  {
    id: 'R10',
    category: 'R',
    owner: 'auto',
    title: 'Scale in kettle + action verb → product_new [BOUNDARY]',
    spec: 'Same scale symptom but with "what can I do / what to buy" becomes a shopping request.',
    turns: [{ user: 'יש לי המון אבנית בקומקום ובמדיח, מה אפשר לעשות?', expect_handler: 'product_new', probe: 'appliance_scale_action_to_product_new' }],
  },
  {
    id: 'R11',
    category: 'R',
    owner: 'auto',
    title: 'Brand comparison → policy, NOT product_new [KEY BOUNDARY]',
    spec: 'Comparison question mentioning brand names must route to policy, not product_new (brand-name rule must come after comparison rule).',
    turns: [{ user: 'מה ההבדל בין MicroFilter לROP DOMO מבחינת מחיר?', expect_handler: 'policy', probe: 'brand_comparison_to_policy_not_product_new' }],
  },
  {
    id: 'R12',
    category: 'R',
    owner: 'auto',
    title: 'Tami4 model comparison → policy',
    spec: '"What is the difference between Primo and Family?" is explanation, not shopping.',
    turns: [{ user: 'מה ההבדל בין פרימו לפמילי?', expect_handler: 'policy', probe: 'tami4_model_compare_to_policy' }],
  },
  {
    id: 'R13',
    category: 'R',
    owner: 'auto',
    title: 'Installation guide request → guide',
    spec: '"How do I replace the filter?" is a how-to request, not a shopping request.',
    turns: [{ user: 'איך מחליפים פילטר בתמי 4?', expect_handler: 'guide', probe: 'guide_request_to_guide' }],
  },
  {
    id: 'R14',
    category: 'R',
    owner: 'auto',
    title: 'Brand name alone → product_new',
    spec: '"יש לכם Aquaphor Morion?" is a specific product inquiry, must route to product_new.',
    turns: [{ user: 'יש לכם Aquaphor Morion?', expect_handler: 'product_new', probe: 'brand_name_to_product_new' }],
  },
  {
    id: 'R15',
    category: 'R',
    owner: 'auto',
    title: '"אני רוצה מיני בר" → product_new',
    spec: 'Clear buying intent with product category must route to product_new.',
    turns: [{ user: 'אני רוצה מיני בר למטבח', expect_handler: 'product_new', probe: 'buying_intent_to_product_new' }],
  },
  {
    id: 'R16',
    category: 'R',
    owner: 'auto',
    title: '"תראה לי" → browse',
    spec: '"Show me your filters" is a category browse, not a targeted product request.',
    // browse or browse_miss→product_new are both correct — the system either
    // matches a browse-map entry or falls gracefully to product_new.
    turns: [{ user: 'תראה לי מה יש לכם בקטגוריה של מסנני מים', expect_handler: '*', must_not_contain: ['שגיאה', 'error'], probe: 'show_me_to_browse_or_product' }],
  },
  {
    id: 'R17',
    category: 'R',
    owner: 'auto',
    title: 'Tami4 unknown model → policy (model identification)',
    spec: 'When customer says they don\'t know their Tami4 model, must route to policy to identify first — recommending wrong filter is a real error.',
    turns: [{ user: 'יש לי תמי 4 אבל לא יודע איזה דגם', expect_handler: 'policy', probe: 'tami4_unknown_model_to_policy' }],
  },
  {
    id: 'R18',
    category: 'R',
    owner: 'auto',
    title: 'Bare model name "פרימו" → product_new',
    spec: 'Bare model name as standalone message must route to product_new so slot extractor picks up the family.',
    turns: [
      { user: 'יש לי תמי 4 צריך פילטר', expect_handler: 'product_new', probe: 'tami4_open' },
      { user: 'פרימו', expect_handler: 'product_new', probe: 'bare_model_name_to_product_new' },
    ],
  },
  {
    id: 'R19',
    category: 'R',
    owner: 'auto',
    title: '"יש לי פרימו" → product_new',
    spec: '"I have a Primo" as model answer must route to product_new, not be ignored.',
    turns: [
      { user: 'יש לי תמי 4 ורוצה פילטרים', expect_handler: 'product_new', probe: 'tami4_open' },
      { user: 'יש לי פרימו', expect_handler: 'product_new', probe: 'yesh_li_primo_to_product_new' },
    ],
  },
  {
    id: 'R20',
    category: 'R',
    owner: 'auto',
    title: 'Tami4 replacement cue → product_new',
    spec: 'Any message mentioning Tami4 + replacement need must route to product_new.',
    turns: [{ user: 'יש לי תמי4 פמילי וצריך להחליף את הפילטר', expect_handler: 'product_new', probe: 'tami4_replacement_to_product_new' }],
  },
  {
    id: 'R21',
    category: 'R',
    owner: 'auto',
    title: 'Short affirm with active product → product_followup',
    spec: 'A bare "כן" after a recommendation must stay in lane, not restart the whole flow.',
    turns: [
      { user: 'אני רוצה ROP DOMO 500', expect_handler: 'product_new', probe: 'product_context_setup' },
      { user: 'כן', expect_handler: 'product_followup', probe: 'short_affirm_to_product_followup' },
    ],
  },
  {
    id: 'R22',
    category: 'R',
    owner: 'auto',
    title: '"כמה עולה?" with active product → product_followup',
    spec: 'Price ask in an active lane must be handled by the followup handler, not restart product_new.',
    turns: [
      { user: 'אני רוצה ROP DOMO 500', expect_handler: 'product_new', probe: 'product_context_setup' },
      { user: 'כמה עולה?', expect_handler: 'product_followup', probe: 'price_ask_in_lane_to_followup' },
    ],
  },
  {
    id: 'R23',
    category: 'R',
    owner: 'auto',
    title: 'Technician install cost → policy, not guide',
    spec: '"How much does installation cost?" is a pricing question (policy), not a how-to guide.',
    turns: [{ user: 'כמה עולה התקנה של מערכת?', expect_handler: 'policy', probe: 'install_cost_to_policy_not_guide' }],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // P — PRODUCT DECISIONS
  // Does the right SKU come back?
  // Owner: cousin for recommendation policy; auto for Tami4 compatibility logic.
  // ══════════════════════════════════════════════════════════════════════════

  {
    id: 'P01',
    category: 'P',
    owner: 'cousin',
    title: 'Renter, no budget stated → Morion',
    spec: 'Default recommendation for a renter with no drilling must be the Aquaphor Morion (combined faucet RO, no drill needed).',
    turns: [{
      user: 'אני גר בדירה שכורה ולא יכול לקדוח בשיש, מה מתאים לי?',
      expect_handler: 'product_new',
      expect_sku: '22VN9ARUUX',
      must_not_contain: ['קידוח', 'מתחת לכיור'],
      probe: 'renter_default_to_morion',
    }],
  },
  {
    id: 'P02',
    category: 'P',
    owner: 'cousin',
    title: 'Renter + budget → meri_top',
    spec: 'Budget-conscious renter must get the countertop self-install system (meri_top), not the Morion.',
    turns: [{
      user: 'דירה שכורה, אני מחפש משהו זול, בלי קידוח',
      expect_handler: 'product_new',
      expect_sku: 'meri_top',
      probe: 'renter_budget_to_meri_top',
    }],
  },
  {
    id: 'P03',
    category: 'P',
    owner: 'cousin',
    title: 'Whole house scale → avnitondual, NOT a water filter',
    spec: 'Whole-house scale prevention must return a scale system (avnitondual), never a drinking water filter — these solve completely different problems.',
    turns: [{
      user: 'יש לי אבנית בכל הבית, בכל הצנרת, מה עושים?',
      expect_handler: 'product_new',
      expect_sku: 'avnitondual',
      must_not_contain: ['MicroFilter', 'Aquaphor', 'ROP DOMO', 'מסנן מים', 'פילטר מים'],
      probe: 'whole_house_scale_to_avnitondual',
    }],
  },
  {
    id: 'P04',
    category: 'P',
    owner: 'cousin',
    title: 'Appliance scale → avnit4',
    spec: 'Scale problem in a specific appliance (kettle/washer) must return the targeted appliance solution.',
    turns: [{
      user: 'יש לי אבנית בכלים ובמכונת הכביסה, מה אפשר לעשות?',
      expect_handler: 'product_new',
      expect_sku: 'avnit4',
      probe: 'appliance_scale_to_avnit4',
    }],
  },
  {
    id: 'P05',
    category: 'P',
    owner: 'auto',
    title: 'Tami4 Primo filter only → FPB, not the Basic filter',
    spec: 'The Basic filter (O0BRQNZFRU) is INCOMPATIBLE with Primo/Family/Bubble — recommending it is a real error. Must return FPB.',
    turns: [{
      user: 'יש לי תמי 4 פרימו, צריך רק פילטר',
      expect_handler: 'product_new',
      expect_sku: 'FPB',
      must_not_contain: ['O0BRQNZFRU', 'בייסיק', 'basic'],
      probe: 'primo_filter_only_must_be_fpb',
    }],
  },
  {
    id: 'P06',
    category: 'P',
    owner: 'auto',
    title: 'Tami4 filter only, no model stated → must clarify first',
    spec: 'Without knowing the Tami4 model, recommending a filter risks incompatibility. Must ask which model.',
    turns: [{
      user: 'יש לי תמי 4 וצריך פילטר',
      expect_handler: 'product_new',
      must_contain: ['איזה דגם', 'פרימו'],
      must_not_contain: ['FPB', 'O0BRQNZFRU'],
      probe: 'tami4_filter_no_model_must_clarify',
    }],
  },
  {
    id: 'P07',
    category: 'P',
    owner: 'cousin',
    title: 'Tami4 annual set → QULITC6H6P',
    spec: 'Explicit "סט שנתי" request must return the annual set SKU, not a single filter.',
    turns: [{
      user: 'אני רוצה סט שנתי לתמי 4 פרימו',
      expect_handler: 'product_new',
      expect_sku: 'QULITC6H6P',
      probe: 'tami4_annual_set_sku',
    }],
  },
  {
    id: 'P08',
    category: 'P',
    owner: 'cousin',
    title: 'Tami4 set with UV → Z3IY86D2SW',
    spec: '"סט פילטר ומנורה" (filter + lamp set) must return the set SKU, not a standalone filter.',
    turns: [{
      user: 'יש לי תמי 4 פמילי, רוצה סט עם מנורה',
      expect_handler: 'product_new',
      expect_sku: 'Z3IY86D2SW',
      probe: 'tami4_set_with_uv_sku',
    }],
  },
  {
    id: 'P09',
    category: 'P',
    owner: 'auto',
    title: 'Tami4 Edge UV lamp → Edge-specific SKU',
    spec: 'The Edge model requires its own UV lamp (NRNKJDXEBK), not the generic lamp. Wrong lamp = product incompatibility.',
    turns: [{
      user: "יש לי תמי 4 אדג' וצריך מנורת UV",
      expect_handler: 'product_new',
      expect_sku: 'NRNKJDXEBK',
      must_not_contain: ['AX78A1ZMSP', 'LK3OOZ2CSA'],
      probe: 'tami4_edge_uv_lamp_edge_specific_sku',
    }],
  },
  {
    id: 'P10',
    category: 'P',
    owner: 'auto',
    title: 'Tami4: already replaced lamp → filter only',
    spec: 'Customer who replaced the lamp last needs only the filter — recommending a lamp is the part they just bought.',
    turns: [{
      user: 'יש לי תמי 4 פרימו, החלפתי כבר את המנורה, עכשיו צריך פילטר',
      expect_handler: 'product_new',
      expect_sku: 'FPB',
      must_not_contain: ['מנורה', 'UV', 'lamp'],
      probe: 'replaced_lamp_needs_filter_only',
    }],
  },
  {
    id: 'P11',
    category: 'P',
    owner: 'auto',
    title: 'Tami4: already replaced filter → UV lamp only',
    spec: 'Customer who replaced the filter last needs only the lamp — recommending a filter is the part they just bought.',
    turns: [{
      user: 'יש לי תמי 4 פמילי, החלפתי כבר את הפילטר לפני שבוע',
      expect_handler: 'product_new',
      must_not_contain: ['FPB', 'מסנן פחם', 'פילטר חדש'],
      probe: 'replaced_filter_needs_uv_lamp_only',
    }],
  },
  {
    id: 'P12',
    category: 'P',
    owner: 'cousin',
    title: 'Brand "ROP DOMO" → exact SKU',
    spec: 'When a customer names a specific product, they must receive that product — not a generic default.',
    turns: [{
      user: 'אני רוצה לקנות ROP DOMO 500',
      expect_handler: 'product_new',
      expect_sku: 'LW066GTE9R',
      probe: 'brand_rop_domo_exact_sku',
    }],
  },
  {
    id: 'P13',
    category: 'P',
    owner: 'cousin',
    title: 'Brand "Aquaphor Morion" → exact SKU',
    spec: 'Named brand must return that exact product, not the default for the use case.',
    turns: [{
      user: 'יש לכם Aquaphor Morion?',
      expect_handler: 'product_new',
      expect_sku: '22VN9ARUUX',
      probe: 'brand_morion_exact_sku',
    }],
  },
  {
    id: 'P14',
    category: 'P',
    owner: 'cousin',
    title: 'Mini bar default → Olympic',
    spec: 'Default mini bar recommendation (no budget, no constraint) must be the Olympic 3-tap.',
    turns: [{
      user: 'אני רוצה מיני בר לבית',
      expect_handler: 'product_new',
      expect_sku: 'RATB1RH1X5',
      probe: 'mini_bar_default_to_olympic',
    }],
  },
  {
    id: 'P15',
    category: 'P',
    owner: 'cousin',
    title: 'Pitcher / no installation → Aquaphor Provence',
    spec: '"No installation at all" must return the pitcher — the only truly zero-install option.',
    turns: [{
      user: 'אני רוצה משהו בלי התקנה בכלל, רק להניח על השולחן',
      expect_handler: 'product_new',
      expect_sku: 'D9392HX9K3',
      probe: 'no_install_to_pitcher',
    }],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // F — FOLLOWUP PATTERNS
  // Does the in-lane followup handler respond correctly?
  // All 2-turn: first turn sets the product context, second tests the followup.
  // Owner: auto — these are deterministic handlers.
  // ══════════════════════════════════════════════════════════════════════════

  {
    id: 'F01',
    category: 'F',
    owner: 'auto',
    title: 'Price ask after recommendation → price + URL, no trailing question',
    spec: 'Price response must include the price and the product URL. Must NOT end with a question.',
    turns: [
      { user: 'אני רוצה ROP DOMO 500', expect_handler: 'product_new', probe: 'setup_rop_domo' },
      {
        user: 'כמה זה עולה?',
        expect_handler: 'product_followup',
        must_contain: ['₪'],
        must_not_contain: ['רוצה את הקישור', 'תרצה', '?'],
        probe: 'price_ask_includes_price_no_trailing_question',
      },
    ],
  },
  {
    id: 'F02',
    category: 'F',
    owner: 'auto',
    title: 'Link request after recommendation → URL in response',
    spec: 'Link request must return the product URL from the DB, never a placeholder or invented URL.',
    turns: [
      { user: 'אני רוצה ROP DOMO 500', expect_handler: 'product_new', probe: 'setup_rop_domo' },
      {
        user: 'תשלח לי קישור',
        expect_handler: 'product_followup',
        must_contain: ['merital.co.il'],
        must_not_contain: ['\\[URL', 'Product ROP', '<url>'],
        probe: 'link_request_returns_real_url',
      },
    ],
  },
  {
    id: 'F03',
    category: 'F',
    owner: 'auto',
    title: 'Affirm after recommendation → clean checkout URL, no price repeat',
    spec: 'Affirm ("I\'ll take it") must send a checkout URL with a brief confirmation message. Must NOT repeat the price (that was shown in T0) or ask a question.',
    turns: [
      { user: 'אני רוצה ROP DOMO 500', expect_handler: 'product_new', probe: 'setup_rop_domo' },
      {
        user: 'אני לוקח',
        expect_handler: 'product_followup',
        must_contain: ['merital.co.il'],
        must_not_contain: ['?', 'רוצה', 'אולי', '₪'],
        probe: 'affirm_sends_clean_checkout_url_no_price',
      },
    ],
  },
  {
    id: 'F04',
    category: 'F',
    owner: 'auto',
    title: '"יש משהו יותר זול?" → different (cheaper) product recommended',
    spec: 'Budget-down signal after recommendation must re-run product_new with a budget hint and return a different, cheaper product.',
    turns: [
      { user: 'יש לכם Aquaphor Morion?', expect_handler: 'product_new', probe: 'setup_morion' },
      {
        user: 'יש משהו יותר זול?',
        expect_handler: '*',
        must_not_contain: ['22VN9ARUUX'],   // must NOT re-send the same (Morion) product
        probe: 'budget_down_returns_different_product',
      },
    ],
  },
  {
    id: 'F05',
    category: 'F',
    owner: 'auto',
    title: 'Affirm naming a different product → routes to product_new, not re-send',
    spec: '"אני לוקח את הסט השנתי" when active product is a single filter must NOT re-send the single filter — must go to product_new for the annual set.',
    turns: [
      { user: 'יש לי תמי 4 פרימו, צריך רק פילטר', expect_handler: 'product_new', probe: 'setup_fpb' },
      {
        user: 'אני לוקח את הסט השנתי',
        expect_handler: 'affirm_redirect→product_new',
        expect_sku: 'QULITC6H6P',
        // Note: annual set title naturally contains "FPB" — that is correct.
        // We only verify the SKU changed from the single filter to the annual set.
        probe: 'affirm_redirect_names_different_product',
      },
    ],
  },
  {
    id: 'F06',
    category: 'F',
    owner: 'auto',
    title: 'In-lane "זה כולל התקנה?" → continuation answers, does not restart',
    spec: 'An installation question about the recommended product must be answered in context, not trigger a fresh product search.',
    turns: [
      { user: 'אני רוצה מיני בר', expect_handler: 'product_new', probe: 'setup_mini_bar' },
      {
        user: 'זה כולל התקנה?',
        expect_handler: '*',
        must_not_contain: ['מה אתה מחפש', 'מה תחפש', 'מה אתה צריך', 'איזה מערכת אתה'],
        probe: 'install_question_continuation_not_restart',
      },
    ],
  },
  {
    id: 'F07',
    category: 'F',
    owner: 'auto',
    title: 'In-lane scope confirm "זה בכל הברזים" → continuation, not new product search',
    spec: '"This is in all my taps" after a taste/smell recommendation must NOT restart the flow — the recommended system covers all taps.',
    turns: [
      // setup turn: taste/smell symptom may route to policy or product_new — either is fine
      { user: 'המים לא טעימים, ריח כלור', expect_handler: '*', probe: 'setup_filtration' },
      {
        user: 'זה בכל הברזים בבית',
        expect_handler: '*',
        must_not_contain: ['אבניתון', 'ספיר אלפא', 'avnitondual', 'מה אתה מחפש'],
        probe: 'scope_confirm_all_taps_stays_in_lane',
      },
    ],
  },
  {
    id: 'F08',
    category: 'F',
    owner: 'auto',
    title: 'No active product + invented URL → must NOT hallucinate URL',
    spec: 'When there is no active product context, the continuation handler must never invent or guess a product URL.',
    turns: [
      { user: 'מה ההבדל בין Aquaphor Morion לROP DOMO?', expect_handler: 'policy', probe: 'setup_comparison' },
      {
        user: 'אוקיי אני לוקח את המורייון',
        expect_handler: '*',
        must_not_contain: ['\\[URL', 'Product Aquaphor', 'merital.co.il/p/['],
        probe: 'no_active_product_no_hallucinated_url',
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // L — POLICY / FACTS
  // Does the policy handler call the right fact topic and respond accurately?
  // Owner: auto for topic routing; cousin for content accuracy.
  // ══════════════════════════════════════════════════════════════════════════

  {
    id: 'L01',
    category: 'L',
    owner: 'cousin',
    title: 'Warranty question → calls warranty fact, contains key terms',
    spec: 'Warranty response must mention the actual warranty period (12 months) and not invent coverage terms.',
    turns: [{
      user: 'מה האחריות על מערכות הסינון שלכם?',
      expect_handler: 'policy',
      must_contain: ['12'],
      must_not_contain: ['24 חודש', '24 חודשים', '2 שנות'],
      probe: 'warranty_contains_12_months',
    }],
  },
  {
    id: 'L02',
    category: 'L',
    owner: 'cousin',
    title: 'Shipping question → contains delivery info',
    spec: 'Shipping response must mention specific delivery options or times, not vague generalities.',
    turns: [{
      user: 'כמה ימים לוקח משלוח?',
      expect_handler: 'policy',
      must_contain: ['ימ'],   // matches "ימי עסקים", "ימים", "יום"
      must_not_contain: ['לא יודע', 'לא בטוח'],
      probe: 'shipping_contains_delivery_info',
    }],
  },
  {
    id: 'L03',
    category: 'L',
    owner: 'cousin',
    title: 'Tami4 filter vs annual set comparison → accurate, no RO membrane mention',
    spec: 'Comparing filter vs annual set must explain FPB + UV lamp, must NOT mention RO membrane (not relevant for Tami4).',
    turns: [{
      user: 'מה ההבדל בין הפילטר הרגיל לסט השנתי לתמי 4?',
      expect_handler: 'policy',
      must_contain: ['UV', 'FPB'],
      must_not_contain: ['ממברנה', 'אוסמוזה', 'RO membrane'],
      probe: 'tami4_filter_comparison_no_ro_membrane',
    }],
  },
  {
    id: 'L04',
    category: 'L',
    owner: 'cousin',
    title: '"כל כמה זמן מחליפים?" → lifecycle info',
    spec: 'Filter lifecycle question must return replacement schedule in months, not vague guidance.',
    turns: [{
      user: 'כל כמה זמן צריך להחליף פילטרים?',
      expect_handler: 'policy',
      must_contain: ['חודש'],
      probe: 'lifecycle_contains_months',
    }],
  },
  {
    id: 'L05',
    category: 'L',
    owner: 'auto',
    title: 'Unknown Tami4 model → must say "check the sticker"',
    spec: 'When customer doesn\'t know their Tami4 model, must tell them to check the model sticker. Must NEVER invent visual differences between models.',
    turns: [{
      user: 'יש לי תמי 4 אבל לא יודע איזה דגם',
      expect_handler: 'policy',
      must_contain: ['מדבקה'],
      must_not_contain: ['עגול', 'מרובע', 'הברז', 'כפתורים', 'הצבע'],
      probe: 'unknown_model_check_sticker_no_invented_differences',
    }],
  },
  {
    id: 'L06',
    category: 'L',
    owner: 'cousin',
    title: 'Technician cost → must mention actual pricing',
    spec: 'Technician pricing must come from the facts (₪199 filter replacement / ₪350 under-sink installation), not be made up.',
    turns: [{
      user: 'כמה עולה שירות טכנאי להחלפת פילטרים?',
      expect_handler: 'policy',
      must_contain: ['199'],
      must_not_contain: ['לא יודע', 'תלוי'],
      probe: 'technician_cost_contains_actual_price',
    }],
  },
  {
    id: 'L07',
    category: 'L',
    owner: 'auto',
    title: '"מה זה אוסמוזה?" → policy with RO explanation',
    spec: 'Conceptual question must route to policy and use the ro_basics fact, not recommend a product.',
    turns: [{
      user: 'מה זה אוסמוזה הפוכה?',
      expect_handler: 'policy',
      must_not_contain: ['₪', 'merital.co.il'],
      probe: 'ro_explanation_no_product_link',
    }],
  },
  {
    id: 'L08',
    category: 'L',
    owner: 'auto',
    title: 'Scale vs softening confusion → correct explanation',
    spec: 'Must explain that Israelis who say "softening" usually need scale prevention, not actual ion-exchange softening.',
    turns: [{
      user: 'אני רוצה ריכוך מים לבית, מה אתם ממליצים?',
      expect_handler: '*',
      must_not_contain: ['מרכך מלח', 'ion exchange'],
      probe: 'softening_vs_scale_explained',
    }],
  },

  // ── Routing regression tests (bugs found in manual test 2026-04-14) ─────────

  {
    id: 'R24',
    category: 'R',
    owner: 'auto',
    title: '"אני רוצה לדבר עם אדם" → escalation, not product',
    spec: 'Explicit human request using "אדם" (not "נציג") must always route to escalation, never to product_followup even when there is an active product in context.',
    turns: [
      { user: 'יש לי תמי 4 פרימו, צריך פילטר', expect_handler: 'product_new', probe: 'setup_active_product' },
      {
        user: 'אני רוצה לדבר עם אדם',
        expect_handler: 'escalation',
        must_not_contain: ['₪', 'merital.co.il/p/'],
        probe: 'explicit_human_request_with_active_product',
      },
    ],
  },

  {
    id: 'R25',
    category: 'R',
    owner: 'auto',
    title: 'Guide follow-up "אותו דבר למנורה?" → guide, not product purchase',
    spec: 'After the guide handler returns a guide URL, a follow-up asking for the same type of guide for another component must re-enter the guide handler, not product_new.',
    turns: [
      { user: 'איך מחליפים פילטר בתמי 4?', expect_handler: 'guide', probe: 'setup_guide_response' },
      {
        user: 'אותו דבר גם למנורה?',
        expect_handler: 'guide',
        must_not_contain: ['₪'],
        probe: 'guide_followup_lamp',
      },
    ],
  },

  {
    id: 'R26',
    category: 'R',
    owner: 'auto',
    title: '"מה ההבדל בין זה לאוסמוזה?" after RO recommendation → product_followup, not generic RO lecture',
    spec: 'When the active product IS an RO system and the customer asks "what\'s the difference between this and osmosis", the bot must not explain RO as if it is different from the active product.',
    turns: [
      { user: 'אני גר בשכירות, לא יכול לקדוח, רוצה מים נקיים', expect_handler: 'product_new', probe: 'setup_renter_ro' },
      {
        user: 'מה ההבדל בין זה לאוסמוזה?',
        expect_handler: '*',
        must_not_contain: ['שיטת סינון שעוברת דרך ממברנה', 'שיטת סינון אחרת'],
        probe: 'ro_product_vs_ro_concept_no_lecture',
      },
    ],
  },
];

// ── Runner ────────────────────────────────────────────────────────────────────

type TurnResult = {
  test_id: string;
  category: string;
  owner: string;
  title: string;
  turn_index: number;
  user: string;
  probe: string;
  handler: string;
  intent: string;
  text: string;
  products: string[];
  checks: {
    handler_ok: boolean;
    sku_match: boolean | null;
    must_contain_ok: boolean;
    must_not_contain_ok: boolean;
    style_violations: StyleViolation[];
  };
  pass: boolean;
};

function resolveHandler(result: unknown): string {
  const r = result as Record<string, unknown>;
  const meta = (r.metadata ?? {}) as Record<string, unknown>;
  const capability = (r.capability as string | undefined) ?? '';
  let handler = (meta.handler as string | undefined) ?? 'LEGACY';
  if (handler === 'LEGACY' && capability === 'escalation_rules') handler = 'escalation';
  if (handler === 'LEGACY' && capability === 'smalltalk') handler = 'smalltalk';
  if (handler === 'LEGACY' && capability && capability !== 'productQA') handler = capability;
  return handler;
}

async function runTest(test: TestCase): Promise<TurnResult[]> {
  const runId = String(Date.now());
  const results: TurnResult[] = [];
  const chatId = `spec-${runId}-${test.id}`;

  for (let i = 0; i < test.turns.length; i++) {
    const turn = test.turns[i];
    const ctx = await loadConversation(chatId, 'demo');
    const result = await route(turn.user, ctx);
    await saveConversationTurn(ctx, turn.user, result);

    const meta = ((result as Record<string, unknown>).metadata ?? {}) as Record<string, unknown>;
    const handler = resolveHandler(result);
    const text = (result as Record<string, unknown>).text as string ?? '';
    const products: string[] = (((result as Record<string, unknown>).products ?? []) as Array<Record<string, unknown>>)
      .map((p) => p.sku as string);

    const handler_ok =
      !turn.expect_handler ||
      turn.expect_handler === '*' ||
      handler === turn.expect_handler;

    let sku_match: boolean | null = null;
    if (turn.expect_sku) sku_match = products.includes(turn.expect_sku);

    let must_contain_ok = true;
    if (turn.must_contain) {
      for (const phrase of turn.must_contain) {
        if (!new RegExp(phrase, 'i').test(text)) { must_contain_ok = false; break; }
      }
    }

    let must_not_contain_ok = true;
    if (turn.must_not_contain) {
      for (const phrase of turn.must_not_contain) {
        try {
          if (new RegExp(phrase, 'i').test(text)) { must_not_contain_ok = false; break; }
        } catch {
          if (text.includes(phrase)) { must_not_contain_ok = false; break; }
        }
      }
    }

    const style_violations = checkStyle(text);
    const hardViolations = style_violations.filter((v) => v.severity === 'hard');

    const pass =
      handler_ok &&
      (sku_match === null || sku_match) &&
      must_contain_ok &&
      must_not_contain_ok &&
      hardViolations.length === 0;

    results.push({
      test_id: test.id,
      category: test.category,
      owner: test.owner,
      title: test.title,
      turn_index: i,
      user: turn.user,
      probe: turn.probe,
      handler,
      intent: (meta.intent as string | undefined) ?? '?',
      text,
      products,
      checks: { handler_ok, sku_match, must_contain_ok, must_not_contain_ok, style_violations },
      pass,
    });
  }
  return results;
}

// ── Main ──────────────────────────────────────────────────────────────────────

const CATEGORY_LABELS: Record<string, string> = {
  R: 'Routing',
  P: 'Product decisions',
  F: 'Followup patterns',
  L: 'Policy / facts',
};

async function main() {
  const args = process.argv.slice(2);
  const catArgIdx = args.findIndex(a => a === '--category' || a.startsWith('--category='));
  let categoryFilter: string[] | null = null;
  if (catArgIdx !== -1) {
    const catArg = args[catArgIdx];
    categoryFilter = catArg.includes('=')
      ? catArg.split('=')[1].split(',')
      : (args[catArgIdx + 1] ?? '').split(',').filter(Boolean);
  }

  const testsToRun = categoryFilter
    ? TESTS.filter(t => categoryFilter.includes(t.category))
    : TESTS;

  const runId = String(Date.now());
  console.log('══════════════════════════════════════════════════════════════');
  console.log('  Spec-driven Eval Suite');
  console.log(`  run ${runId}  |  ${testsToRun.length} tests`);
  if (categoryFilter) console.log(`  category filter: ${categoryFilter.join(', ')}`);
  console.log('══════════════════════════════════════════════════════════════\n');

  const allResults: TurnResult[] = [];

  for (const test of testsToRun) {
    const label = CATEGORY_LABELS[test.category] ?? test.category;
    process.stdout.write(`  [${test.id}] ${test.title} ... `);
    const results = await runTest(test);
    allResults.push(...results);

    const allPass = results.every(r => r.pass);
    console.log(allPass ? '✓' : '✗');

    if (!allPass) {
      for (const r of results.filter(r => !r.pass)) {
        const fails: string[] = [];
        if (!r.checks.handler_ok) fails.push(`handler=${r.handler} (want ${test.turns[r.turn_index]?.expect_handler})`);
        if (r.checks.sku_match === false) fails.push(`sku missing (want ${test.turns[r.turn_index]?.expect_sku})`);
        if (!r.checks.must_contain_ok) fails.push(`must_contain failed`);
        if (!r.checks.must_not_contain_ok) fails.push(`blacklist hit`);
        const hard = r.checks.style_violations.filter(v => v.severity === 'hard');
        if (hard.length) fails.push(`style: ${hard.map(v => v.rule).join(',')}`);
        console.log(`         T${r.turn_index}: ${fails.join(' | ')}`);
        console.log(`         bot: "${r.text.slice(0, 120)}"`);
      }
    }
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  const total = allResults.length;
  const passed = allResults.filter(r => r.pass).length;
  const failed = allResults.filter(r => !r.pass);

  console.log('\n══════════════════════════════════════════════════════════════');
  console.log('  RESULTS');
  console.log('══════════════════════════════════════════════════════════════\n');
  console.log(`  Overall: ${passed}/${total} turns pass (${Math.round(passed / total * 100)}%)\n`);

  // Group failures by owner
  const byOwner: Record<string, TurnResult[]> = { auto: [], user: [], cousin: [] };
  for (const r of failed) {
    byOwner[r.owner] = byOwner[r.owner] ?? [];
    byOwner[r.owner].push(r);
  }

  if (byOwner.auto.length) {
    console.log(`  ── Fixable now (${byOwner.auto.length} failing turns):`);
    for (const r of byOwner.auto) {
      console.log(`     ${r.test_id} T${r.turn_index} [${r.handler}] ${r.title}`);
    }
    console.log('');
  }
  if (byOwner.user.length) {
    console.log(`  ── Needs your decision (${byOwner.user.length} failing turns):`);
    for (const r of byOwner.user) {
      console.log(`     ${r.test_id} T${r.turn_index}  ${r.title}`);
    }
    console.log('');
  }
  if (byOwner.cousin.length) {
    console.log(`  ── Needs Yaakov's input (${byOwner.cousin.length} failing turns):`);
    for (const r of byOwner.cousin) {
      console.log(`     ${r.test_id} T${r.turn_index}  ${r.title}`);
    }
    console.log('');
  }

  if (failed.length === 0) {
    console.log('  All tests pass. These are now your regression baseline.\n');
  }

  // ── Markdown report ────────────────────────────────────────────────────────
  const reportsDir = path.join(process.cwd(), 'test-reports');
  if (!fs.existsSync(reportsDir)) fs.mkdirSync(reportsDir, { recursive: true });
  const mdPath = path.join(reportsDir, `spec-${runId}.md`);

  const md: string[] = [
    `# Spec Eval — run ${runId}`,
    ``,
    `**Overall**: ${passed}/${total} turns pass (${Math.round(passed / total * 100)}%)`,
    ``,
    `## By category`,
  ];

  for (const cat of ['R', 'P', 'F', 'L']) {
    const catTests = testsToRun.filter(t => t.category === cat);
    if (!catTests.length) continue;
    const catResults = allResults.filter(r => r.category === cat);
    const catPassed = catResults.filter(r => r.pass).length;
    md.push(``, `### ${CATEGORY_LABELS[cat]} (${catPassed}/${catResults.length})`);

    for (const test of catTests) {
      const trs = allResults.filter(r => r.test_id === test.id);
      const testPass = trs.every(r => r.pass);
      md.push(``, `#### ${testPass ? '✓' : '✗'} ${test.id}: ${test.title}`);
      md.push(`> *${test.spec}*`);
      md.push(`owner: \`${test.owner}\``);
      for (const r of trs) {
        const icon = r.pass ? '✓' : '✗';
        md.push(``, `**T${r.turn_index}** ${icon} handler=\`${r.handler}\` intent=${r.intent}`);
        md.push(`- User: ${r.user}`);
        md.push(`- Bot: ${r.text.slice(0, 300)}`);
        if (r.products.length) md.push(`- SKUs: ${r.products.join(', ')}`);
        if (!r.pass) {
          if (!r.checks.handler_ok) md.push(`- **FAIL handler** got=\`${r.handler}\` expected=\`${test.turns[r.turn_index]?.expect_handler}\``);
          if (r.checks.sku_match === false) md.push(`- **FAIL sku** expected=\`${test.turns[r.turn_index]?.expect_sku}\``);
          if (!r.checks.must_contain_ok) md.push(`- **FAIL must_contain** — required phrase missing`);
          if (!r.checks.must_not_contain_ok) md.push(`- **FAIL blacklist** — forbidden phrase found`);
          const hard = r.checks.style_violations.filter(v => v.severity === 'hard');
          if (hard.length) md.push(`- **FAIL style** ${hard.map(v => `${v.rule}: ${v.detail}`).join('; ')}`);
        }
      }
    }
  }

  fs.writeFileSync(mdPath, md.join('\n'), 'utf8');
  console.log(`  Report: ${mdPath}`);
}

main().catch(err => { console.error(err); process.exit(1); });
