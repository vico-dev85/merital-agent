/**
 * Deep audit of merital_products catalog quality for RAG readiness.
 * Run: npx tsx scripts/audit-catalog.ts
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';

async function main() {
  const sb = createServiceClient();

  // ── Counts ──────────────────────────────────────────────────────────────────
  const [
    { count: total },
    { count: active },
    { count: embedded },
    { count: hasOneLine },
    { count: hasDesc },
    { count: hasShortDesc },
    { count: hasProductType },
  ] = await Promise.all([
    sb.from('merital_products').select('*', { count: 'exact', head: true }),
    sb.from('merital_products').select('*', { count: 'exact', head: true }).eq('is_active', true),
    sb.from('merital_product_embeddings').select('*', { count: 'exact', head: true }),
    sb.from('merital_products').select('*', { count: 'exact', head: true }).not('one_line_he', 'is', null),
    sb.from('merital_products').select('*', { count: 'exact', head: true }).not('description_plain', 'is', null).neq('description_plain', ''),
    sb.from('merital_products').select('*', { count: 'exact', head: true }).not('short_description', 'is', null).neq('short_description', ''),
    sb.from('merital_products').select('*', { count: 'exact', head: true }).not('product_type', 'is', null).neq('product_type', 'unknown'),
  ]);

  console.log('\n══════════════════════════════════════════════');
  console.log(' CATALOG OVERVIEW');
  console.log('══════════════════════════════════════════════');
  console.log(` Total products:          ${total}`);
  console.log(` Active products:         ${active}`);
  console.log(` Has embeddings:          ${embedded}  ${embedded === active ? '✅' : '⚠️  not all active products embedded'}`);
  console.log(` Has one_line_he:         ${hasOneLine}  ${(hasOneLine ?? 0) < (active ?? 0) ? '⚠️  missing on ' + ((active ?? 0) - (hasOneLine ?? 0)) + ' active products' : '✅'}`);
  console.log(` Has description_plain:   ${hasDesc}`);
  console.log(` Has short_description:   ${hasShortDesc}`);
  console.log(` Has product_type:        ${hasProductType}`);

  // ── Product type breakdown ───────────────────────────────────────────────────
  const { data: typeRows } = await sb.from('merital_products').select('product_type').eq('is_active', true);
  const typeCounts: Record<string, number> = {};
  for (const r of typeRows ?? []) {
    const k = r.product_type ?? 'null';
    typeCounts[k] = (typeCounts[k] || 0) + 1;
  }
  console.log('\n── Product type breakdown (active) ──');
  for (const [t, c] of Object.entries(typeCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(c).padStart(3)}  ${t}`);
  }

  // ── Category breakdown ───────────────────────────────────────────────────────
  const { data: catRows } = await sb.from('merital_products').select('category').eq('is_active', true);
  const catCounts: Record<string, number> = {};
  for (const r of catRows ?? []) {
    const k = r.category ?? 'null';
    catCounts[k] = (catCounts[k] || 0) + 1;
  }
  const sortedCats = Object.entries(catCounts).sort((a, b) => b[1] - a[1]);
  console.log('\n── Top categories (active) ──');
  for (const [c, n] of sortedCats.slice(0, 20)) {
    console.log(`  ${String(n).padStart(3)}  ${c}`);
  }

  // ── Sample products — check description quality ──────────────────────────────
  const { data: samples } = await sb
    .from('merital_products')
    .select('sku, title, short_description, description_plain, one_line_he, product_type, category, tags, sell_price, retail_price')
    .eq('is_active', true)
    .not('description_plain', 'is', null)
    .limit(8);

  console.log('\n══════════════════════════════════════════════');
  console.log(' SAMPLE PRODUCT DATA QUALITY');
  console.log('══════════════════════════════════════════════');

  for (const p of samples ?? []) {
    const price = p.sell_price || p.retail_price;
    const descLen = (p.description_plain ?? '').length;
    const shortLen = (p.short_description ?? '').length;
    const tags = JSON.stringify(p.tags ?? {}).slice(0, 80);
    console.log(`\n  SKU: ${p.sku}`);
    console.log(`  Title: ${p.title}`);
    console.log(`  Category: ${p.category}  |  Type: ${p.product_type ?? '—'}  |  Price: ${price ? '₪'+price : '—'}`);
    console.log(`  short_description (${shortLen} chars): ${(p.short_description ?? '').slice(0, 120)}`);
    console.log(`  description_plain (${descLen} chars): ${(p.description_plain ?? '').slice(0, 150)}...`);
    console.log(`  one_line_he: ${p.one_line_he ?? '—'}`);
    console.log(`  tags: ${tags}`);
  }

  // ── Products with NO description ─────────────────────────────────────────────
  const { data: noDesc } = await sb
    .from('merital_products')
    .select('sku, title, category, product_type')
    .eq('is_active', true)
    .or('description_plain.is.null,description_plain.eq.')
    .limit(20);

  console.log(`\n══════════════════════════════════════════════`);
  console.log(` ACTIVE PRODUCTS WITH NO description_plain (${noDesc?.length ?? 0} shown, up to 20)`);
  console.log('══════════════════════════════════════════════');
  for (const p of noDesc ?? []) {
    console.log(`  ${p.sku}  |  ${p.title}  |  ${p.category ?? '—'}  |  ${p.product_type ?? '—'}`);
  }

  // ── Description length distribution ─────────────────────────────────────────
  const { data: allDescs } = await sb
    .from('merital_products')
    .select('description_plain')
    .eq('is_active', true)
    .not('description_plain', 'is', null);

  const lengths = (allDescs ?? []).map(r => (r.description_plain ?? '').length);
  const empty = lengths.filter(l => l === 0).length;
  const short = lengths.filter(l => l > 0 && l < 100).length;
  const medium = lengths.filter(l => l >= 100 && l < 500).length;
  const rich = lengths.filter(l => l >= 500).length;
  const avg = lengths.length ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length) : 0;

  console.log('\n── description_plain length distribution ──');
  console.log(`  Empty (0):         ${empty}`);
  console.log(`  Short (<100):      ${short}`);
  console.log(`  Medium (100-500):  ${medium}`);
  console.log(`  Rich (500+):       ${rich}`);
  console.log(`  Average length:    ${avg} chars`);

  // ── Embeddings — what text was embedded ─────────────────────────────────────
  const { data: embSamples } = await sb
    .from('merital_product_embeddings')
    .select('product_sku, embedded_text, model, embedded_at')
    .limit(3);

  console.log('\n── Sample embedded_text (first 3) ──');
  for (const e of embSamples ?? []) {
    console.log(`\n  SKU: ${e.product_sku}  |  model: ${e.model}  |  at: ${e.embedded_at}`);
    console.log(`  text: ${(e.embedded_text ?? '').slice(0, 200)}`);
  }

  console.log('\n══════════════════════════════════════════════\n');
}

main().catch(console.error);
