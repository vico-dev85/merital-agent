import { getCohere } from './client';
import { normalizeHebrew } from '@/lib/rag/hebrew-normalize';

const MODEL = 'embed-v4.0';
const BATCH_SIZE = 96;

export async function embedCohere(
  texts: string[],
  inputType: 'search_document' | 'search_query'
): Promise<number[][]> {
  if (texts.length === 0) return [];

  const normalized = texts.map(normalizeHebrew);
  const results: number[][] = [];

  for (let i = 0; i < normalized.length; i += BATCH_SIZE) {
    const batch = normalized.slice(i, i + BATCH_SIZE);
    const res = await getCohere().embed({
      model: MODEL,
      texts: batch,
      inputType,
      embeddingTypes: ['float'],
      outputDimension: 1536,
    });
    const floats = res.embeddings.float;
    if (!floats) {
      throw new Error('Cohere embed returned no float embeddings');
    }
    results.push(...floats);
  }

  return results;
}

export async function embedSingleQuery(text: string): Promise<number[]> {
  const [vec] = await embedCohere([text], 'search_query');
  return vec;
}
