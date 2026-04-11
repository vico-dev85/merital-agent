// Full site scraper for merital.co.il
// Fetches sitemap, categorizes URLs, extracts structured data per page type.
// Polite rate-limited (2 req/sec, exponential backoff on 429s, retries on failures).
//
// Usage: npx tsx scripts/scrape-full-site.ts [--max=N]
//
// Output:
//   webapp/scraped-site/index.json            — master URL list + metadata
//   webapp/scraped-site/products/<slug>.json  — one per product
//   webapp/scraped-site/categories/<slug>.json — one per category
//   webapp/scraped-site/pages/<slug>.json     — one per info page

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';
import pLimit from 'p-limit';

const SITEMAP_URL = 'https://www.merital.co.il/crowlers/sitemap';
const BASE = 'https://www.merital.co.il';
const USER_AGENT = 'merital-agent-dev (bot knowledge ingestion; contact: vico-dev85)';
const CONCURRENCY = 2;
const DELAY_MS = 500;
const MAX_RETRIES = 3;

const OUT_ROOT = path.join(process.cwd(), 'scraped-site');
const OUT_PRODUCTS = path.join(OUT_ROOT, 'products');
const OUT_CATEGORIES = path.join(OUT_ROOT, 'categories');
const OUT_PAGES = path.join(OUT_ROOT, 'pages');
const OUT_RAW = path.join(OUT_ROOT, 'raw');

type UrlType = 'product' | 'category' | 'page' | 'other';

type ScrapedPage = {
  url: string;
  type: UrlType;
  slug: string;
  scraped_at: string;
  status: number;
  title: string | null;
  data: ProductPageData | CategoryPageData | InfoPageData | null;
  error: string | null;
};

type ProductPageData = {
  sku: string | null;
  price_display: string | null;
  sale_price_display: string | null;
  breadcrumbs: string[];
  description_text: string;
  description_html: string;
  specs: Record<string, string>;
  faq_items: Array<{ question: string; answer: string }>;
  related_products: Array<{ title: string; url: string }>;
  images: string[];
  youtube_embeds: string[];
  raw_body_text_sample: string;
};

type CategoryPageData = {
  name: string;
  description_text: string;
  subcategory_links: Array<{ title: string; url: string }>;
  product_links: Array<{ title: string; url: string }>;
  product_count: number;
};

