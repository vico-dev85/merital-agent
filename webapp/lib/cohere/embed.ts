import { getCohere } from './client';
import { normalizeHebrew } from '@/lib/rag/hebrew-normalize';

const MODEL = 'embed-v4.0';
// Cohere trial tier: 100K tokens/min, ~100 calls/min.
// 40 products × ~500 tokens = ~20K tokens per batch — safe.
// Sleep 15s between batches to stay well under the token limit.
const BATCH_SIZE = 40;
const INTER_BATCH_SLEEP_MS = 15000;
const MAX_RETRIES = 5;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function embedBatch(
  batch: string[],
  inputType: 'search_document' | 'search_query'
): Promise<number[][]> {
  let attempt = 0;
  while (true) {
    try {
      const res = await getCohere().embed({
        model: MODEL,
        texts: batch,
        inputType,
        embeddingTypes: ['float'],
        outputDimension: 1536,
      });
      const floats = res.embeddings.float;
      if (!floats) throw new Error('Cohere embed returned no float embeddings');
      return floats;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 429 && attempt < MAX_RETRIES) {
        const waitMs = 30000 * (attempt + 1);
        console.log(`  [cohere] 429 rate limit — waiting ${waitMs / 1000}s before retry ${attempt + 1}/${MAX_RETRIES}`);
        await sleep(waitMs);
        attempt++;
        continue;
      }
      throw err;
    }
  }
}

export async function embedCohere(
  texts: string[],
  inputType: 'search_document' | 'search_query'
): Promise<number[][]> {
  if (texts.length === 0) return [];

  const normalized = texts.map(normalizeHebrew);
  const results: number[][] = [];
  const isDocument = inputType === 'search_document';

  for (let i = 0; i < normalized.length; i += BATCH_SIZE) {
    const batch = normalized.slice(i, i + BATCH_SIZE);
    const floats = await embedBatch(batch, inputType);
    results.push(...floats);

    if (isDocument && i + BATCH_SIZE < normalized.length) {
      console.log(`  [cohere] batch ${Math.min(i + BATCH_SIZE, normalized.length)}/${normalized.length}, sleeping ${INTER_BATCH_SLEEP_MS / 1000}s to respect rate limits...`);
      await sleep(INTER_BATCH_SLEEP_MS);
    }
  }

  return results;
}

export async function embedSingleQuery(text: string): Promise<number[]> {
  const [vec] = await embedCohere([text], 'search_query');
  return vec;
}
