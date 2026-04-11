// Read a bot-test report and print a focused analysis of failures + patterns.
// Usage: npx tsx scripts/analyze-test-report.ts test-reports/bot-test-XXXXX.json

import * as fs from 'node:fs';

interface Report {
  runId: number;
  duration: string;
  results: any[];
}

const path = process.argv[2];
if (!path) {
  console.error('Usage: npx tsx scripts/analyze-test-report.ts <report.json>');
  process.exit(1);
}

const report: Report = JSON.parse(fs.readFileSync(path, 'utf-8'));

console.log(`=== Analysis of ${path} ===`);
console.log(`Run ID: ${report.runId}, duration: ${report.duration}s`);
console.log(`Total cases: ${report.results.length}`);
console.log();

const fails = report.results.filter((r: any) => r.verdict === 'fail');
const passes = report.results.filter((r: any) => r.verdict === 'pass');
console.log(`Pass: ${passes.length}  Fail: ${fails.length}`);
console.log();

console.log('═══════════════════════════════════════════════════════════════════');
console.log('FAILED CASES — detailed view');
console.log('═══════════════════════════════════════════════════════════════════');

for (const c of fails) {
  console.log(`\n━━━ [${c.category}] ${c.label} ━━━`);
  for (let i = 0; i < c.turns.length; i++) {
    const turn = c.turns[i];
    console.log(`\n  Turn ${i + 1}: "${turn.message}"`);
    if (turn.expect) {
      console.log(`  Expect: ${JSON.stringify(turn.expect)}`);
    }
    console.log(`  Got action: ${turn.result.action}`);
    if (turn.result.action !== 'silent') {
      console.log(`  Got text:   ${turn.result.text}`);
      if (turn.result.action === 'answer') {
        console.log(`  Returned SKUs: [${turn.result.products.map((p: any) => p.sku).join(', ')}]`);
        console.log(`  Returned titles:`);
        for (const p of turn.result.products) {
          console.log(`    - ${p.sku}: ${p.title}`);
        }
      }
      if (turn.result.action === 'escalate') {
        console.log(`  Reason: ${turn.result.reason}`);
      }
      if (turn.result.capability) {
        console.log(`  Capability: ${turn.result.capability}`);
      }
      if (turn.result.metadata) {
        const m = turn.result.metadata;
        if (m.retrieved_skus) {
          console.log(`  Retrieval top 10:`);
          for (let j = 0; j < Math.min(10, m.retrieved_skus.length); j++) {
            console.log(
              `    [${m.retrieved_scores?.[j]?.toFixed(3) ?? '?'}] ${m.retrieved_skus[j]}: ${m.retrieved_titles?.[j] ?? ''}`
            );
          }
        }
        if (m.entities) console.log(`  Entities: ${JSON.stringify(m.entities)}`);
        if (m.tag_filter) console.log(`  Tag filter: ${JSON.stringify(m.tag_filter)}`);
        if (m.query_tokens) console.log(`  Tokens: [${m.query_tokens.join(', ')}]`);
        if (m.pinned_sku) console.log(`  Pinned SKU: ${m.pinned_sku}`);
      }
    }
    for (const ck of turn.checks) {
      if (!ck.pass) {
        console.log(`  ✗ FAILED: ${ck.name}`);
        if (ck.detail) console.log(`    ${ck.detail}`);
      }
    }
  }
}

console.log('\n\n═══════════════════════════════════════════════════════════════════');
console.log('PASSED CASES — quick titles for context');
console.log('═══════════════════════════════════════════════════════════════════');
for (const c of passes) {
  console.log(`  ✓ [${c.category}] ${c.label}`);
}
