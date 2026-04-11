// Scrape products that exist on merital.co.il but are missing from our Algolia
// dump. Reads the gap from test-reports/sitemap-diff.json, fetches each product
// page via plain HTTP, parses via regex (CashCow has clean OG meta tags), and
// upserts to merital_products + merital_product_embeddings.
//
// Usage: npx tsx scripts/scrape-missing-products.ts [--dry-run]
//
// Marked as `raw_data.source = 'sitemap_scrape'` so future Algolia re-syncs
// don't blindly overwrite the scraped entries with empty data.

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import { embedMany, EMBEDDING_MODEL } from '../lib/ingest/embed';
import { buildEmbeddableText, type MeritalProductRow } from '../lib/ingest/transform';

const DIFF_PATH = 'test-reports/sitemap-diff.json';
const BASE_URL = 'https://www.merital.co.il/p/';
const CONCURRENCY = 5;
const DELAY_MS = 200; // courteous gap between fetches in a batch

const dryRun = process.argv.includes('--dry-run');

interface ParsedProduct {
  slug: string;
  url: string;
  title: string | null;
  short_description: string | null;
  image_urls: string[];
  sku: string | null;
  price: number | null;
  category: string | null;
  fetch_status: number;
  parse_warnings: string[];
}

// Decode HTML entities the OG tags use
function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/&times;/g, '×')
    .trim();
}

// Clean SEO-pollution suffixes from CashCow og:title values.
// CashCow returns titles like: "Product Name - Category | מריטל טיהור מים"
// We want just "Product Name".
function cleanTitle(raw: string): string {
  let t = raw.trim();
  // Strip everything after a pipe (always site branding)
  const pipeIdx = t.indexOf('|');
  if (pipeIdx > 0) t = t.slice(0, pipeIdx).trim();
  // Strip trailing " - SomeCategory" if it looks like a category breadcrumb
  // Heuristic: if the part after " - " is short (< 35 chars) and contains
  // category-like words, drop it.
  const dashIdx = t.lastIndexOf(' - ');
  if (dashIdx > 0) {
    const tail = t.slice(dashIdx + 3).trim();
    const head = t.slice(0, dashIdx).trim();
    const looksLikeCategory =
      tail.length < 35 &&
      /^(אוסמוזה|פילטר|מסנן|אביזר|חלק|התקנ|מערכת|טיהור|מניעת|בר|מיני|KalyxX|Aquaphor)/.test(tail);
    // Don't strip if the head is too short (probably a real "X - Y" product name)
    if (looksLikeCategory && head.length > 8) t = head;
  }
  return t;
}

function extractMeta(html: string, property: string, attrName: 'property' | 'name' | 'itemprop' = 'property'): string | null {
  // Match either <meta property="..." content="..."> or content first then property
  const re = new RegExp(`<meta\\s+${attrName}=["']${property}["']\\s+content=["']([^"']+)["']|<meta\\s+content=["']([^"']+)["']\\s+${attrName}=["']${property}["']`, 'i');
  const m = html.match(re);
  if (!m) return null;
  return decodeHtmlEntities(m[1] || m[2] || '');
}

function extractDataLayerPrice(html: string): number | null {
  // CashCow embeds a Google Tag Manager dataLayer block with the canonical
  // product info: 'id': '...', 'price': '...', 'category': '...'.
  // This is the SAME price the store's analytics tracks — it's the canonical
  // value, immune to recommendation widgets and visible-price variations.
  const m = html.match(/'price'\s*:\s*'([0-9]+(?:\.[0-9]+)?)'/);
  if (m) return Number(m[1]);
  return null;
}

function extractDataLayerCategory(html: string): string | null {
  const m = html.match(/'category'\s*:\s*'([^']+)'/);
  if (!m) return null;
  return decodeHtmlEntities(m[1]);
}

async function scrapeOne(slug: string): Promise<ParsedProduct> {
  const url = BASE_URL + encodeURI(slug);
  const result: ParsedProduct = {
    slug,
    url,
    title: null,
    short_description: null,
    image_urls: [],
    sku: null,
    price: null,
    category: null,
    fetch_status: 0,
    parse_warnings: [],
  };

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MeritalBot/1.0; +https://merital.co.il)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8',
      },
    });
    result.fetch_status = res.status;

    if (!res.ok) {
      result.parse_warnings.push(`HTTP ${res.status}`);
      return result;
    }

    const html = await res.text();

    const rawTitle = extractMeta(html, 'og:title');
    result.title = rawTitle ? cleanTitle(rawTitle) : null;
    result.short_description = extractMeta(html, 'og:description');
    result.sku = extractMeta(html, 'sku', 'itemprop');
    result.price = extractDataLayerPrice(html);
    result.category = extractDataLayerCategory(html);

    const ogImage = extractMeta(html, 'og:image');
    if (ogImage) result.image_urls.push(ogImage);

    if (!result.title) result.parse_warnings.push('no title');
    if (!result.sku) result.parse_warnings.push('no sku');
    if (result.price === null) result.parse_warnings.push('no price');
  } catch (err) {
    result.parse_warnings.push(`fetch error: ${err instanceof Error ? err.message : String(err)}`);
  }

  return result;
}

