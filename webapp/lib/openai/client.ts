import OpenAI from 'openai';

let _client: OpenAI | null = null;

// Lazy singleton — constructed on first call, so env vars are loaded by then.
// Prevents "Missing credentials" errors when scripts import this module before
// loadEnvConfig() runs (ES module imports are hoisted above top-level statements).
export function getOpenAI(): OpenAI {
  if (!_client) {
    _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return _client;
}
