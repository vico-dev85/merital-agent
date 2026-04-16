/**
 * Synthetic retrieval evaluation — tests that the right product SKUs surface
 * in the top-N search results for 10 representative Hebrew customer queries.
 *
 * Run: npx tsx scripts/eval-retrieval.ts
 *
 * Purpose:
 *   Measure RAG retrieval quality BEFORE and AFTER re-embedding.
 *   Each test case embeds a query → pgvector top-25 → Cohere Rerank → checks
 *   that required SKUs appear in top-N and forbidden SKUs do NOT appear.
 *
 *   A baseline run (current thin embeddings) documents the score. After
 *   re-embedding with richer text, the score should be ≥ 9/10 pass rate.
 */

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { embedSingleQuery } from '../lib/cohere/embed';
import { rerankCohere } from '../lib/cohere/rerank';
import { createServiceClient } from '../lib/supabase/server';

// ── Configuration ────────────────────────────────────────────────────────────

const TOP_K_VECTOR = 25;   // initial pgvector candidates
const TOP_N_RERANK = 8;    // final reranked results we check against
const MUST_APPEAR_IN = 8;  // SKU must appear in top-8 of reranked results

// ── Test Cases ───────────────────────────────────────────────────────────────

type TestCase = {
  id: string;
  description: string;
  query: string;
  /** product_type_filter to pass to pgvector (null = all) */
  typeFilter: string | null;
  /** At least one of these SKUs must appear in the top MUST_APPEAR_IN results */
  mustContainOneOf: string[];
  /** None of these SKUs may appear in the top TOP_N_RERANK results */
  mustNotContain: string[];
};