type InfoPageData = {
  page_title: string;
  headings: string[];
  full_text: string;
  links: Array<{ text: string; href: string }>;
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function slugify(url: string): string {
  const parts = url.replace(BASE, '').replace(/^\/+/, '').split('/');
  const last = parts[parts.length - 1] || 'index';
  return last.replace(/[^\w\u0590-\u05FF\-]/g, '_').slice(0, 120);
}

function classifyUrl(url: string): UrlType {
  const u = url.replace(BASE, '');
  if (u.startsWith('/p/')) return 'product';
  if (u.startsWith('/c/')) return 'category';
  if (u.startsWith('/page/')) return 'page';
  return 'other';
}

async function fetchUrl(url: string, attempt = 0): Promise<{ status: number; html: string } | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'he,en-US;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
    });
    if (res.status === 429) {
      if (attempt < MAX_RETRIES) {
        const backoff = 2000 * (attempt + 1);
        console.warn(`  429 — backing off ${backoff}ms (attempt ${attempt + 1})`);
        await sleep(backoff);
        return fetchUrl(url, attempt + 1);
      }
      return { status: 429, html: '' };
    }
    if (!res.ok) {
      return { status: res.status, html: '' };
    }
    const html = await res.text();
    return { status: res.status, html };
  } catch (err) {
    if (attempt < MAX_RETRIES) {
      await sleep(1000 * (attempt + 1));
      return fetchUrl(url, attempt + 1);
    }
    console.warn(`  fetch error for ${url}: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

async function fetchSitemap(): Promise<string[]> {
  console.log(`→ Fetching sitemap ${SITEMAP_URL}...`);
  const res = await fetchUrl(SITEMAP_URL);
  if (!res || !res.html) {
    throw new Error('Failed to fetch sitemap');
  }
  const $ = cheerio.load(res.html, { xmlMode: true });
  const urls: string[] = [];
  $('url > loc').each((_, el) => {
    const url = $(el).text().trim();
    if (url) urls.push(url);
  });
  if (urls.length === 0) {
    // fallback: raw regex
    const matches = res.html.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    for (const m of matches) {
      const u = m.replace(/<\/?loc>/g, '').trim();
      if (u) urls.push(u);
    }
  }
  console.log(`  got ${urls.length} URLs`);
  return urls;
}

function extractProductPage(html: string, url: string): ProductPageData {
  const $ = cheerio.load(html);
  // Strip JS/CSS blocks before text extraction
  $('script, style, noscript').remove();
  const sku = $('meta[itemprop="sku"]').attr('content')
    ?? $('[itemprop="sku"]').first().text().trim()
    ?? null;

  const priceDisplay = $('[itemprop="price"]').first().attr('content')
    ?? $('.price, .product-price, [class*="price"]').first().text().trim()
    ?? null;

  const breadcrumbs: string[] = [];
  $('.breadcrumb a, nav[aria-label*="readcrumb"] a').each((_, el) => {
    const t = $(el).text().trim();
    if (t) breadcrumbs.push(t);
  });

  const descriptionContainer = $('.product-description, .product-body, [itemprop="description"], #product-description, .long-description').first();
  const descriptionText = descriptionContainer.text().trim().replace(/\s+/g, ' ');
  const descriptionHtml = descriptionContainer.html() ?? '';

  const specs: Record<string, string> = {};
  $('.product-specs tr, .specs tr, table.specs tr').each((_, row) => {
    const cells = $(row).find('td, th');
    if (cells.length === 2) {
      const key = $(cells[0]).text().trim();
      const val = $(cells[1]).text().trim();
      if (key && val) specs[key] = val;
    }
  });

  const faqItems: Array<{ question: string; answer: string }> = [];
  $('.faq, [class*="faq"]').find('details, .faq-item, .accordion-item').each((_, el) => {
    const q = $(el).find('summary, .question, .accordion-header, h3, h4').first().text().trim();
    const a = $(el).find('.answer, .accordion-content, p').first().text().trim();
    if (q) faqItems.push({ question: q, answer: a });
  });

  const relatedProducts: Array<{ title: string; url: string }> = [];
  $('.related-products, [class*="related"], .also-bought, [class*="recommendation"]')
    .find('a[href*="/p/"]').each((_, el) => {
      const href = $(el).attr('href') ?? '';
      const title = $(el).text().trim() || $(el).attr('title') || '';
      if (href && title) {
        const fullUrl = href.startsWith('http') ? href : BASE + (href.startsWith('/') ? href : '/' + href);
        relatedProducts.push({ title, url: fullUrl });
      }
    });

  const images: string[] = [];
  $('img[src]').each((_, el) => {
    const src = $(el).attr('src');
    if (src && !src.startsWith('data:') && (src.includes('/product') || src.includes('/upload'))) {
      const full = src.startsWith('http') ? src : BASE + (src.startsWith('/') ? src : '/' + src);
      if (!images.includes(full)) images.push(full);
    }
  });

  const youtubeEmbeds: string[] = [];
  $('iframe[src*="youtube"], a[href*="youtube"]').each((_, el) => {
    const src = $(el).attr('src') ?? $(el).attr('href') ?? '';
    if (src && !youtubeEmbeds.includes(src)) youtubeEmbeds.push(src);
  });

  return {
    sku,
    price_display: priceDisplay,
    sale_price_display: null,
    breadcrumbs,
    description_text: descriptionText.slice(0, 5000),
    description_html: descriptionHtml.slice(0, 10000),
    specs,
    faq_items: faqItems.slice(0, 20),
    related_products: relatedProducts.slice(0, 30),
    images: images.slice(0, 10),
    youtube_embeds: youtubeEmbeds.slice(0, 5),
    raw_body_text_sample: $('body').text().replace(/\s+/g, ' ').slice(0, 2000),
  };
}

function extractCategoryPage(html: string, url: string): CategoryPageData {
  const $ = cheerio.load(html);

  const name = $('h1').first().text().trim()
    || $('.category-title, .page-title').first().text().trim()
    || '';

  const description = $('.category-description, .category-intro, .page-description')
    .first().text().trim().replace(/\s+/g, ' ');

  const subcategoryLinks: Array<{ title: string; url: string }> = [];
  $('a[href*="/c/"]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    const title = $(el).text().trim();
    if (href && title && href !== url) {
      const fullUrl = href.startsWith('http') ? href : BASE + (href.startsWith('/') ? href : '/' + href);
      if (fullUrl !== url && !subcategoryLinks.some((s) => s.url === fullUrl)) {
        subcategoryLinks.push({ title, url: fullUrl });
      }
    }
  });

  const productLinks: Array<{ title: string; url: string }> = [];
  $('a[href*="/p/"]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    const title = $(el).text().trim() || $(el).attr('title') || '';
    if (href && title) {
      const fullUrl = href.startsWith('http') ? href : BASE + (href.startsWith('/') ? href : '/' + href);
      if (!productLinks.some((p) => p.url === fullUrl)) {
        productLinks.push({ title, url: fullUrl });
      }
    }
  });

  return {
    name,
    description_text: description.slice(0, 3000),
    subcategory_links: subcategoryLinks.slice(0, 30),
    product_links: productLinks.slice(0, 200),
    product_count: productLinks.length,
  };
}

function extractInfoPage(html: string, url: string): InfoPageData {
  const $ = cheerio.load(html);
  // CRITICAL: strip script/style/noscript BEFORE text extraction — CashCow embeds
  // huge JS blocks in every page body that eat the character cap.
  $('script, style, noscript, iframe').remove();

  const pageTitle = $('h1').first().text().trim()
    || $('title').text().trim()
    || '';

  const headings: string[] = [];
  $('h1, h2, h3, h4').each((_, el) => {
    const t = $(el).text().trim();
    if (t) headings.push(t);
  });

  // Prefer the main content region. Fall back to body if none found.
  const mainCandidates = [
    'main', 'article', '.page-content', '#content', '.content',
    '.page-body', '.main-content', '#main', '.container main',
  ];
  let main: cheerio.Cheerio<never> | null = null;
  for (const sel of mainCandidates) {
    const c = $(sel).first();
    if (c.length > 0 && c.text().trim().length > 200) {
      main = c as unknown as cheerio.Cheerio<never>;
      break;
    }
  }
  const container = main ?? ($('body') as unknown as cheerio.Cheerio<never>);
  const fullText = container.text().replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

  const links: Array<{ text: string; href: string }> = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    const text = $(el).text().trim();
    if (href && text && !href.startsWith('#') && !href.startsWith('javascript:')) {
      links.push({ text: text.slice(0, 100), href });
    }
  });

  return {
    page_title: pageTitle,
    headings: headings.slice(0, 60),
    full_text: fullText.slice(0, 60000),  // raised from 20000 — info pages are long
    links: links.slice(0, 80),
  };
}

async function scrapeOne(url: string): Promise<ScrapedPage> {
  const type = classifyUrl(url);
  const slug = slugify(url);
  const result: ScrapedPage = {
    url,
    type,
    slug,
    scraped_at: new Date().toISOString(),
    status: 0,
    title: null,
    data: null,
    error: null,
  };

  await sleep(DELAY_MS);
  const res = await fetchUrl(url);
  if (!res) {
    result.error = 'network_error';
    return result;
  }
  result.status = res.status;

  if (!res.html) {
    result.error = `http_${res.status}`;
    return result;
  }

  try {
    const $ = cheerio.load(res.html);
    result.title = ($('meta[property="og:title"]').attr('content') ?? $('title').text()).trim().slice(0, 200);

    if (type === 'product') {
      result.data = extractProductPage(res.html, url);
    } else if (type === 'category') {
      result.data = extractCategoryPage(res.html, url);
    } else if (type === 'page') {
      result.data = extractInfoPage(res.html, url);
    }
  } catch (err) {
    result.error = `parse_error: ${err instanceof Error ? err.message : err}`;
  }

  return result;
}

function ensureDir(p: string): void {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function writePage(page: ScrapedPage): void {
  const dir =
    page.type === 'product' ? OUT_PRODUCTS :
    page.type === 'category' ? OUT_CATEGORIES :
    page.type === 'page' ? OUT_PAGES : OUT_ROOT;
  ensureDir(dir);
  const file = path.join(dir, `${page.slug}.json`);
  fs.writeFileSync(file, JSON.stringify(page, null, 2));
}

(async () => {
  const maxArg = process.argv.find((a) => a.startsWith('--max='));
  const max = maxArg ? parseInt(maxArg.split('=')[1], 10) : Infinity;
  const onlyPages = process.argv.includes('--only-pages');
  const onlyProducts = process.argv.includes('--only-products');
  const onlyCategories = process.argv.includes('--only-categories');

  ensureDir(OUT_ROOT);
  ensureDir(OUT_PRODUCTS);
  ensureDir(OUT_CATEGORIES);
  ensureDir(OUT_PAGES);

  console.log('=== Merital full site scrape ===\n');
  const allUrls = await fetchSitemap();

  const byType: Record<UrlType, string[]> = { product: [], category: [], page: [], other: [] };
  for (const url of allUrls) {
    byType[classifyUrl(url)].push(url);
  }

  console.log(`\n→ URL breakdown:`);
  console.log(`  products: ${byType.product.length}`);
  console.log(`  categories: ${byType.category.length}`);
  console.log(`  info pages: ${byType.page.length}`);
  console.log(`  other: ${byType.other.length}`);

  let toScrape: string[];
  if (onlyPages) toScrape = byType.page;
  else if (onlyProducts) toScrape = byType.product;
  else if (onlyCategories) toScrape = byType.category;
  else toScrape = [...byType.product, ...byType.category, ...byType.page];
  const limited = toScrape.slice(0, max);
  console.log(`\n→ Scraping ${limited.length} URLs (max=${max === Infinity ? 'all' : max}) at ${CONCURRENCY} concurrent, ${DELAY_MS}ms delay...`);

  const limit = pLimit(CONCURRENCY);
  const index: Array<{ url: string; type: UrlType; slug: string; status: number; title: string | null; error: string | null }> = [];
  let done = 0;
  const started = Date.now();

  await Promise.all(
    limited.map((url) =>
      limit(async () => {
        const page = await scrapeOne(url);
        writePage(page);
        index.push({
          url: page.url,
          type: page.type,
          slug: page.slug,
          status: page.status,
          title: page.title,
          error: page.error,
        });
        done++;
        if (done % 25 === 0 || done === limited.length) {
          const elapsed = ((Date.now() - started) / 1000).toFixed(1);
          console.log(`  ${done}/${limited.length} scraped (${elapsed}s elapsed)`);
        }
      })
    )
  );

  fs.writeFileSync(
    path.join(OUT_ROOT, 'index.json'),
    JSON.stringify(
      {
        scraped_at: new Date().toISOString(),
        total_urls: limited.length,
        by_type: {
          product: byType.product.length,
          category: byType.category.length,
          page: byType.page.length,
          other: byType.other.length,
        },
        errors: index.filter((e) => e.error).length,
        entries: index,
      },
      null,
      2
    )
  );

  const totalS = ((Date.now() - started) / 1000).toFixed(1);
  const errCount = index.filter((e) => e.error).length;
  console.log(`\n=== Done in ${totalS}s ===`);
  console.log(`  success: ${limited.length - errCount}`);
  console.log(`  errors: ${errCount}`);
  console.log(`  output: ${OUT_ROOT}`);

  process.exit(0);
})();
