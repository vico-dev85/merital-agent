import { CohereClientV2 } from 'cohere-ai';

let client: CohereClientV2 | null = null;

export function getCohere(): CohereClientV2 {
  if (!client) {
    const token = process.env.COHERE_API_KEY;
    if (!token) throw new Error('COHERE_API_KEY missing from env');
    client = new CohereClientV2({ token });
  }
  return client;
}