const TEST_CASES: TestCase[] = [
  // ── T01: Appliance scale ──────────────────────────────────────────────────
  // avnit4 has product_type='unknown' so typeFilter='main_unit' would exclude it.
  // Use no filter — the agent doesn't filter by type for appliance scale queries.
  {
    id: 'T01',
    description: 'Appliance scale (kettle / washing machine)',
    query: 'יש לי אבנית במכונת הכביסה ובקומקום, מה הפתרון?',
    typeFilter: null,
    mustContainOneOf: ['avnit4'],
    mustNotContain: ['FPB', 'O0BRQNZFRU', 'Z3IY86D2SW', 'QULITC6H6P'],
  },

  // ── T02: Renter, no drill ─────────────────────────────────────────────────
  // Any no-drill / renter-suitable product is a valid match:
  //   22VN9ARUUX = Aquaphor Morion (RO, combined faucet)
  //   meri_top   = Merital Top (filter, self-install no drilling)
  //   XKMZV4L6TI = cold-water system with combined faucet for renters
  {
    id: 'T02',
    description: 'Renter / no-drill — any no-drill product acceptable',
    query: 'גר בדירה שכורה, אי אפשר לקדוח בשיש, רוצה מים נקיים',
    typeFilter: 'main_unit',
    mustContainOneOf: ['22VN9ARUUX', 'meri_top', 'XKMZV4L6TI', 'RO-312S', 'VPJM42QNWJ'],
    mustNotContain: ['avnit4', 'ZGEKMEWD23', 'FPB', 'AX78A1ZMSP'],
  },

  // ── T03: Tami4 Primo filter ───────────────────────────────────────────────
  {
    id: 'T03',
    description: 'Tami4 Primo — replacement filter (must NOT return Basic)',
    query: 'צריך להחליף פילטר לתמי4 פרימו',
    typeFilter: 'replacement_part',
    mustContainOneOf: ['FPB', '37TM400'],
    mustNotContain: ['avnit4', '22VN9ARUUX', 'LW066GTE9R', 'RATB1RH1X5'],
  },

  // ── T04: Whole-house scale ────────────────────────────────────────────────
  // Many whole-house scale/softener products are valid:
  //   avnitondual / ZGEKMEWD23 / sapir-alpha = our hero SKUs
  //   OJOKORZIOX / NZVZENSLQK = KalyxX water softeners (also valid hard-water solutions)
  //   AF0BLDIQ3B = Aquaphor Crystal A (multi-stage system that addresses scale)
  //   slr / sapir-alpha = Amiad Sapir compact scale filter
  {
    id: 'T04',
    description: 'Whole-house limescale — entry-point treatment',
    query: 'מים קשים בכל הבית, אבנית בברזים, בדוד, ובמקלחת — מה הפתרון?',
    typeFilter: 'main_unit',
    mustContainOneOf: ['avnitondual', 'ZGEKMEWD23', 'sapir-alpha', 'OJOKORZIOX', 'NZVZENSLQK', 'AF0BLDIQ3B', 'slr'],
    mustNotContain: ['FPB', 'O0BRQNZFRU', 'Z3IY86D2SW', 'RATB1RH1X5'],
  },

  // ── T05: Chlorine smell / bad taste ──────────────────────────────────────
  {
    id: 'T05',
    description: 'Bad taste / chlorine smell — drinking water filter',
    query: 'המים אצלנו מסריחים מכלור, טעם רע, איך לסנן את המים?',
    typeFilter: 'main_unit',
    mustContainOneOf: ['G3ARWDIH46', 'LW066GTE9R', 'meri3', '22VN9ARUUX'],
    mustNotContain: ['avnit4', 'ZGEKMEWD23', 'avnitondual', 'FPB'],
  },

  // ── T06: Explicit RO / osmosis ────────────────────────────────────────────
  // Many RO systems are valid. LW066GTE9R is excluded from the must-list
  // because it currently has no description — it should still surface but
  // we don't force it. Any under-sink RO system is correct.
  {
    id: 'T06',
    description: 'Explicit reverse osmosis / RO system request',
    query: 'אני רוצה מערכת אוסמוזה הפוכה להתקנה מתחת לכיור',
    typeFilter: 'main_unit',
    mustContainOneOf: ['LW066GTE9R', '4RW23P61K4', 'osmo5', '22VN9ARUUX', 'DMFWBPKMF6', 'HA8HBB8TCV'],
    mustNotContain: ['FPB', 'avnit4', 'RATB1RH1X5', 'D9392HX9K3'],
  },

  // ── T07: Mini bar with Shabbat mechanism ─────────────────────────────────
  {
    id: 'T07',
    description: 'Mini bar / water bar with Shabbat mechanism',
    query: 'מחפש בר מים לחם עם מנגנון שבת',
    typeFilter: 'main_unit',
    mustContainOneOf: ['RATB1RH1X5', 'NYUA0Y8QEE'],
    mustNotContain: ['FPB', 'avnit4', 'G3ARWDIH46', 'LW066GTE9R'],
  },

  // ── T08: Tami4 UV lamp only ───────────────────────────────────────────────
  {
    id: 'T08',
    description: 'Tami4 UV lamp replacement (lamp only, not filter set)',
    query: 'צריך להחליף רק את מנורת ה-UV של תמי4',
    typeFilter: 'replacement_part',
    mustContainOneOf: ['AX78A1ZMSP', 'LK3OOZ2CSA'],
    mustNotContain: ['avnit4', '22VN9ARUUX', 'LW066GTE9R', 'RATB1RH1X5'],
  },

  // ── T09: Aquarium RO ──────────────────────────────────────────────────────
  {
    id: 'T09',
    description: 'RO system for aquarium / fish tank',
    query: 'צריך מערכת אוסמוזה הפוכה לאקווריום לדגים',
    typeFilter: null,
    mustContainOneOf: ['osmo_fish3'],
    mustNotContain: ['FPB', 'RATB1RH1X5', 'avnit4', 'D9392HX9K3'],
  },

  // ── T10: Pitcher / no installation ───────────────────────────────────────
  // D9392HX9K3 = Aquaphor Provence pitcher (main one)
  // ZE0SFTZWF3 = Aquaphor Smile pitcher (another pitcher)
  // Both are valid. Key check: no under-sink systems or scale products.
  {
    id: 'T10',
    description: 'Portable pitcher — no installation at all',
    query: 'מחפש קנקן סינון מים נייד, בלי שום התקנה',
    typeFilter: null,
    mustContainOneOf: ['D9392HX9K3', 'ZE0SFTZWF3'],
    mustNotContain: ['avnit4', 'ZGEKMEWD23', 'FPB', 'AX78A1ZMSP'],
  },
];

