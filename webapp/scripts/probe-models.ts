import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import OpenAI from 'openai';

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const candidates = ['gpt-5-mini', 'gpt-5.1', 'gpt-5.1-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4o-mini'];

(async () => {
  for (const model of candidates) {
    try {
      const res = await client.chat.completions.create({
        model,
        messages: [{ role: 'user', content: 'say hi' }],
        max_tokens: 5,
      });
      console.log(`OK ${model}: ${res.model}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`FAIL ${model}: ${msg.slice(0, 100)}`);
    }
  }
  process.exit(0);
})();
