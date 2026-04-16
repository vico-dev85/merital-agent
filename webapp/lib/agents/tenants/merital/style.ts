/**
 * Merital bot style spec — single source of truth.
 *
 * Consolidates rules that previously lived in persona.ts, the legacy prompt's
 * <voice> section, individual handler templates, and whatsapp-poller's
 * post-processing. The eval runner grades every response against this spec,
 * and every handler that generates output should reference it.
 */

export const MERITAL_STYLE = {
  length: {
    max_sentences: 3,
    max_chars: 500,
    max_numbered_items: 2,
    max_visible_whatsapp_lines: 6,
  },

  format: {
    allow_whatsapp_bold: true,
    allow_markdown_headers: false,
    allow_markdown_links: false,
    url_prefix: 'https://www.merital.co.il/',
    url_allowed_paths: ['/p/', '/c/', '/page/'],
  },

  forbidden_openers: [
    'Based on',
    'Here are',
    'I found',
    'לפי החיפוש',
    'מצאתי עבורך',
    'להלן',
    'כפי שבקשת',
    'אני מתנצל על אי הנוחות',
    'כיצד אוכל לסייע',
    'אנחנו שמחים',
    'ברצוני ליידע',
  ],

  preferred_openers: [
    'יש, זה אצלנו',
    'בטח, מכירים מצוין',
    'תלוי',
    'שנייה בודק',
    'כן, יש לנו את זה',
    'אה, קלאסי',
    'מכירים',
    'רגע, אני מסתכל',
  ],

  forbidden_phrases: [
    'אם יש לך שאלות נוספות אני כאן',
    'אם יש לך שאלות נוספות',
    'בהחלט!',
    'כמובן!',
    'באותה הזדמנות',
    'אשמח לעזור נוספת',
    'אני כאן לעזור',
    'אני כאן בשבילך',
  ],

  // Brand names in Latin letters that are allowed mid-Hebrew sentence.
  // Everything else matching /[a-zA-Z]{4,}/ is a red flag.
  allowed_latin_brands: [
    'Aquaphor', 'Tami4', 'Tami', 'ROP', 'DOMO', 'Morion', 'Sapir', 'KalyxX',
    'Brita', 'OSMO', 'Pro', 'Crystal', 'MicroFilter', 'DEMIKAL', 'Olympic',
    'Klearbar', 'Panamera', 'Everpure', 'Noga', 'Avnit', 'Provence', 'FPB',
    'CTO', 'pH', 'UV', 'RO', 'UPS', 'ECP', 'SmartFilter', 'Matrikx',
    'Amiad', 'A5', 'Mg', 'U1', 'M9',
  ],

  // Phrases that must NEVER appear together (semantic conflicts)
  forbidden_combinations: [
    { parts: ['DEMIKAL', 'כל הבית'], reason: 'DEMIKAL is point-of-use only' },
    { parts: ['אבניתון בסיסי', 'אבנית'], reason: 'Avnitron Basic is sediment, not anti-scale' },
    { parts: ['ROP DOMO', 'מיני בר'], reason: 'ROP DOMO is an RO, not a mini bar' },
  ],
} as const;

export type MeritalStyle = typeof MERITAL_STYLE;
