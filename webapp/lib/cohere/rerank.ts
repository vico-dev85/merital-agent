import { getCohere } from './client';

const MODEL = 'rerank-v3.5';

export type RerankInput = { id: string; text: string };
export type RerankResult = { id: string; score: number };

export async function rerankCohere(
  query: string,
  documents: RerankInput[],
  topK: number
): Promise<RerankResult[]> {
  if (documents.length === 0) return [];
  const res = await getCohere().rerank({
    model: MODEL,
    query,
    documents: documents.map(d => d.text),
    topN: Math.min(topK, documents.length),
  });
  return res.results.map(r => ({
    id: documents[r.index].id,
    score: r.relevanceScore,
  }));
}
