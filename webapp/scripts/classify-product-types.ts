// Classify every active product in merital_products as:
//   main_unit         — the actual appliance (mini bar, RO system, water bar)
//   replacement_part  — filter cartridges, O-rings, lamps, membrane refills
//   accessory         — stand, pressure regulator, hose, fittings
//   service           — installation, repair, technician visit
//   unknown           — couldn't tell from title/description (rare)
//
// Uses gpt-4o-mini with batch prompts (20 products per call). Idempotent —
// running again only re-classifies products with NULL product_type, so it's
// cheap to re-run after a re-ingest.
//
// Usage:
//   npx tsx scripts/classify-product-types.ts          # classify all NULL rows
//   npx tsx scripts/classify-product-types.ts --all    # re-classify everything
//   npx tsx scripts/classify-product-types.ts --dry-run

import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

import { z } from 'zod';
import { zodResponseFormat } from 'openai/helpers/zod';
import { getOpenAI } from '../lib/openai/client';
import { createServiceClient } from '../lib/supabase/server';
import { TABLES } from '../lib/supabase/schema';

const MODEL = 'gpt-4o-mini';
const BATCH_SIZE = 20;

const PRODUCT_TYPE_VALUES = [
  'main_unit',
  'replacement_part',
  'accessory',
  'service',
  'unknown',
] as const;

const ClassificationItem = z.object({
  sku: z.string(),
  product_type: z.enum(PRODUCT_TYPE_VALUES),
  reasoning: z.string(),
});

const BatchResponse = z.object({
  classifications: z.array(ClassificationItem),
});

const SYSTEM_PROMPT = `אתה מסווג מוצרים של חנות מים ישראלית (מריטל) לאחת מ-5 קטגוריות:

main_unit — המכשיר עצמו, היחידה הראשית שהלקוח קונה כפעם ראשונה. למשל:
  - מערכת אוסמוזה הפוכה מלאה
  - מיני בר / בר מים שלם (יחידה עם ברזים)
  - מטהר מים תת-כיורי שלם
  - מרכך מים שלם
  - מסנן בית כניסה ראשי
  - קולר מים
  - בר מים מלא

replacement_part — חלפים שמחליפים תקופתית במכשיר קיים. למשל:
  - פילטרים להחלפה (מסנן פחם, סנן משקעים, ממברנה)
  - מנורות UV
  - מחסניות סיליפוס/סיליגארד
  - ערכות החלפה שנתיות / חצי שנתיות
  - "סט החלפה" כלשהו
  - חלקי חילוף שנשחקים (אטמים, צינורות פנימיים)

accessory — תוספות / אביזרים לא-מתכלים שהלקוח קונה פעם אחת בנוסף למכשיר. למשל:
  - ברזים, מתאמים, מחברים, צינורות חיצוניים
  - מיכלי אגירה
  - משאבות לחץ
  - מקטיני לחץ
  - בתי ממברנה
  - חלקי שדרוג

service — שירותים, לא מוצרים פיזיים. למשל:
  - "התקנה ע״י טכנאי"
  - "קריאת שירות"
  - "תיקון"
  - "ערכת התקנה עצמית" (גבולי, אבל אם הכותרת היא בעיקר על השירות → service)

unknown — אם באמת אי אפשר להחליט מהכותרת והתיאור.

חוקים חשובים:
- אם לא בטוח בין main_unit ל-accessory, ובוחן הכותרת — אם הכותרת מתחילה בשם המוצר עצמו (למשל "מיני בר אולימפיק"), זה main_unit. אם הכותרת מתחילה ב"אביזר ל...", "פילטר ל...", "סט החלפה ל..." — זה replacement_part או accessory.
- "ערכת החלפה" / "סט החלפה" / "ערכה שנתית" → תמיד replacement_part
- מכשיר עם המילה "תואם" בתחילת שם → אם זה פילטר תואם, זה replacement_part. אם זה אביזר תואם, זה accessory.
- "התקנה" כשם המוצר (לא רק בתיאור) → service`;

