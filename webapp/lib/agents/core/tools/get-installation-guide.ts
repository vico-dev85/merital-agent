import { tool } from 'ai';
import { z } from 'zod';
import type { StoreConfig } from '../types';
import {
  loadInstallationGuides,
  type InstallationGuide,
} from '../../tenants/merital/installation-guides-loader';

const GuideParams = z.object({
  product_family: z
    .string()
    .optional()
    .describe(
      "A product family keyword (e.g., 'ro', 'tami4', 'aquaphor', 'rop_domo', 'anti_scale', 'mini_bar', 'undersink')."
    ),
  guide_id: z
    .string()
    .optional()
    .describe('Exact guide id if already known (wins over product_family).'),
});

type GuideArgs = z.infer<typeof GuideParams>;

// Normalize requested family keyword to the tags actually used in the yaml.
function normalizeFamilyKeyword(input: string): string[] {
  const key = input.trim().toLowerCase();
  const synonyms: Record<string, string[]> = {
    ro: ['ro', 'osmo_pro', 'morion', 'ro70s', 'ro312s'],
    osmosis: ['ro', 'osmo_pro', 'morion'],
    tami4: ['tami4', 'mini_bar'],
    aquaphor: ['aquaphor', 'crystal_a'],
    rop_domo: ['ro', 'rop_domo', 'meritel_5', 'meritel_6'],
    anti_scale: ['anti_scale', 'sapir_alpha', 'amiad', 'whole_house'],
    mini_bar: ['mini_bar', 'compact_bar'],
    undersink: ['under_sink', 'quick_7000', 'everpure'],
    under_sink: ['under_sink'],
  };
  return synonyms[key] ?? [key];
}

function formatGuide(g: InstallationGuide) {
  return {
    id: g.id,
    title_he: g.title_he,
    product_families: g.product_families,
    summary_he: g.summary_he,
    steps_he: g.steps_he,
    notes_he: g.notes_he,
    source_url: g.source_url,
    videos: g.videos,
  };
}

export function buildGetInstallationGuideTool(_config: StoreConfig) {
  return tool({
    description: [
      `Get a step-by-step installation or replacement guide for a product family.`,
      `Call this when the customer asks how to install, how to replace a filter, or expresses fear of DIY.`,
      `Returns structured steps the agent can explain, plus source URL for sending the full guide.`,
      `Product families: ro, tami4, aquaphor, rop_domo, anti_scale, mini_bar, undersink.`,
    ].join(' '),
    inputSchema: GuideParams,
    execute: async ({ product_family, guide_id }: GuideArgs) => {
      const guides = loadInstallationGuides();

      if (guide_id) {
        const match = guides[guide_id];
        if (match) {
          return { ok: true, data: { match: formatGuide(match) } };
        }
      }

      if (product_family) {
        const tags = normalizeFamilyKeyword(product_family);
        const matches = Object.values(guides).filter((g) =>
          g.product_families.some((fam) => tags.includes(fam.toLowerCase()))
        );
        if (matches.length > 0) {
          return {
            ok: true,
            data: {
              matches: matches.map(formatGuide),
              count: matches.length,
            },
          };
        }
      }

      // Neither matched — return the index so the agent can pick.
      const index = Object.values(guides).map((g) => ({
        id: g.id,
        title_he: g.title_he,
        product_families: g.product_families,
      }));
      return {
        ok: false,
        error: 'no_match',
        hint: 'provide product_family or guide_id; available guides listed below',
        available_guides: index,
      };
    },
  });
}
