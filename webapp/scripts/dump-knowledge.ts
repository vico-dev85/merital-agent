/**
 * dump-knowledge.ts
 *
 * Prints all bot knowledge and prompts in one readable document.
 * Run: npx tsx scripts/dump-knowledge.ts | less
 * Or:  npx tsx scripts/dump-knowledge.ts > knowledge-dump.txt
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { getTenantConfig } from '../lib/agents/core/tenant-registry';
import { BROWSE_PAGES } from '../lib/agents/tenants/merital/browse-map';
import { GUIDE_MAP } from '../lib/agents/tenants/merital/guide-map';
import { DECISION_MAP } from '../lib/agents/tenants/merital/decision-map';

const SEP  = '═'.repeat(72);
const LINE = '─'.repeat(72);

function section(title: string) {
  console.log('\n' + SEP);
  console.log(`  ${title}`);
  console.log(SEP);
}

function sub(title: string) {
  console.log('\n' + LINE);
  console.log(`  ${title}`);
  console.log(LINE);
}

async function main() {
  const config = await getTenantConfig('merital');
  const facts = config.shopFacts;

  // ── 1. SHOP FACTS ────────────────────────────────────────────────────────
  section('1. SHOP FACTS  (used by policy-handler via get_shop_facts tool)');
  for (const [key, value] of Object.entries(facts)) {
    sub(`topic: ${key}`);
    console.log(value);
  }

  // ── 2. BROWSE MAP ────────────────────────────────────────────────────────
  section('2. BROWSE MAP  (deterministic: message → category URL, 0ms 0 tokens)');
  for (const entry of BROWSE_PAGES) {
    sub(`[${entry.id}]  ${entry.title_he}`);
    console.log(`URL      : ${entry.url}`);
    console.log(`Follow-up: ${entry.follow_up}`);
    console.log(`Patterns : ${entry.patterns.map(p => p.toString()).join('\n           ')}`);
  }

  // ── 3. GUIDE MAP ─────────────────────────────────────────────────────────
  section('3. GUIDE MAP  (deterministic: message → how-to guide URL)');
  for (const entry of GUIDE_MAP) {
    sub(`[${entry.id}]`);
    console.log(`URL      : ${entry.url}`);
    console.log(`Patterns : ${entry.patterns.map(p => p.toString()).join('\n           ')}`);
  }

  // ── 4. DECISION MAP ──────────────────────────────────────────────────────
  section('4. DECISION MAP  (deterministic: use_case + constraint + budget → SKU)');
  for (const [useCase, constraints] of Object.entries(DECISION_MAP)) {
    sub(`use_case: ${useCase}`);
    for (const [constraint, tiers] of Object.entries(constraints as Record<string, unknown>)) {
      console.log(`  constraint: ${constraint}`);
      for (const [tier, rec] of Object.entries(tiers as Record<string, unknown>)) {
        const r = rec as { primary?: string; alternative?: string; reason?: string };
        const alt = r.alternative ? ` | alt: ${r.alternative}` : '';
        console.log(`    ${tier.padEnd(12)}: primary=${r.primary}${alt}`);
        if (r.reason) console.log(`    ${''.padEnd(12)}  → ${r.reason}`);
      }
    }
  }

  // ── 5. HANDLER SYSTEM PROMPTS ────────────────────────────────────────────
  section('5. HANDLER PROMPTS  (what each LLM handler receives as system prompt)');

  // Policy handler
  try {
    const { POLICY_SYSTEM_PROMPT_EXPORT } = await import('../lib/agents/core/handlers/policy-handler');
    if (POLICY_SYSTEM_PROMPT_EXPORT) {
      sub('policy-handler system prompt');
      console.log(POLICY_SYSTEM_PROMPT_EXPORT);
    }
  } catch {
    sub('policy-handler system prompt');
    console.log('(not exported — open webapp/lib/agents/core/handlers/policy-handler.ts)');
  }

  // RAG fallback
  try {
    const { RAG_SYSTEM_PROMPT_EXPORT } = await import('../lib/agents/core/handlers/rag-fallback-handler');
    if (RAG_SYSTEM_PROMPT_EXPORT) {
      sub('rag-fallback system prompt');
      console.log(RAG_SYSTEM_PROMPT_EXPORT);
    }
  } catch {
    sub('rag-fallback system prompt');
    console.log('(not exported — open webapp/lib/agents/core/handlers/rag-fallback-handler.ts)');
  }

  // ── 6. PERSONA / TONE ────────────────────────────────────────────────────
  section('6. PERSONA & TONE  (injected into every LLM handler)');
  const { MERITAL_TONE } = await import('../lib/agents/core/tone-guide');
  console.log(MERITAL_TONE);

  sub('Persona config');
  console.log(JSON.stringify(config.persona, null, 2));

  console.log('\n' + SEP);
  console.log('  END OF DUMP');
  console.log(SEP + '\n');
}

main().catch(console.error);
