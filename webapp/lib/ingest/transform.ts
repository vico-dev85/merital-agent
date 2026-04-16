import { createHash } from 'node:crypto';
import type { AlgoliaProduct } from '../algolia/types';

export interface MeritalProductRow {
  sku: string;
  title: string;
  short_description: string | null;
  description_plain: string | null;
  description_html: string | null;
  category: string | null;
  more_categories: string[];
  tags: Record<string, string[]>;
  retail_price: number | null;
  sell_price: number | null;
  stock: number | null;
  weight: number | null;
  permalink_url: string | null;
  image_urls: string[];
  youtube_url: string | null;
  is_active: boolean;
  language: string;
  raw_data: Record<string, unknown>;
  content_hash: string;
  one_line_he?: string | null;
}

export function stripHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&times;/g, '×')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// Parses Algolia's Tags field (comma-separated "key:value" pairs) into grouped structure.
// Example: "תואם:עמיעד,מותג:עמיעד,מותג:עמיעד קומפקט"
// Returns: { "תואם": ["עמיעד"], "מותג": ["עמיעד", "עמיעד קומפקט"] }
export function parseTags(tagsField: string): Record<string, string[]> {
  if (!tagsField) return {};
  const result: Record<string, string[]> = {};
  for (const pair of tagsField.split(',')) {
    const trimmed = pair.trim();
    if (!trimmed) continue;
    const colonIndex = trimmed.indexOf(':');
    if (colonIndex === -1) continue;
    const key = trimmed.slice(0, colonIndex).trim();
    const value = trimmed.slice(colonIndex + 1).trim();
    if (!key || !value) continue;
    if (!result[key]) result[key] = [];
    if (!result[key].includes(value)) result[key].push(value);
  }
  return result;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number' && isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (!isNaN(parsed) && isFinite(parsed)) return parsed;
  }
  return null;
}

function computeHash(obj: unknown): string {
  return createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

// Transform a raw Algolia product document into a merital_products row.
// CRITICAL: drops CostPrice (cousin's internal cost-of-goods data) and _highlightResult.
export function transformProduct(doc: AlgoliaProduct): MeritalProductRow {
  const {
    SKU,
    Title,
    ShortDescription,
    ProductShortDescription,
    LongDescription,
    CategoryName,
    MoreCategories,
    RetailPrice,
    SellPrice,
    Stock,
    Weight,
    PermalinkUrl,
    FileName,
    FileName_1,
    FileName_2,
    FileName_3,
    YouTubeUrl,
    Tags,
    IsActive,
    Language,
  } = doc;

  // Build raw_data minus the fields we explicitly drop (CostPrice, _highlightResult).
  const rawClean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc)) {
    if (key === 'CostPrice' || key === '_highlightResult') continue;
    rawClean[key] = value;
  }

  const shortDesc = ShortDescription?.trim() || ProductShortDescription?.trim() || null;
  const plainDesc = LongDescription ? stripHtml(LongDescription) || null : null;
  const moreCats = MoreCategories
    ? MoreCategories.split(',').map((c) => c.trim()).filter(Boolean)
    : [];
  const images = [FileName, FileName_1, FileName_2, FileName_3].filter(
    (url): url is string => typeof url === 'string' && url.length > 0
  );
  const tags = parseTags(Tags);

  const contentHashInput = {
    sku: SKU,
    title: Title,
    shortDesc,
    plainDesc,
    tags,
    moreCats,
    retail: parseNumber(RetailPrice),
    sell: parseNumber(SellPrice),
    stock: parseNumber(Stock),
    images,
    permalink: PermalinkUrl || null,
    isActive: IsActive === 'True',
  };

  return {
    sku: SKU,
    title: Title,
    short_description: shortDesc,
    description_plain: plainDesc,
    description_html: LongDescription || null,
    category: CategoryName || null,
    more_categories: moreCats,
    tags,
    retail_price: parseNumber(RetailPrice),
    sell_price: parseNumber(SellPrice),
    stock: parseNumber(Stock),
    weight: parseNumber(Weight),
    permalink_url: PermalinkUrl || null,
    image_urls: images,
    youtube_url: YouTubeUrl || null,
    is_active: IsActive === 'True',
    language: Language || 'hebrew',
    raw_data: rawClean,
    content_hash: computeHash(contentHashInput),
  };
}

// Build the text that gets embedded for semantic search.
// Optimized for retrieval: title first (most weight), then one-line summary, desc, category, tags.
export function buildEmbeddableText(row: MeritalProductRow): string {
  const parts: string[] = [row.title];

  // one_line_he is a GPT-4o-mini generated Hebrew summary — include it first for high weight
  if (row.one_line_he) parts.push(row.one_line_he);

  if (row.short_description) parts.push(stripHtml(row.short_description));
  if (row.description_plain) parts.push(row.description_plain);
  if (row.category) parts.push(`קטגוריה: ${row.category}`);
  if (row.more_categories.length > 0) {
    parts.push(`קטגוריות נוספות: ${row.more_categories.join(', ')}`);
  }

  // Flatten structured tags into readable key-value lines
  const tagLines: string[] = [];
  for (const [key, values] of Object.entries(row.tags)) {
    tagLines.push(`${key}: ${values.join(', ')}`);
  }
  if (tagLines.length > 0) parts.push(tagLines.join(' | '));

  // Cap at ~8000 chars (~2000 tokens safe) to stay well under embedding model limits
  return parts.join('\n').slice(0, 8000);
}
