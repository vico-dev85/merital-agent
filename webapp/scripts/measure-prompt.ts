import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { getTenantConfig } from '../lib/agents/core/tenant-registry';
import { buildSystemPrompt } from '../lib/agents/core/prompt-template';

async function main() {
  const config = await getTenantConfig('merital');
  const prompt = buildSystemPrompt(config, {
    activeProductSku: null,
    linkedProductSkus: [],
    queriesTriedThisTurn: [],
  });
  console.log('Static system prompt:');
  console.log('  chars:', prompt.length);
  console.log('  approx tokens (chars/3.5):', Math.round(prompt.length / 3.5));
  console.log('  lines:', prompt.split('\n').length);
}
main().catch(console.error);
