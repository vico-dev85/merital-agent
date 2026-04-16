/**
 * Loads the site-categories.yaml hierarchy section and exposes it
 * as a typed, cached Map for use by the get-category-guide tool.
 *
 * Only the `hierarchy` section (9 themes) is consumed at runtime.
 * The large `flat` section (~2300+ lines) is intentionally ignored
 * to keep the runtime data lean.
 */

import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const CATEGORIES_PATH = path.join(
  process.cwd(),
  'lib',
  'agents',
  'tenants',
  'merital',
  'knowledge',
  'site-categories.yaml',
);

export type CategoryEntry = {
  name_he: string;
  url: string;
  when_to_recommend: string;
  top_products: Array<{ title: string; url: string }>;
};

export type ThemeGuide = {
  theme: string;
  title_he: string;
  /** Up to 3 most useful categories for this theme (filtered to those with guidance text). */
  categories: CategoryEntry[];
};

type RawCategory = {
  name_he: string;
  url: string;
  when_to_recommend?: string;
  top_products?: Array<{ title: string; url: string }>;
};

type RawTheme = {
  theme: string;
  title_he: string;
  categories: RawCategory[];
};

type RawYaml = {
  hierarchy: RawTheme[];
};

let cached: Map<string, ThemeGuide> | null = null;

export function loadSiteCategories(): Map<string, ThemeGuide> {
  if (cached) return cached;

  const raw = yaml.load(fs.readFileSync(CATEGORIES_PATH, 'utf-8')) as RawYaml;

  cached = new Map(
    (raw.hierarchy ?? []).map((t) => {
      const categories: CategoryEntry[] = t.categories
        .filter((c) => c.when_to_recommend && c.when_to_recommend.length > 5)
        .slice(0, 3)
        .map((c) => ({
          name_he: c.name_he,
          url: c.url,
          when_to_recommend: c.when_to_recommend!,
          top_products: (c.top_products ?? []).slice(0, 3),
        }));

      return [
        t.theme,
        {
          theme: t.theme,
          title_he: t.title_he,
          categories,
        },
      ];
    }),
  );

  return cached;
}

export function getThemeGuide(theme: string): ThemeGuide | null {
  return loadSiteCategories().get(theme) ?? null;
}
