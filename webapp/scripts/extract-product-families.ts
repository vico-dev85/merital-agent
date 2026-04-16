// Extract all active products from Supabase and group them into logical product families.
// Outputs a markdown report to test-reports/product-families.md
//
// Usage:
//   npx tsx scripts/extract-product-families.ts

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

// ---------------------------------------------------------------------------
// Family definitions — each family has a key, display name, and matching logic
// ---------------------------------------------------------------------------

interface FamilyDef {
  key: string;
  name: string;
  nameHe: string;
  match: (p: Product) => boolean;
}

interface Product {
  sku: string;
  title: string;
  product_type: string | null;
  category: string | null;
  sell_price: number | null;
  retail_price: number | null;
  one_line_he: string | null;
  stock: number | null;
  permalink_url: string | null;
}

// Order matters — first match wins
const FAMILIES: FamilyDef[] = [
  {
    key: 'ro_systems',
    name: 'RO Systems (Reverse Osmosis)',
    nameHe: 'אוסמוזה הפוכה',
    match: (p) => {
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return (
        t.includes('אוסמוזה') ||
        t.includes('osmoz') ||
        t.includes('reverse osmosis') ||
        t.includes('ro ') ||
        t.includes('rop ') ||
        t.includes('r.o.')
      );
    },
  },
  {
    key: 'mini_bars',
    name: 'Mini Bars / Water Bars',
    nameHe: 'מיני בר / בר מים',
    match: (p) => {
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return (
        t.includes('מיני בר') ||
        t.includes('בר מים') ||
        t.includes('mini bar') ||
        t.includes('minibar') ||
        t.includes('בר-מים') ||
        t.includes('water bar') ||
        t.includes('קולר')
      );
    },
  },
  {
    key: 'scale_prevention',
    name: 'Scale Prevention / Water Softening',
    nameHe: 'אבנית / ריכוך מים',
    match: (p) => {
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return (
        t.includes('אבנית') ||
        t.includes('ריכוך') ||
        t.includes('מרכך') ||
        t.includes('scale') ||
        t.includes('softener') ||
        t.includes('siliphos') ||
        t.includes('סיליפוס') ||
        t.includes('סיליגארד')
      );
    },
  },
  {
    key: 'under_sink',
    name: 'Under-Sink Filtration Systems',
    nameHe: 'מערכות סינון / טיהור תת-כיוריות',
    match: (p) => {
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return (
        (t.includes('מערכת סינון') || t.includes('מערכת טיהור') || t.includes('מטהר מים') || t.includes('תת כיור') || t.includes('תת-כיור')) &&
        !t.includes('אוסמוזה') &&
        !t.includes('מיני בר') &&
        !t.includes('בר מים')
      );
    },
  },
  {
    key: 'pitchers',
    name: 'Pitcher / Portable Filters',
    nameHe: 'קנקן סינון / מסנן נייד',
    match: (p) => {
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return t.includes('קנקן') || t.includes('pitcher') || t.includes('נייד');
    },
  },
  {
    key: 'tami4',
    name: 'Tami4 Replacement Parts',
    nameHe: 'חלפים לתמי4',
    match: (p) => {
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return t.includes('תמי4') || t.includes('תמי 4') || t.includes('tami4') || t.includes('tami 4');
    },
  },
  {
    key: 'installation_service',
    name: 'Installation / Service',
    nameHe: 'התקנה / שירות',
    match: (p) => {
      if (p.product_type === 'service') return true;
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return t.includes('התקנה') || t.includes('שירות') || t.includes('טכנאי') || t.includes('installation');
    },
  },
  {
    key: 'accessories',
    name: 'Accessories',
    nameHe: 'אביזרים',
    match: (p) => {
      if (p.product_type === 'accessory') return true;
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return (
        t.includes('אביזר') ||
        t.includes('מתאם') ||
        t.includes('מחבר') ||
        t.includes('צינור') ||
        t.includes('ברז') ||
        t.includes('משאבה')
      );
    },
  },
  {
    key: 'replacement_filters',
    name: 'General Replacement Filters / Parts',
    nameHe: 'פילטרים וחלפים להחלפה',
    match: (p) => {
      if (p.product_type === 'replacement_part') return true;
      const t = (p.title + ' ' + (p.category || '')).toLowerCase();
      return (
        t.includes('פילטר') ||
        t.includes('מסנן') ||
        t.includes('סט החלפה') ||
        t.includes('ערכת החלפה') ||
        t.includes('ממברנה') ||
        t.includes('מנורת') ||
        t.includes('filter') ||
        t.includes('cartridge')
      );
    },
  },
];

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

