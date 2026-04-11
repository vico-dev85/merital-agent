// TypeScript shape of a product document in merital.co.il's Algolia index.
// Fields observed in the live index on 2026-04-10.
//
// IMPORTANT: CostPrice is INCLUDED in the upstream data but must NEVER be
// persisted or exposed. The transform layer drops it explicitly.

export interface AlgoliaProduct {
  SKU: string;
  Title: string;
  PermalinkUrl: string;
  CategoryName: string;
  MoreCategories: string; // comma-separated list
  RetailPrice: number;
  SellPrice: number;
  ShortDescription: string;
  ProductShortDescription: string;
  LongDescription: string; // HTML
  Stock: number | string;
  Weight: number | string;
  FileName: string;
  FileName_1: string;
  FileName_2: string;
  FileName_3: string;
  YouTubeUrl: string;
  Tags: string; // "key1:val1,key2:val2,..."
  IsActive: string; // "True" | "False"
  Language: string;
  CostPrice: number | string; // LEAK FIELD — drop at transform time
  IsSupportShipping: string;
  QtyType: number;
  objectID: string;
  _highlightResult?: unknown;
  [key: string]: unknown;
}

export interface AlgoliaSearchResponse {
  hits: AlgoliaProduct[];
  nbHits: number;
  page: number;
  nbPages: number;
  hitsPerPage: number;
  processingTimeMS: number;
}
