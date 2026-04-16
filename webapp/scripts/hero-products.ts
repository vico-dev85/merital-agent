import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

async function main() {
  const sb = createServiceClient();

  // Key hero products we need real prices for
  const heroSkus = [
    'RATB1RH1X5',    // Olympic mini bar
    'LW066GTE9R',    // ROP DOMO 500
    '22VN9ARUUX',    // Aquaphor Morion RO-101S
    'D9392HX9K3',    // Aquaphor Provence pitcher
    'ZGEKMEWD23',    // Avnitron Plus
    'avnitondual',   // Avnitron Dual
    'OXAZIF1AN4',    // Avnitron Basic
    'sapir-alpha',   // Amiad Sapir Alpha
    'slr',           // Amiad Sapir Compact
    'N3T7AKHFX5',    // DEMIKAL 350J
    'meri3',         // Merital 3 (under-sink)
    'meri4',         // Merital 4 (under-sink)
    'meri_top',      // Merital Top (no-drill)
    'osmo5',         // Merital 5 (RO 5-stage)
    'osmo5usa',      // Merital 5 USA
    '4RW23P61K4',    // Aquaphor OSMO PRO 100
    'avnit4',        // Scale for washing machine
    'G3ARWDIH46',    // MicroFilter M9-F2
    'T8MGAMKJX5',    // SmartFilter X3
    'Q0IDQ53ZBW',    // U1 triple stage
    '18VQ80X3IR',    // Aquaphor Crystal A (renter)
    'Panamera',      // Klearbar Panamera bar
    '88',            // Merital 5 stage
  ];

  const { data, error } = await sb
    .from(TABLES.products)
    .select('sku, title, product_type, category, sell_price, retail_price, stock, one_line_he, permalink_url')
    .in('sku', heroSkus)
    .eq('is_active', true);

  if (error) { console.error(error); return; }

  console.log('HERO PRODUCT DATA');
  console.log('='.repeat(120));
  for (const r of (data ?? [])) {
    const price = r.sell_price || r.retail_price;
    console.log(`${r.sku.padEnd(16)} | ${String(price ? `₪${price}` : 'NO PRICE').padEnd(10)} | stock=${String(r.stock ?? '?').padEnd(4)} | type=${(r.product_type ?? '?').padEnd(17)} | cat=${(r.category ?? '').slice(0, 30).padEnd(30)} | ${r.title}`);
  }

  // Also find ALL main_unit products with their real prices
  console.log('\n\nALL MAIN_UNIT PRODUCTS WITH REAL PRICES');
  console.log('='.repeat(120));
  const { data: allMain } = await sb
    .from(TABLES.products)
    .select('sku, title, product_type, category, sell_price, retail_price, stock, one_line_he')
    .eq('is_active', true)
    .eq('product_type', 'main_unit')
    .order('category');

  for (const r of (allMain ?? [])) {
    const price = r.sell_price || r.retail_price;
    console.log(`${r.sku.padEnd(20)} | ${String(price ? `₪${price}` : 'NO PRICE').padEnd(10)} | stock=${String(r.stock ?? '?').padEnd(4)} | cat=${(r.category ?? '').slice(0, 35).padEnd(35)} | ${r.title}`);
  }
}
main().catch(console.error);
