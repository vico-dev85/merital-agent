import { getOpenAI } from '../openai/client';

export const EMBEDDING_MODEL = 'text-embedding-3-small';
const BATCH_SIZE = 100;

export interface EmbeddingResult {
  sku: string;
  embedding: number[];
  embeddedText: string;
}

async function embedBatch(items: { sku: string; text: string }[]): Promise<EmbeddingResult[]> {
  if (items.length === 0) return [];
  const response = await getOpenAI().embeddings.create({
    model: EMBEDDING_MODEL,
    input: items.map((item) => item.text),
  });
  return response.data.map((d, i) => ({
    sku: items[i].sku,
    embedding: d.embedding,
    embeddedText: items[i].text,
  }));
}

export async function embedMany(
  items: { sku: string; text: string }[]
): Promise<EmbeddingResult[]> {
  const results: EmbeddingResult[] = [];
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    const batchResults = await embedBatch(batch);
    results.push(...batchResults);
    console.log(`  embedded ${Math.min(i + BATCH_SIZE, items.length)}/${items.length}`);
  }
  return results;
}
