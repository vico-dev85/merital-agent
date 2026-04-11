import type { ExtractedEntities } from './types';
import { type TagDictionary, normalizeForMatching } from './tag-dictionary';

// Minimum normalized length for a tag value to be matched via substring.
// Shorter than this risks false matches on common Hebrew/English fragments.
const MIN_MATCH_LENGTH = 3;

// Extract tag entities from a message by substring-matching the normalized message
// against the normalized catalog tag dictionary. Deterministic, zero LLM cost.
export function extractEntities(message: string, dict: TagDictionary): ExtractedEntities {
  const normalizedMsg = normalizeForMatching(message);
  const tags: Record<string, string[]> = {};

  for (const [key, entries] of Object.entries(dict)) {
    for (const entry of entries) {
      if (entry.normalized.length < MIN_MATCH_LENGTH) continue;
      if (normalizedMsg.includes(entry.normalized)) {
        if (!tags[key]) tags[key] = [];
        if (!tags[key].includes(entry.canonical)) {
          tags[key].push(entry.canonical);
        }
      }
    }
  }

  return { tags };
}

// Build a jsonb @> filter for the SQL search function.
// Only the first matched value per key is used — if the user mentions multiple
// brands in one query, we don't want to AND-filter them (would return nothing).
// Returns null if no entities were extracted (→ fall back to pure vector + title search).
export function buildTagFilter(entities: ExtractedEntities): Record<string, string[]> | null {
  const keys = Object.keys(entities.tags);
  if (keys.length === 0) return null;

  const filter: Record<string, string[]> = {};
  for (const key of keys) {
    const values = entities.tags[key];
    if (values.length > 0) {
      filter[key] = [values[0]];
    }
  }
  return Object.keys(filter).length > 0 ? filter : null;
}

// Stop words that aren't useful for title keyword matching.
// Keeping this list short on purpose — product titles are short, so false
// positives from stop-word matches are limited.
const STOPWORDS = new Set([
  // Hebrew
  'אני', 'אתה', 'יש', 'של', 'לי', 'לך', 'לכם', 'לנו', 'לו', 'לה',
  'זה', 'זו', 'הם', 'הן', 'היה', 'היא', 'הוא',
  'מה', 'איך', 'מתי', 'כמה', 'למה', 'איפה', 'האם',
  'עם', 'על', 'אל', 'לא', 'כן', 'גם', 'רק', 'אז', 'כי', 'אם',
  'צריך', 'רוצה', 'מחפש', 'יכול', 'בבקשה', 'תודה',
  // English
  'the', 'and', 'for', 'with', 'are', 'you', 'your', 'price', 'cost',
  'how', 'much', 'what', 'where', 'when',
]);

// Extract significant tokens from a user query for title-boost matching in the SQL function.
// Splits on whitespace + punctuation, drops stopwords and very short tokens.
export function extractQueryTokens(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .split(/[\s,.!?؟،\-_/\\()[\]{}"'״׳]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));

  return Array.from(new Set(tokens));
}