// ── Runner ───────────────────────────────────────────────────────────────────

type TestResult = {
  id: string;
  description: string;
  query: string;
  passed: boolean;
  missingRequired: string[];
  forbiddenFound: string[];
  topResults: Array<{ sku: string; title: string; score: number; rank: number }>;
  vectorHits: string[];   // top-25 SKUs from pgvector (before rerank)
  errorMessage?: string;
};

async function runTest(tc: TestCase): Promise<TestResult> {
  const sb = createServiceClient();

  // Step 1: Embed query
  const embedding = await embedSingleQuery(tc.query);

  // Step 2: pgvector top-25
  const { data, error } = await sb.rpc('merital_search_products', {
    query_embedding: embedding,
    top_k: TOP_K_VECTOR,
    product_type_filter: tc.typeFilter,
  });

  if (error) {
    return {
      id: tc.id,
      description: tc.description,
      query: tc.query,
      passed: false,
      missingRequired: tc.mustContainOneOf,
      forbiddenFound: [],
      topResults: [],
      vectorHits: [],
      errorMessage: `pgvector RPC error: ${error.message}`,
    };
  }

  const candidates = (data ?? []) as Array<{
    sku: string;
    title: string;
    one_line_he: string | null;
    short_description: string | null;
    similarity: number;
  }>;

  const vectorHits = candidates.map(c => c.sku);

  if (candidates.length === 0) {
    return {
      id: tc.id,
      description: tc.description,
      query: tc.query,
      passed: false,
      missingRequired: tc.mustContainOneOf,
      forbiddenFound: [],
      topResults: [],
      vectorHits: [],
      errorMessage: 'pgvector returned 0 results',
    };
  }

  // Step 3: Cohere Rerank top-N
  const rerankInputs = candidates.map(c => ({
    id: c.sku,
    text: `${c.title}. ${c.one_line_he ?? c.short_description ?? ''}`.trim(),
  }));

  let reranked: Array<{ id: string; score: number }> = [];
  try {
    reranked = await rerankCohere(tc.query, rerankInputs, TOP_N_RERANK);
  } catch (err) {
    // Fall back to vector order
    reranked = candidates.slice(0, TOP_N_RERANK).map(c => ({
      id: c.sku,
      score: c.similarity,
    }));
  }

  const bySku = new Map(candidates.map(c => [c.sku, c]));
  const topResults = reranked.map((r, i) => ({
    sku: r.id,
    title: bySku.get(r.id)?.title ?? '?',
    score: r.score,
    rank: i + 1,
  }));

  const topSkus = topResults.map(r => r.sku);
  const topFiveSkus = topSkus.slice(0, MUST_APPEAR_IN);

  // Step 4: Assertions
  const missingRequired = tc.mustContainOneOf.every(sku => !topFiveSkus.includes(sku))
    ? tc.mustContainOneOf  // none found
    : [];

  const forbiddenFound = tc.mustNotContain.filter(sku => topSkus.includes(sku));

  const passed = missingRequired.length === 0 && forbiddenFound.length === 0;

  return {
    id: tc.id,
    description: tc.description,
    query: tc.query,
    passed,
    missingRequired,
    forbiddenFound,
    topResults,
    vectorHits,
  };
}

// ── Pretty Printer ────────────────────────────────────────────────────────────

function pad(s: string, n: number): string {
  return s.padEnd(n).slice(0, n);
}