function toMeritalRow(parsed: ParsedProduct): MeritalProductRow | null {
  if (!parsed.title || !parsed.sku) return null;

  const contentHashInput = {
    sku: parsed.sku,
    title: parsed.title,
    shortDesc: parsed.short_description,
    plainDesc: null,
    tags: {},
    moreCats: [],
    retail: parsed.price,
    sell: null,
    stock: null,
    images: parsed.image_urls,
    permalink: parsed.slug,
    isActive: true,
  };
  const content_hash = createHash('sha256').update(JSON.stringify(contentHashInput)).digest('hex');

  return {
    sku: parsed.sku,
    title: parsed.title,
    short_description: parsed.short_description,
    description_plain: null,
    description_html: null,
    category: parsed.category,
    more_categories: [],
    tags: {},
    retail_price: parsed.price,
    sell_price: null,
    stock: null,
    weight: null,
    permalink_url: parsed.slug,
    image_urls: parsed.image_urls,
    youtube_url: null,
    is_active: true,
    language: 'hebrew',
    raw_data: {
      source: 'sitemap_scrape',
      scraped_at: new Date().toISOString(),
      fetch_url: parsed.url,
      original_warnings: parsed.parse_warnings,
    },
    content_hash,
  };
}

async function scrapeBatch(slugs: string[]): Promise<ParsedProduct[]> {
  const results: ParsedProduct[] = [];
  for (let i = 0; i < slugs.length; i += CONCURRENCY) {
    const batch = slugs.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(batch.map(scrapeOne));
    results.push(...batchResults);
    console.log(`  scraped ${Math.min(i + CONCURRENCY, slugs.length)}/${slugs.length}`);
    if (i + CONCURRENCY < slugs.length) {
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
  }
  return results;
}

(async () => {
  const diffJson = JSON.parse(fs.readFileSync(DIFF_PATH, 'utf-8'));
  const slugs: string[] = diffJson.sitemap_only_slugs;
  console.log(`=== Scrape ingest of ${slugs.length} missing products${dryRun ? ' (DRY RUN)' : ''} ===\n`);

  console.log('→ Fetching product pages...');
  const parsed = await scrapeBatch(slugs);

  const ok = parsed.filter((p) => p.title && p.sku);
  const failed = parsed.filter((p) => !p.title || !p.sku);
  console.log(`\n  successful parses: ${ok.length}`);
  console.log(`  failed parses:     ${failed.length}`);

  if (failed.length > 0) {
    console.log('\n  Failed slugs:');
    for (const f of failed) {
      console.log(`    ${f.slug}  status=${f.fetch_status}  warnings=[${f.parse_warnings.join(', ')}]`);
    }
  }

  console.log('\n  Sample successful:');
  for (const p of ok.slice(0, 5)) {
    console.log(`    [${p.sku}] ${p.title}  ₪${p.price ?? '?'}`);
  }

  if (dryRun) {
    console.log('\n(dry run — stopping before DB writes)');
    fs.writeFileSync('test-reports/scrape-result.json', JSON.stringify(parsed, null, 2));
    console.log('Saved parse output to test-reports/scrape-result.json');
    process.exit(0);
  }

  // Build rows + check for SKU collisions with existing DB rows
  const rows = ok.map(toMeritalRow).filter((r): r is MeritalProductRow => r !== null);
  console.log(`\n→ Built ${rows.length} merital_products rows`);

  const supabase = createServiceClient();

  // Check which SKUs already exist
  const skus = rows.map((r) => r.sku);
  const { data: existing } = await supabase
    .from(TABLES.products)
    .select('sku')
    .in('sku', skus);
  const existingSkus = new Set((existing || []).map((r) => r.sku));
  const newRows = rows.filter((r) => !existingSkus.has(r.sku));
  const duplicateSkus = rows.filter((r) => existingSkus.has(r.sku));

  console.log(`  ${newRows.length} new SKUs to insert`);
  console.log(`  ${duplicateSkus.length} SKUs already exist (would update)`);

  if (newRows.length > 0) {
    console.log('\n→ Upserting products...');
    const { error: upsertErr } = await supabase
      .from(TABLES.products)
      .upsert(newRows, { onConflict: 'sku' });
    if (upsertErr) {
      console.error(`Upsert failed: ${upsertErr.message}`);
      process.exit(1);
    }
    console.log(`  upserted ${newRows.length} products`);

    console.log('\n→ Computing embeddings...');
    const embedInputs = newRows.map((r) => ({ sku: r.sku, text: buildEmbeddableText(r) }));
    const embeddings = await embedMany(embedInputs);
    console.log(`  computed ${embeddings.length} embeddings`);

    console.log('\n→ Upserting embeddings...');
    const embedRows = embeddings.map((e) => ({
      product_sku: e.sku,
      embedding: e.embedding,
      embedded_text: e.embeddedText,
      model: EMBEDDING_MODEL,
    }));
    const { error: embedErr } = await supabase
      .from(TABLES.productEmbeddings)
      .upsert(embedRows, { onConflict: 'product_sku' });
    if (embedErr) {
      console.error(`Embedding upsert failed: ${embedErr.message}`);
      process.exit(1);
    }
    console.log(`  upserted ${embedRows.length} embeddings`);
  }

  console.log('\n=== Done ===');
  console.log(`Scraped: ${parsed.length}`);
  console.log(`Parsed:  ${ok.length}`);
  console.log(`Inserted: ${newRows.length}`);
  console.log(`Skipped (already in DB): ${duplicateSkus.length}`);
  console.log(`Failed: ${failed.length}`);

  process.exit(0);
})();
