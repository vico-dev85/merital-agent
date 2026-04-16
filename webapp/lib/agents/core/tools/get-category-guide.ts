import { tool } from 'ai';
import { z } from 'zod';
import { getThemeGuide } from '../../tenants/merital/site-categories-loader';

const THEME_DESCRIPTIONS: Record<string, string> = {
  tami4: 'Tami4 filters, parts, installation kits, refurbishment — when customer asks about Tami4 options or compatibility',
  ro: 'reverse osmosis systems (most thorough filtration, under-sink, membrane) — when customer asks about RO or "what is RO"',
  minibar: 'water bars / dispensers (hot+cold units, countertop or under-sink, free-standing) — not the same as under-sink filtration',
  limescale: 'scale prevention solutions (Siliphos, Amiad, entry-to-home filters) — when customer asks what options exist for scale',
  undersink: 'under-sink multi-stage filtration (not RO) — when customer asks about under-sink systems or wants filtration without going full RO',
  coffee_fridge: 'water connections for coffee machines and refrigerators — when customer asks about connecting an appliance to a water line',
  brands: 'brand-specific products — Aquaphor, Olympic, Klearbar, Electra, PAUZA — when customer names a brand and asks what you have',
  spare_parts: 'generic spare parts and plumbing accessories (fittings, hoses, pressure reducers) — when customer needs a specific part',
  misc: 'other categories not covered above — use as last resort',
};

const CategoryGuideParams = z.object({
  theme: z
    .enum(['tami4', 'ro', 'minibar', 'limescale', 'undersink', 'coffee_fridge', 'brands', 'spare_parts', 'misc'])
    .describe('The product theme to retrieve guidance for'),
});

export function buildGetCategoryGuideTool() {
  return tool({
    description: [
      'Get category-level guidance and representative products for a product theme.',
      'Use this when:',
      '  (a) customer asks which solution type is right for their situation ("mini bar or under-sink?", "what scale-prevention options do you have?"),',
      '  (b) customer asks for an overview of what you carry in a category,',
      '  (c) you need to explain why one solution type differs from another.',
      'Do NOT use for specific product lookup (use search_products) or policy/shipping/hours (use get_shop_facts).',
      'Themes and when to use them:',
      ...Object.entries(THEME_DESCRIPTIONS).map(([k, v]) => `  ${k}: ${v}`),
    ].join('\n'),
    inputSchema: CategoryGuideParams,
    execute: async ({ theme }) => {
      const guide = getThemeGuide(theme);
      if (!guide) {
        return { ok: false as const, error: `theme_not_found: ${theme}` };
      }
      return { ok: true as const, data: guide };
    },
  });
}
