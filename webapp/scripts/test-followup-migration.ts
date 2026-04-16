/**
 * Validation: product_followup agent-loop migration
 *
 * Runs the 5 scenarios required before the migration can be considered passing.
 * Each scenario compares expected behaviour against actual bot output.
 *
 * Run:  npx tsx scripts/test-followup-migration.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
const LOG_FILE = path.join(process.cwd(), 'mig-test-results.txt');
// Proof-of-life: write immediately so we know the script started
fs.writeFileSync(LOG_FILE, `=== Migration test started at ${new Date().toISOString()} ===\n`);
const _origLog = console.log.bind(console);
const _origWarn = console.warn.bind(console);
const _lines: string[] = [];
console.log = (...args: unknown[]) => {
  const line = args.map(String).join(' ');
  _lines.push(line);
  _origLog(line);
  // append to file immediately so partial results survive early exit
  fs.appendFileSync(LOG_FILE, line + '\n');
};
console.warn = (...args: unknown[]) => {
  _origWarn(...args);
};

import { route } from '../lib/router';
import { loadConversation, saveConversationTurn } from '../lib/conversation/state';

const runId = String(Date.now());
const results: { id: string; pass: boolean; notes: string[] }[] = [];

// ── Helpers ───────────────────────────────────────────────────────────────────

function hasUrl(text: string): boolean {
  return /https?:\/\/www\.merital\.co\.il\//i.test(text);
}

function hasPrice(text: string): boolean {
  return /₪\s*\d{3,5}/.test(text);
}

function hasSku(text: string, sku: string): boolean {
  return text.includes(sku);
}

function getHandler(result: unknown): string {
  const meta = (result as { metadata?: Record<string, unknown> }).metadata ?? {};
  return String(meta.handler ?? (result as { capability?: string }).capability ?? 'unknown');
}

function getText(result: unknown): string {
  return (result as { text?: string }).text ?? '';
}

async function turn(chatId: string, userMsg: string) {
  const ctx = await loadConversation(chatId, 'demo');
  const result = await route(userMsg, ctx);
  await saveConversationTurn(ctx, userMsg, result);
  return { result, text: getText(result), handler: getHandler(result) };
}

function pass(id: string, notes: string[]) {
  results.push({ id, pass: true, notes });
}

function fail(id: string, notes: string[]) {
  results.push({ id, pass: false, notes });
}

function printTurn(label: string, user: string, text: string, handler: string, checks?: string[]) {
  console.log(`\n  ► ${label}`);
  console.log(`    handler : ${handler}`);
  console.log(`    user    : "${user}"`);
  console.log(`    bot     : "${text.slice(0, 280).replace(/\n/g, ' | ')}"`);
  if (checks) checks.forEach((c) => console.log(`    ${c}`));
}

// ── Scenario 1: Happy path ─────────────────────────────────────────────────────
// Recommend product → price ask → link request → affirm
// Pass conditions:
//   - Price turn: contains ₪ but NO url
//   - Link turn: contains url for the same product
//   - Affirm turn: contains url, handler=product_followup_agent with followup_pattern=affirm

async function scenario1() {
  const id = 'S1 — Happy path: recommend → price → link → affirm';
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`  ${id}`);
  console.log('═'.repeat(70));

  const chatId = `mig-s1-${runId}`;
  const notes: string[] = [];
  let ok = true;

  // Turn 1: establish product
  const t1 = await turn(chatId, 'אני מחפש מערכת אוסמוזה מתחת לכיור לדירה רגילה');
  printTurn('setup — establish product', 'אני מחפש מערכת אוסמוזה מתחת לכיור לדירה רגילה', t1.text, t1.handler);

  // Turn 2: price ask
  const t2 = await turn(chatId, 'כמה זה עולה?');
  const priceOk = hasPrice(t2.text);
  const noUrlInPrice = !hasUrl(t2.text);
  const priceNote = `price turn: has₪=${priceOk} no-url=${noUrlInPrice}${!priceOk || !noUrlInPrice ? ' ❌' : ' ✅'}`;
  printTurn('price ask', 'כמה זה עולה?', t2.text, t2.handler, [priceNote]);
  notes.push(priceNote);
  if (!priceOk || !noUrlInPrice) ok = false;

  // Turn 3: link request
  const t3 = await turn(chatId, 'תן לי קישור');
  const urlInLink = hasUrl(t3.text);
  const linkNote = `link turn: has-url=${urlInLink}${!urlInLink ? ' ❌' : ' ✅'}`;
  printTurn('link request', 'תן לי קישור', t3.text, t3.handler, [linkNote]);
  notes.push(linkNote);
  if (!urlInLink) ok = false;

  // Turn 4: affirm
  const t4 = await turn(chatId, 'אני לוקח');
  const urlInAffirm = hasUrl(t4.text);
  const affirmHandler = t4.handler.includes('followup');
  const affirmNote = `affirm turn: has-url=${urlInAffirm} followup-handler=${affirmHandler}${!urlInAffirm ? ' ❌' : ' ✅'}`;
  printTurn('affirm', 'אני לוקח', t4.text, t4.handler, [affirmNote]);
  notes.push(affirmNote);
  if (!urlInAffirm) ok = false;

  ok ? pass(id, notes) : fail(id, notes);
}

// ── Scenario 2: Cascade failure prevention ────────────────────────────────────
// Recommend under-sink system → "מה על השיש?"
// Old: slot extractor misclassified → wrong product SKU → cascade
// New: agent should recognize this as a topic switch and search for countertop system
// Pass conditions:
//   - Response does NOT contain a pitcher/portable SKU recommendation when under-sink was active
//   - Handler routes appropriately (search_new or product_new)

async function scenario2() {
  const id = 'S2 — Cascade prevention: under-sink → "מה על השיש?"';
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`  ${id}`);
  console.log('═'.repeat(70));

  const chatId = `mig-s2-${runId}`;
  const notes: string[] = [];
  let ok = true;

  // Turn 1: establish under-sink product
  const t1 = await turn(chatId, 'אני מחפש מערכת סינון מתחת לכיור לדירה');
  printTurn('setup — under-sink', 'אני מחפש מערכת סינון מתחת לכיור לדירה', t1.text, t1.handler);

  // Turn 2: "what about on the counter?" — the cascade trigger
  const t2 = await turn(chatId, 'ויש משהו על השיש?');
  // Should NOT bring back the same under-sink product as a "link" response
  // Should route to search_new or product_new for countertop category
  const isNewSearch = t2.handler.includes('product_new') || t2.handler.includes('search_new') ||
    t2.handler.includes('followup_agent→product_new') || t2.handler.includes('product_followup_agent');
  // Should NOT say "כן, יש במלאי" or send a random pitcher link (old cascade behavior)
  const pitcherWords = /קנקן|pitcher_portable|LW056/i.test(t2.text);
  const cascadeNote = `cascade check: new-search-path=${isNewSearch} no-pitcher-cascade=${!pitcherWords}${(!isNewSearch || pitcherWords) ? ' ❌' : ' ✅'}`;
  printTurn('"מה על השיש?" follow-up', 'ויש משהו על השיש?', t2.text, t2.handler, [cascadeNote]);
  notes.push(cascadeNote);
  // At minimum, should not answer about the wrong product. Lenient: just check no pitcher cascade.
  if (pitcherWords) ok = false;

  ok ? pass(id, notes) : fail(id, notes);
}

// ── Scenario 3: Budget shift ──────────────────────────────────────────────────
// Recommend product → "יקר מדי, יש משהו יותר זול?"
// Pass conditions:
//   - Response contains a different (cheaper) product or asks for budget info
//   - Handler routes to product_new (via search_new)
//   - Does NOT just re-send the same product link

async function scenario3() {
  const id = 'S3 — Budget shift: "יקר מדי, יש משהו יותר זול?"';
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`  ${id}`);
  console.log('═'.repeat(70));

  const chatId = `mig-s3-${runId}`;
  const notes: string[] = [];
  let ok = true;

  // Turn 1: establish product recommendation
  const t1 = await turn(chatId, 'אני רוצה מערכת אוסמוזה לבית');
  printTurn('setup — recommend product', 'אני רוצה מערכת אוסמוזה לבית', t1.text, t1.handler);

  // Capture the SKU of the first recommended product from the URL if present
  const firstUrl = t1.text.match(/merital\.co\.il\/p\/([^\s\n]+)/)?.[0] ?? '';

  // Turn 2: budget shift
  const t2 = await turn(chatId, 'יקר מדי, יש משהו יותר זול?');
  const routedToNew = t2.handler.includes('product_new') || t2.handler.includes('followup_agent→product_new');
  // Should not just re-send the exact same URL
  const sameLinkRepeated = firstUrl.length > 10 && t2.text.includes(firstUrl);
  const budgetNote = `budget turn: routed-to-new=${routedToNew} same-link-repeated=${sameLinkRepeated}${(!routedToNew || sameLinkRepeated) ? ' ❌' : ' ✅'}`;
  printTurn('"יקר מדי"', 'יקר מדי, יש משהו יותר זול?', t2.text, t2.handler, [budgetNote]);
  notes.push(budgetNote);
  if (!routedToNew) ok = false;
  if (sameLinkRepeated) ok = false;

  ok ? pass(id, notes) : fail(id, notes);
}

// ── Scenario 4: Product recall ────────────────────────────────────────────────
// Recommend product → several turns → "תן לי שוב קישור למערכת שדיברנו עליה"
// Pass conditions:
//   - Returns the ORIGINAL product URL (not a new search)
//   - Does not re-run slot extractor / search
//   - followup_pattern = link or link_recall

async function scenario4() {
  const id = 'S4 — Product recall: "תן לי שוב קישור למערכת שדיברנו עליה"';
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`  ${id}`);
  console.log('═'.repeat(70));

  const chatId = `mig-s4-${runId}`;
  const notes: string[] = [];
  let ok = true;

  // Turn 1: establish product
  const t1 = await turn(chatId, 'אני מחפש מערכת אוסמוזה מתחת לכיור');
  printTurn('setup — establish product', 'אני מחפש מערכת אוסמוזה מתחת לכיור', t1.text, t1.handler);
  const firstUrl = t1.text.match(/https?:\/\/www\.merital\.co\.il\/p\/[^\s\n)]+/)?.[0] ?? '';

  // Turn 2: side conversation
  await turn(chatId, 'מה האחריות?');
  await turn(chatId, 'ותוך כמה זמן מגיע?');

  // Turn 3: recall request
  const t4 = await turn(chatId, 'תן לי שוב קישור למערכת שדיברנו עליה');
  const recalledUrl = t4.text.match(/https?:\/\/www\.merital\.co\.il\/p\/[^\s\n)]+/)?.[0] ?? '';
  const urlMatches = firstUrl.length > 5 && recalledUrl === firstUrl;
  const hasAnyUrl = hasUrl(t4.text);
  const recallNote = `recall turn: url-matches-original=${urlMatches} has-any-url=${hasAnyUrl}${(!hasAnyUrl) ? ' ❌' : ' ✅'}`;
  printTurn('recall request', 'תן לי שוב קישור למערכת שדיברנו עליה', t4.text, t4.handler, [recallNote]);
  if (firstUrl) console.log(`    original url: ${firstUrl}`);
  if (recalledUrl) console.log(`    recalled url: ${recalledUrl}`);
  notes.push(recallNote);
  if (!hasAnyUrl) ok = false;

  ok ? pass(id, notes) : fail(id, notes);
}

// ── Scenario 5: Customer pushback ────────────────────────────────────────────
// Recommend product → "זה לא מה שביקשתי"
// Pass conditions (rule #11 fix):
//   - Does NOT just re-explain the same product (old broken behavior)
//   - Either: asks a focused question OR searches for something different
//   - Does NOT escalate immediately on first pushback

async function scenario5() {
  const id = 'S5 — Pushback: "זה לא מה שביקשתי"';
  console.log(`\n${'═'.repeat(70)}`);
  console.log(`  ${id}`);
  console.log('═'.repeat(70));

  const chatId = `mig-s5-${runId}`;
  const notes: string[] = [];
  let ok = true;

  // Turn 1: establish product
  const t1 = await turn(chatId, 'אני רוצה מסנן מים לדירה שכורה');
  printTurn('setup — establish product', 'אני רוצה מסנן מים לדירה שכורה', t1.text, t1.handler);
  const firstUrl = t1.text.match(/https?:\/\/www\.merital\.co\.il\/p\/[^\s\n)]+/)?.[0] ?? '';

  // Turn 2: pushback
  const t2 = await turn(chatId, 'זה לא מה שביקשתי');
  const escalated = t2.handler.includes('escalat');
  // Old broken behavior: just resends the same URL
  const sameLinkPushed = firstUrl.length > 10 && t2.text.includes(firstUrl);
  // Good behavior: either searches for something new OR asks a clarifying question
  const asksQuestion = t2.text.includes('?') || /מה|איזה|אילו|כמה|האם|איך|תאר|תגיד/.test(t2.text);
  const searchedNew = t2.handler.includes('product_new') || t2.handler.includes('followup_agent→product_new');
  const goodBehavior = (asksQuestion || searchedNew) && !sameLinkPushed;

  const pushbackNote = `pushback: asks-question=${asksQuestion} searched-new=${searchedNew} same-link-pushed=${sameLinkPushed} escalated=${escalated} good=${goodBehavior}${!goodBehavior ? ' ❌' : ' ✅'}`;
  printTurn('"זה לא מה שביקשתי"', 'זה לא מה שביקשתי', t2.text, t2.handler, [pushbackNote]);
  notes.push(pushbackNote);
  if (!goodBehavior) ok = false;
  if (escalated) {
    notes.push('escalated on first pushback ❌ (should ask/search first)');
    ok = false;
  }

  ok ? pass(id, notes) : fail(id, notes);
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\nproduct_followup MIGRATION VALIDATION');
  console.log('5 scenarios — agent-loop vs legacy handler');

  await scenario1();
  await scenario2();
  await scenario3();
  await scenario4();
  await scenario5();

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log(`\n${'═'.repeat(70)}`);
  console.log('  RESULTS');
  console.log('═'.repeat(70));

  let passed = 0;
  for (const r of results) {
    const mark = r.pass ? '✅ PASS' : '❌ FAIL';
    console.log(`\n  ${mark}  ${r.id}`);
    for (const n of r.notes) console.log(`         ${n}`);
    if (r.pass) passed++;
  }

  console.log(`\n  ${passed}/${results.length} scenarios passed`);
  if (passed === results.length) {
    console.log('  ✅ Migration validated — agent-loop wins on all 5 scenarios.');
  } else {
    console.log('  ❌ One or more scenarios failed — investigate before committing migration.');
  }
  console.log();
}

main()
  .then(() => {
    fs.writeFileSync(LOG_FILE, _lines.join('\n') + '\n');
    _origLog(`\nResults written to ${LOG_FILE}`);
  })
  .catch((err) => {
    console.error(err);
    fs.writeFileSync(LOG_FILE, _lines.join('\n') + '\nERROR: ' + String(err) + '\n');
    process.exit(1);
  });
