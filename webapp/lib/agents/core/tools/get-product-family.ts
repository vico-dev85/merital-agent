import { tool } from 'ai';
import { z } from 'zod';
import type { StoreConfig } from '../types';
import { loadProductKnowledge } from '../../tenants/merital/product-knowledge-loader';

const FAMILY_IDS = [
  'tami4_primo',
  'tami4_family',
  'tami4_bubblebar',
  'tami4_edge',
  'tami4_generic',
  'rop_domo',
  'aquaphor',
  'noga',
  'amiad_sapir',
  'amiad_generic',
  'microfilter',
  'omnipure',
  'klearbar',
  'olympic',
  'brita',
  'kalyxx',
  'hamat',
  'pauza_rainbow',
] as const;

const FamilyParams = z.object({
  family_id: z.enum(FAMILY_IDS),
});

type FamilyArgs = z.infer<typeof FamilyParams>;

export function buildGetProductFamilyTool(_config: StoreConfig) {
  return tool({
    description: [
      `Get product family with a curated RECOMMENDATION MENU.`,
      `Returns recommendation_menu — a list of recommendation slots (filter_only, set_with_uv, annual_set, uv_lamp, bypass, faucet).`,
      `Each slot has: label_he, when_to_choose, default_product (with real price), alternatives.`,
      `Match customer intent to the RIGHT SLOT: "just filter" → filter_only, "with lamp" → set_with_uv, "yearly set" → annual_set.`,
      `When intent is clear → pick the slot, recommend default_product with [[PRODUCT:SKU]] token.`,
      `When intent is unclear → recommend hero_product (the most popular default).`,
      `CRITICAL: Use prices from this tool. Do NOT invent prices.`,
      `guides[] has installation guide links — mention when customer asks about installation.`,
      `also_compatible_with[] lists other product families that share compatible parts — use it for cross-compatibility questions like "does this fit my X too?"`,
    ].join(' '),
    inputSchema: FamilyParams,
    execute: async ({ family_id }: FamilyArgs) => {
      const families = loadProductKnowledge();
      const family = families.get(family_id);
      if (!family) {
        return {
          ok: false,
          error: 'family_not_found',
          hint: `family_id "${family_id}" not in product-knowledge.json`,
        };
      }

      return {
        ok: true,
        data: {
          family_id: family.family_id,
          family_name_he: family.family_name_he,
          hero_product: family.hero_product,
          recommendation_menu: family.recommendation_menu,
          guides: family.guides,
          total_products: family.products.length,
          also_compatible_with: family.compatibility_families.length > 0
            ? family.compatibility_families
            : undefined,
        },
      };
    },
  });
}