(async () => {
  const supabase = createServiceClient();

  console.log('Fetching all active products from Supabase...');

  // Supabase returns max 1000 rows per request — paginate to be safe
  const allProducts: Product[] = [];
  let offset = 0;
  const PAGE_SIZE = 1000;

  while (true) {
    const { data, error } = await supabase
      .from(TABLES.products)
      .select('sku, title, product_type, category, sell_price, retail_price, one_line_he, stock, permalink_url')
      .eq('is_active', true)
      .range(offset, offset + PAGE_SIZE - 1)
      .order('category', { ascending: true })
      .order('sell_price', { ascending: false, nullsFirst: false });

    if (error) {
      console.error(`Failed to fetch products: ${error.message}`);
      process.exit(1);
    }

    if (!data || data.length === 0) break;
    allProducts.push(...(data as Product[]));
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  console.log(`Fetched ${allProducts.length} active products.\n`);

  if (allProducts.length === 0) {
    console.log('No active products found.');
    process.exit(0);
  }

  // ---------------------------------------------------------------------------
  // Group into families
  // ---------------------------------------------------------------------------

  const familyGroups: Map<string, { def: FamilyDef; products: Product[] }> = new Map();
  for (const f of FAMILIES) {
    familyGroups.set(f.key, { def: f, products: [] });
  }
  // Catch-all for unmatched
  const uncategorized: Product[] = [];

  for (const p of allProducts) {
    let matched = false;
    for (const f of FAMILIES) {
      if (f.match(p)) {
        familyGroups.get(f.key)!.products.push(p);
        matched = true;
        break; // first match wins
      }
    }
    if (!matched) {
      uncategorized.push(p);
    }
  }

  // ---------------------------------------------------------------------------
  // Build markdown report
  // ---------------------------------------------------------------------------

  const getPrice = (p: Product): number | null => p.sell_price ?? p.retail_price ?? null;
  const fmtPrice = (n: number | null) => (n != null ? `₪${n.toLocaleString()}` : '—');
  const stockLabel = (s: number | null) => {
    if (s == null) return 'unknown';
    if (s <= 0) return 'OUT OF STOCK';
    return `${s} in stock`;
  };
  const productUrl = (p: Product) =>
    p.permalink_url ? `https://www.merital.co.il/p/${p.permalink_url}` : '—';

  const lines: string[] = [];

  lines.push('# Merital Product Family Report');
  lines.push('');
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push(`Total active products: **${allProducts.length}**`);
  lines.push('');

  // Summary table
  lines.push('## Summary');
  lines.push('');
  lines.push('| Family | Count | Main Units (in stock) | Price Range |');
  lines.push('|--------|------:|----------------------:|-------------|');

  for (const [, group] of familyGroups) {
    const { def, products } = group;
    if (products.length === 0) continue;
    const mainUnits = products.filter((p) => p.product_type === 'main_unit' && (p.stock ?? 0) > 0);
    const prices = products.map(getPrice).filter((p): p is number => p != null);
    const minPrice = prices.length > 0 ? Math.min(...prices) : null;
    const maxPrice = prices.length > 0 ? Math.max(...prices) : null;
    const priceRange =
      minPrice != null && maxPrice != null
        ? minPrice === maxPrice
          ? fmtPrice(minPrice)
          : `${fmtPrice(minPrice)} — ${fmtPrice(maxPrice)}`
        : '—';
    lines.push(
      `| ${def.name} (${def.nameHe}) | ${products.length} | ${mainUnits.length} | ${priceRange} |`
    );
  }

  if (uncategorized.length > 0) {
    const prices = uncategorized.map(getPrice).filter((p): p is number => p != null);
    const minPrice = prices.length > 0 ? Math.min(...prices) : null;
    const maxPrice = prices.length > 0 ? Math.max(...prices) : null;
    const priceRange =
      minPrice != null && maxPrice != null
        ? `${fmtPrice(minPrice)} — ${fmtPrice(maxPrice)}`
        : '—';
    lines.push(`| **Uncategorized** | ${uncategorized.length} | — | ${priceRange} |`);
  }

  lines.push('');

  // ---------------------------------------------------------------------------
  // Detailed sections per family
  // ---------------------------------------------------------------------------

  for (const [, group] of familyGroups) {
    const { def, products } = group;
    if (products.length === 0) continue;

    lines.push(`---`);
    lines.push('');
    lines.push(`## ${def.name} (${def.nameHe})`);
    lines.push('');
    lines.push(`**Total products:** ${products.length}`);

    // Category breakdown
    const catCounts: Record<string, number> = {};
    for (const p of products) {
      const cat = p.category || '(no category)';
      catCounts[cat] = (catCounts[cat] || 0) + 1;
    }
    lines.push('');
    lines.push('**Categories:**');
    for (const [cat, count] of Object.entries(catCounts).sort((a, b) => b[1] - a[1])) {
      lines.push(`- ${cat}: ${count}`);
    }

    // Hero products — main_units in stock, sorted by price desc
    const heroes = products
      .filter((p) => p.product_type === 'main_unit' && (p.stock ?? 0) > 0)
      .sort((a, b) => (getPrice(b) ?? 0) - (getPrice(a) ?? 0));

    if (heroes.length > 0) {
      lines.push('');
      lines.push(`### Hero Products (main_unit, in stock) — ${heroes.length} total`);
      lines.push('');
      lines.push('| # | SKU | Title | Price | Stock | URL |');
      lines.push('|---|-----|-------|------:|------:|-----|');
      for (let i = 0; i < heroes.length; i++) {
        const h = heroes[i];
        lines.push(
          `| ${i + 1} | ${h.sku} | ${h.title} | ${fmtPrice(getPrice(h))} | ${h.stock} | [link](${productUrl(h)}) |`
        );
      }
    }

    // Top 5 products overall (by price, in-stock first)
    const top5 = [...products]
      .sort((a, b) => {
        // in-stock first
        const aStock = (a.stock ?? 0) > 0 ? 1 : 0;
        const bStock = (b.stock ?? 0) > 0 ? 1 : 0;
        if (aStock !== bStock) return bStock - aStock;
        return (getPrice(b) ?? 0) - (getPrice(a) ?? 0);
      })
      .slice(0, 5);

    lines.push('');
    lines.push(`### Top 5 Products (all types)`);
    lines.push('');
    lines.push('| SKU | Title | Type | Price | Stock | one_line_he |');
    lines.push('|-----|-------|------|------:|------:|-------------|');
    for (const p of top5) {
      lines.push(
        `| ${p.sku} | ${p.title} | ${p.product_type || '—'} | ${fmtPrice(getPrice(p))} | ${stockLabel(p.stock)} | ${(p.one_line_he || '—').slice(0, 80)} |`
      );
    }

    // Price range
    const prices = products.map(getPrice).filter((p): p is number => p != null);
    if (prices.length > 0) {
      lines.push('');
      lines.push(
        `**Price range:** ${fmtPrice(Math.min(...prices))} — ${fmtPrice(Math.max(...prices))} (${prices.length} products with prices)`
      );
    }

    lines.push('');
  }

  // ---------------------------------------------------------------------------
  // Uncategorized section
  // ---------------------------------------------------------------------------

  if (uncategorized.length > 0) {
    lines.push('---');
    lines.push('');
    lines.push('## Uncategorized Products');
    lines.push('');
    lines.push(`**Total:** ${uncategorized.length}`);
    lines.push('');
    lines.push('| SKU | Title | Type | Category | Price | Stock |');
    lines.push('|-----|-------|------|----------|------:|------:|');
    for (const p of uncategorized) {
      lines.push(
        `| ${p.sku} | ${p.title} | ${p.product_type || '—'} | ${p.category || '—'} | ${fmtPrice(getPrice(p))} | ${stockLabel(p.stock)} |`
      );
    }
    lines.push('');
  }

  // ---------------------------------------------------------------------------
  // product_type distribution (global)
  // ---------------------------------------------------------------------------

  lines.push('---');
  lines.push('');
  lines.push('## Product Type Distribution (global)');
  lines.push('');
  const typeDist: Record<string, number> = {};
  for (const p of allProducts) {
    const t = p.product_type || '(null)';
    typeDist[t] = (typeDist[t] || 0) + 1;
  }
  lines.push('| product_type | Count |');
  lines.push('|-------------|------:|');
  for (const [type, count] of Object.entries(typeDist).sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${type} | ${count} |`);
  }
  lines.push('');

  // ---------------------------------------------------------------------------
  // Category distribution (global)
  // ---------------------------------------------------------------------------

  lines.push('## Category Distribution (global)');
  lines.push('');
  const globalCatCounts: Record<string, number> = {};
  for (const p of allProducts) {
    const cat = p.category || '(null)';
    globalCatCounts[cat] = (globalCatCounts[cat] || 0) + 1;
  }
  lines.push('| Category | Count |');
  lines.push('|----------|------:|');
  for (const [cat, count] of Object.entries(globalCatCounts).sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${cat} | ${count} |`);
  }
  lines.push('');

  // ---------------------------------------------------------------------------
  // Write report
  // ---------------------------------------------------------------------------

  const report = lines.join('\n');
  const outDir = join(process.cwd(), 'test-reports');
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, 'product-families.md');
  writeFileSync(outPath, report, 'utf-8');

  console.log(report);
  console.log(`\n\nReport written to: ${outPath}`);
  process.exit(0);
})();
