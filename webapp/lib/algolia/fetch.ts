import type { AlgoliaSearchResponse } from './types';

interface FetchOptions {
  hitsPerPage?: number;
  page?: number;
}

export async function fetchCatalog(options: FetchOptions = {}): Promise<AlgoliaSearchResponse> {
  const { hitsPerPage = 1000, page = 0 } = options;
  const appId = process.env.ALGOLIA_APP_ID;
  const apiKey = process.env.ALGOLIA_API_KEY;
  const indexName = process.env.ALGOLIA_INDEX_NAME;

  if (!appId || !apiKey || !indexName) {
    throw new Error('Missing Algolia env vars: ALGOLIA_APP_ID, ALGOLIA_API_KEY, ALGOLIA_INDEX_NAME');
  }

  const response = await fetch(
    `https://${appId.toLowerCase()}-dsn.algolia.net/1/indexes/${indexName}/query`,
    {
      method: 'POST',
      headers: {
        'X-Algolia-Application-Id': appId,
        'X-Algolia-API-Key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        params: `query=&hitsPerPage=${hitsPerPage}&page=${page}`,
      }),
    }
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Algolia fetch failed: ${response.status} ${response.statusText}\n${body}`);
  }

  return response.json() as Promise<AlgoliaSearchResponse>;
}
