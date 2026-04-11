import { tool } from 'ai';
import { z } from 'zod';
import type { StoreConfig } from '../types';
import { loadProductFamilies, type ProductFamilyItem } from '../../tenants/merital/product-families-loader';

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

function formatItem(item: ProductFamilyItem) {
  return {
    sku: item.sku,
    title: item.title,
    distinguishing: item.distinguishing ?? '',
  };
}

export function buildGetProductFamilyTool(_config: StoreConfig) {
  return tool({
    description: [
      `Get all products in a specific brand/family (e.g., 'tami4_primo' returns all Tami4 Primo replacement filters/parts).`,
      `Use this when the customer mentions a specific system they own or a brand line.`,
      `Returns the disambiguation_question — ask it to narrow down when multiple replacement options exist.`,
      `Much better than search_products for 'I have X, what do you have for it' queries.`,
    ].join(' '),
    inputSchema: FamilyParams,
    execute: async ({ family_id }: FamilyArgs) => {
      const { families } = loadProductFamilies();
      const family = families[family_id];
      if (!family) {
        return {
          ok: false,
          error: 'family_not_found',
          hint: `family_id "${family_id}" not present in product-relationships.yaml`,
        };
      }
      return {
        ok: true,
        data: {
          family_id: family.family_id,
          family_name_he: family.family_name_he,
          total_products: family.total_products_in_catalog,
          main_units: family.main_units.map(formatItem),
          replacement_parts: family.replacement_parts.map(formatItem),
          accessories: family.accessories.map(formatItem),
          disambiguation_question: family.disambiguation_question,
        },
      };
    },
  });
}
