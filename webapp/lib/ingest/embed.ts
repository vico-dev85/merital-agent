import { embedCohere } from '../cohere/embed';

export const EMBEDDING_MODEL = 'embed-v4.0';

export interface EmbeddingResult {
  sku: string;
  embedding: number[];
  embeddedText: string;
}

export async function embedMany(
  items: { sku: string; text: string }[]
): Promise<EmbeddingResult[]> {
  if (items.length === 0) return [];
  console.log(`  embedding ${items.length} products with Cohere ${EMBEDDING_MODEL}...`);
  const texts = items.map((item) => item.text);
  const vectors = await embedCohere(texts, 'search_document');
  if (vectors.length !== items.length) {
    throw new Error(`Cohere returned ${vectors.length} vectors for ${items.length} inputs`);
  }
  return items.map((item, i) => ({
    sku: item.sku,
    embedding: vectors[i],
    embeddedText: item.text,
  }));
}
