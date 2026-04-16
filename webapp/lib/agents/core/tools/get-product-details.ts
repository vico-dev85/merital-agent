import { tool } from 'ai';
import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/server';
import { TABLES } from '@/lib/supabase/schema';
import type { StoreConfig } from '../types';

const DetailsParams = z.object({
  sku: z.string().min(1).max(64),
});

type DetailsArgs = z.infer<typeof DetailsParams>;

function cleanDescription(text: string | null): string {
  if (!text) return '';
  return text.replace(/\s+/g, ' ').trim().slice(0, 800);
}

function formatTags(tags: Record<string, string[]> | null): string {
  if (!tags || Object.keys(tags).length === 0) return '';
  return Object.entries(tags)
    .map(([key, values]) => `${key}: ${values.join(', ')}`)
    .join(' | ');
}

export function buildGetProductDetailsTool(config: StoreConfig) {
  return tool({
    description: [
      `Get full details (price, description, specs, stock, URL) for a product by SKU.`,
      `**CRITICAL — use this tool, NOT search_products, whenever:**`,
      `(1) the user asks a follow-up about a product already shown in the current conversation,`,
      `(2) the user asks for a price/spec of a product mentioned earlier,`,
      `(3) the user asks to compare two products already in the conversation.`,
      `Look at <current_context> in the system prompt for the SKUs of products you already showed.`,
      `Use the user's word/acronym to match against those titles — e.g. user says "FPB" and you already showed "סט מסנן FPB ומנורה" → call get_product_details with THAT SKU.`,
      `Do NOT call search_products for follow-ups on already-shown products — it wastes a search and often fails because the user's reference is a short fragment, not a searchable term.`,
    ].join(' '),
    inputSchema: DetailsParams,
    execute: async ({ sku }: DetailsArgs) => {
      const supabase = createServiceClient();
      const { data, error } = await supabase
        .from(TABLES.products)
        .select('sku, title, short_description, description_plain, category, more_categories, tags, retail_price, sell_price, stock, permalink_url, one_line_he, product_type')
        .eq('sku', sku)
        .eq('is_active', true)
        .maybeSingle();

      if (error) {
        console.error('[get_product_details] error:', error);
        return { ok: false, error: 'db_error', hint: 'database lookup failed' };
      }

      if (!data) {
        return { ok: false, error: 'not_found', hint: `no active product with SKU ${sku}` };
      }

      // || not ?? — sell_price=0 should fall back to retail_price
      const price = data.sell_price || data.retail_price;
      return {
        ok: true,
        data: {
          sku: data.sku,
          title_he: data.title,
          one_line_he: data.one_line_he ?? '',
          short_description: cleanDescription(data.short_description),
          description: cleanDescription(data.description_plain),
          category: data.category ?? '',
          more_categories: data.more_categories ?? [],
          tags: formatTags(data.tags),
          product_type: data.product_type ?? 'unknown',
          price_ils: price ? Number(price) : null,
          stock: data.stock ?? null,
          url: data.permalink_url ? `https://www.${config.domain}/${data.permalink_url.startsWith('page/') ? data.permalink_url : `p/${data.permalink_url}`}` : '',
        },
      };
    },
  });
}
