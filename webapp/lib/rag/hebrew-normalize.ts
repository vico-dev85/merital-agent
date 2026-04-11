const NIQQUD_RANGE = /[\u0591-\u05C7]/g;
const BIDI_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const DOUBLE_APOSTROPHE = /(?<=\w)''(?=\w)/g;
const STRAIGHT_QUOTE_IN_WORD = /(?<=\w)"(?=\w)/g;

export function normalizeHebrew(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFKD')
    .replace(NIQQUD_RANGE, '')
    .replace(BIDI_MARKS, '')
    .replace(DOUBLE_APOSTROPHE, '״')
    .replace(STRAIGHT_QUOTE_IN_WORD, '״')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeHebrewForMatching(input: string): string {
  return normalizeHebrew(input).toLowerCase().replace(/\s+/g, '');
}