interface ProductInput {
  sku: string;
  title: string;
  short_description: string | null;
  category: string | null;
  retail_price: number | null;
}

async function classifyBatch(items: ProductInput[]) {
  const userPrompt = `סווג את המוצרים הבאים. החזר JSON עם מערך classifications שמכיל את כל ה-SKUs ביחד עם הסיווג והנימוק (עברית קצרה).

מוצרים:
${items
  .map(
    (p, i) =>
      `${i + 1}. SKU: ${p.sku}
   שם: ${p.title}
   קטגוריה: ${p.category || '—'}
   מחיר: ${p.retail_price ? '₪' + p.retail_price : '—'}
   תיאור: ${(p.short_description || '').slice(0, 200)}`
  )
  .join('\n\n')}`;

  const completion = await getOpenAI().chat.completions.parse({
    model: MODEL,
    temperature: 0,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    response_format: zodResponseFormat(BatchResponse, 'classifications'),
  });

  const parsed = completion.choices[0]?.message?.parsed;
  if (!parsed) throw new Error('No parsed response from LLM');
  return parsed.classifications;
}

(async () => {
  const all = process.argv.includes('--all');
  const dryRun = process.argv.includes('--dry-run');

  const supabase = createServiceClient();

  // Pull products to classify
  let query = supabase
    .from(TABLES.products)
    .select('sku, title, short_description, category, retail_price, product_type')
    .eq('is_active', true);
  if (!all) query = query.is('product_type', null);
  const { data: products, error } = await query;

  if (error) {
    console.error(`Failed to fetch products: ${error.message}`);
    process.exit(1);
  }

  if (!products || products.length === 0) {
    console.log('No products to classify.');
    process.exit(0);
  }

  console.log(`=== Classifying ${products.length} products${dryRun ? ' (DRY RUN)' : ''} ===\n`);

  const allResults: Array<{ sku: string; product_type: string; reasoning: string; title: string }> = [];

  for (let i = 0; i < products.length; i += BATCH_SIZE) {
    const batch = products.slice(i, i + BATCH_SIZE);
    console.log(`→ Batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.length} products`);
    try {
      const results = await classifyBatch(batch);
      for (const r of results) {
        const product = batch.find((p) => p.sku === r.sku);
        allResults.push({
          sku: r.sku,
          product_type: r.product_type,
          reasoning: r.reasoning,
          title: product?.title ?? '?',
        });
      }
    } catch (err) {
      console.error(`  batch failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  console.log(`\n→ Classified ${allResults.length} / ${products.length} products`);

  // Distribution
  const dist: Record<string, number> = {};
  for (const r of allResults) {
    dist[r.product_type] = (dist[r.product_type] || 0) + 1;
  }
  console.log('\nDistribution:');
  for (const [type, count] of Object.entries(dist).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${type.padEnd(18)} ${count}`);
  }

  // Show a few samples per type
  console.log('\nSamples per type:');
  for (const type of PRODUCT_TYPE_VALUES) {
    const samples = allResults.filter((r) => r.product_type === type).slice(0, 3);
    if (samples.length === 0) continue;
    console.log(`\n  [${type}]`);
    for (const s of samples) {
      console.log(`    - ${s.title}`);
      console.log(`      reasoning: ${s.reasoning}`);
    }
  }

  if (dryRun) {
    console.log('\n(dry run — no DB writes)');
    process.exit(0);
  }

  // Update DB in batches
  console.log('\n→ Updating merital_products...');
  let updated = 0;
  for (const r of allResults) {
    const { error: updateErr } = await supabase
      .from(TABLES.products)
      .update({ product_type: r.product_type })
      .eq('sku', r.sku);
    if (updateErr) {
      console.error(`  failed for ${r.sku}: ${updateErr.message}`);
    } else {
      updated++;
    }
  }
  console.log(`  updated ${updated} / ${allResults.length}`);

  console.log('\n=== Done ===');
  process.exit(0);
})();
