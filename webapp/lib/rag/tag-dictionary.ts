import { createServiceClient } from '../supabase/server';
import { TABLES } from '../supabase/schema';

export interface TagDictionaryEntry {
  normalized: string; // lowercased, whitespace-stripped, for matching
  canonical: string;  // original form (used as-is in the DB filter)
}

export type TagDictionary = Record<string, TagDictionaryEntry[]>;

let _cached: TagDictionary | null = null;

// Normalize for matching: lowercase + strip all whitespace.
// This lets "תמי 4" in a user message match "תמי4" in the catalog's tag values
// (and vice versa — compound brand names like "עמיעד קומפקט" also normalize cleanly).
export function normalizeForMatching(s: string): string {
  return s.toLowerCase().replace(/\s+/g, '').trim();
}

// Build an in-memory dictionary of all distinct tag values from the catalog.
// Used by extract-entities.ts to find brand/model/compatibility mentions in user messages.
// Cached per process — safe because tag values rarely change.
export async function getTagDictionary(): Promise<TagDictionary> {
  if (_cached) return _cached;

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from(TABLES.products)
    .select('tags')
    .eq('is_active', true);

  if (error) {
    throw new Error(`Failed to load tag dictionary: ${error.message}`);
  }

  const dict: TagDictionary = {};
  const seen: Record<string, Set<string>> = {};

  for (const row of data || []) {
    const tags = (row.tags ?? {}) as Record<string, string[]>;
    for (const [key, values] of Object.entries(tags)) {
      if (!Array.isArray(values)) continue;
      if (!seen[key]) seen[key] = new Set();
      if (!dict[key]) dict[key] = [];
      for (const value of values) {
        if (typeof value !== 'string') continue;
        const normalized = normalizeForMatching(value);
        if (normalized.length < 2) continue;
        if (seen[key].has(normalized)) continue;
        seen[key].add(normalized);
        dict[key].push({ normalized, canonical: value });
      }
    }
  }

  // Sort longer values first so compound terms match before their parts.
  // e.g., "עמיעדקומפקט" matches before "עמיעד".
  for (const key of Object.keys(dict)) {
    dict[key].sort((a, b) => b.normalized.length - a.normalized.length);
  }

  _cached = dict;
  return dict;
}

export function clearTagDictionaryCache(): void {
  _cached = null;
}
