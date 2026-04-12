import { getOpenAI } from '../openai/client';
import type { MeritalProductRow } from './transform';

const MODEL = 'gpt-4o-mini';
const CONCURRENCY = 8;

const SYSTEM_PROMPT = `את/ה כותב/ת תיאור שורה אחת בעברית למוצר חנות.
הכלל היחיד: שורה אחת, עד 100 תווים, עברית יומיומית, ללא שיווק מוגזם.
התיאור צריך לעזור לנציג שירות לזכור במהירות מה המוצר — לא לשכנע לקוח.
דוגמאות טובות:
- מיני בר מים אולימפיק עם 3 ברזים (חם/קר/רתיחה) ומנגנון שבת
- סט פילטרים להחלפה ל-Aquaphor RO-70S (3 פילטרים)
- מערכת אוסמוזה הפוכה ROP DOMO 500, 5 שלבים
אל תכתוב עם ציטוטים, אל תתחיל ב"זהו", אל תגיד "המוצר הזה".`;

async function generateOne(row: MeritalProductRow): Promise<string> {
  const input = [
    `כותרת: ${row.title}`,
    row.short_description ? `תיאור קצר: ${row.short_description}` : '',
    row.description_plain ? `תיאור: ${row.description_plain.slice(0, 500)}` : '',
    row.category ? `קטגוריה: ${row.category}` : '',
    row.sell_price ? `מחיר: ₪${row.sell_price}` : '',
  ].filter(Boolean).join('\n');

  const res = await getOpenAI().chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: input },
    ],
    max_tokens: 80,
    temperature: 0.3,
  });
  return (res.choices[0]?.message?.content ?? '').trim().slice(0, 140);
}

export async function generateOneLineBatch(
  rows: MeritalProductRow[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    const batch = rows.slice(i, i + CONCURRENCY);
    const summaries = await Promise.all(
      batch.map(async (row) => {
        try {
          return { sku: row.sku, summary: await generateOne(row) };
        } catch (err) {
          console.warn(`  one_line failed for ${row.sku}:`, err);
          return { sku: row.sku, summary: row.title };
        }
      })
    );
    for (const { sku, summary } of summaries) {
      result.set(sku, summary);
    }
    if ((i + CONCURRENCY) % 40 === 0 || i + CONCURRENCY >= rows.length) {
      console.log(`  one_line generated ${Math.min(i + CONCURRENCY, rows.length)}/${rows.length}`);
    }
  }
  return result;
}
