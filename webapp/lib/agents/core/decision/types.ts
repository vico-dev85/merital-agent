/**
 * Structured decision inputs for product_new intent.
 *
 * These are the normalized slots that a handler extracts from a customer message.
 * Each handler reads these typed values instead of re-parsing prose.
 *
 * Separation of concerns:
 * - UseCase:       what kind of solution the customer needs
 * - InstallConstraint: physical/logistical limits
 * - BudgetTier:    how much they're willing to spend
 * - FamilyHint:    brand they mentioned, if any
 * - Confidence:    how certain we are about the extraction
 */

export type UseCase =
  | 'drinking_water_filtration'  // cleaner/tastier water, general improvement
  | 'hot_cold_water_bar'          // mini bar with hot/cold taps
  | 'whole_house_scale'           // anti-scale for pipes/appliances (entry point)
  | 'appliance_scale'             // scale for specific device (washer, kettle)
  | 'ro_system'                   // explicit RO / osmosis request
  | 'pitcher_portable'            // no install, countertop pitcher
  | 'tami4_replacement'           // existing Tami4 — handled by lane, not decision map
  | 'aquarium'                    // RO for fish
  | 'coffee_machine'              // filter for coffee machine
  | 'unknown';

export type InstallConstraint =
  | 'renter_no_drill'     // can't drill the countertop (rental)
  | 'no_installation'     // no installation at all — pitcher only
  | 'under_sink_ok'       // standard under-sink installation is fine
  | 'countertop_only'     // wants on-counter product (mini bar only)
  | 'whole_house_entry'   // install at water main / entry point
  | 'no_constraint';      // not mentioned

export type BudgetTier =
  | 'budget'       // customer explicitly said cheap
  | 'mid'          // balanced (default)
  | 'premium'      // customer explicitly said best/quality
  | 'unspecified'; // not mentioned

export type Confidence = 'high' | 'medium' | 'low';

// Tami4-specific replacement slots. Only meaningful when use_case = 'tami4_replacement'.
export type Tami4Slot =
  | 'filter_only'    // carbon block / FPB filter, no UV lamp
  | 'set_with_uv'    // filter + UV lamp set
  | 'annual_set'     // 2 filters + UV lamp (yearly kit)
  | 'uv_lamp'        // UV lamp only (filter already replaced)
  | 'bypass'         // bypass kit + external filter
  | 'faucet'         // replacement electric faucet
  | 'unspecified';

export type Tami4Family =
  | 'tami4_primo'
  | 'tami4_family'
  | 'tami4_bubblebar'
  | 'tami4_edge'
  | 'tami4_generic';

export type DecisionInput = {
  use_case: UseCase;
  install_constraint: InstallConstraint;
  budget_tier: BudgetTier;
  family_hint: string | null;   // e.g., "Tami4 Primo", "Aquaphor", "Sapir"
  tami4_slot: Tami4Slot;          // only used when use_case = tami4_replacement
  tami4_family: Tami4Family;      // defaults to tami4_generic
  confidence: Confidence;
  raw_reasoning: string;         // what the LLM understood, for debugging
};

/**
 * Options for lookupRecommendation.
 * refinementMode: true when we're already in an established product lane
 * (budget shift, alternatives request). Skips clarifying questions.
 */
export type LookupOptions = {
  excludeSkus?: string[];
  refinementMode?: boolean;
  /** Set when the constraint clarifying question was already asked this session. */
  constraintQuestionAsked?: boolean;
};

/**
 * A resolved recommendation from the decision map.
 * The handler uses this to render the final response.
 */
export type ProductRecommendation = {
  action: 'recommend' | 'clarify' | 'send_category_page' | 'fallback' | 'no_more_options';
  primary_sku?: string;
  alternative_sku?: string;
  clarifying_question?: string;
  category_page_url?: string;
  reasoning: string;
};