async function main() {
  console.log('\n════════════════════════════════════════════════════════════════');
  console.log(' RETRIEVAL EVAL — Merital Bot RAG');
  console.log(`   vector top-${TOP_K_VECTOR} → Cohere Rerank top-${TOP_N_RERANK} → must be in top-${MUST_APPEAR_IN}`);
  console.log('════════════════════════════════════════════════════════════════\n');

  const results: TestResult[] = [];

  for (const tc of TEST_CASES) {
    process.stdout.write(`  ${tc.id}  ${pad(tc.description, 50)} ... `);
    try {
      const result = await runTest(tc);
      results.push(result);
      console.log(result.passed ? 'PASS' : 'FAIL');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        id: tc.id,
        description: tc.description,
        query: tc.query,
        passed: false,
        missingRequired: tc.mustContainOneOf,
        forbiddenFound: [],
        topResults: [],
        vectorHits: [],
        errorMessage: msg,
      });
      console.log(`ERROR: ${msg}`);
    }
  }

  // ── Per-test detail (failures first) ────────────────────────────────────
  const failures = results.filter(r => !r.passed);
  const passes = results.filter(r => r.passed);

  if (failures.length > 0) {
    console.log('\n────────────────────────────────────────────────────────────────');
    console.log(' FAILURES — detail');
    console.log('────────────────────────────────────────────────────────────────');
    for (const r of failures) {
      console.log(`\n  ${r.id}: ${r.description}`);
      console.log(`  Query: "${r.query}"`);
      if (r.errorMessage) {
        console.log(`  Error: ${r.errorMessage}`);
        continue;
      }
      if (r.missingRequired.length > 0) {
        console.log(`  MISSING (expected one of): ${r.missingRequired.join(', ')}`);
        console.log(`  (required SKU was not in top-${MUST_APPEAR_IN} reranked results)`);
        console.log(`  Vector top-25 had required? ${r.vectorHits.some(s => r.missingRequired.includes(s)) ? 'YES — lost in rerank' : 'NO — not retrieved at all'}`);
      }
      if (r.forbiddenFound.length > 0) {
        console.log(`  FORBIDDEN SKUs in top-${TOP_N_RERANK}: ${r.forbiddenFound.join(', ')}`);
      }
      console.log(`  Top-${TOP_N_RERANK} results:`);
      for (const res of r.topResults) {
        const flag = r.forbiddenFound.includes(res.sku) ? ' ← FORBIDDEN' : '';
        console.log(`    ${String(res.rank).padStart(2)}. [${res.sku}] ${res.title.slice(0, 55)} (${res.score.toFixed(3)})${flag}`);
      }
    }
  }

  // ── Per-test detail (passes) ─────────────────────────────────────────────
  console.log('\n────────────────────────────────────────────────────────────────');
  console.log(' PASSES — top-3 for each');
  console.log('────────────────────────────────────────────────────────────────');
  for (const r of passes) {
    console.log(`\n  ${r.id}: ${r.description}`);
    for (const res of r.topResults.slice(0, 3)) {
      console.log(`    ${String(res.rank).padStart(2)}. [${res.sku}] ${res.title.slice(0, 55)} (${res.score.toFixed(3)})`);
    }
  }

  // ── Summary ──────────────────────────────────────────────────────────────
  const total = results.length;
  const passed = results.filter(r => r.passed).length;
  console.log('\n════════════════════════════════════════════════════════════════');
  console.log(` SCORE: ${passed}/${total}  (${Math.round(passed / total * 100)}%)`);
  console.log('════════════════════════════════════════════════════════════════\n');

  if (passed < total) {
    console.log(' Next step: run scripts/embed-products.ts to rebuild embeddings');
    console.log('            with richer text (one_line_he + description_plain + tags)');
    console.log('            then re-run this eval to verify improvement.\n');
  } else {
    console.log(' All tests pass — embeddings are good quality.\n');
  }

  process.exit(passed === total ? 0 : 1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
