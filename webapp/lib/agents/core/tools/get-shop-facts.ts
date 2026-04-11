import { tool } from 'ai';
import { z } from 'zod';
import type { StoreConfig } from '../types';

const FactsParams = z.object({
  topic: z.enum([
    'warranty',
    'shipping',
    'returns',
    'hours',
    'contact',
    'about_store',
    'ro_basics',
    'softening_vs_scale',
    'filters_and_lifecycle',
    'water_quality_issues',
    'troubleshooting_cloudy_water',
    'troubleshooting_low_pressure',
    'troubleshooting_taste',
    'troubleshooting_smell',
    'troubleshooting_leak',
    'troubleshooting_no_hot_water',
    'troubleshooting_scale_complaint',
  ]),
});

type FactsArgs = z.infer<typeof FactsParams>;

export function buildGetShopFactsTool(config: StoreConfig) {
  return tool({
    description: [
      `Get factual information about ${config.name} store policies and technical guidance.`,
      `Use for: shipping, warranty, returns, hours, contact, AND symptom-based customer problems (cloudy water, low pressure, bad taste, limescale complaints).`,
      `When a customer describes a SYMPTOM, call this FIRST before search_products — it tells you which product category actually solves the problem.`,
      `Example: "customer says 'I need water softening'" → call get_shop_facts({topic:'softening_vs_scale'}) first to learn most Israelis saying 'softening' actually need anti-scale products.`,
    ].join(' '),
    inputSchema: FactsParams,
    execute: async ({ topic }: FactsArgs) => {
      const text = config.shopFacts[topic];
      if (!text) {
        return {
          ok: false,
          error: 'topic_not_found',
          hint: `topic "${topic}" not configured for ${config.name}`,
        };
      }
      return { ok: true, data: { topic, text } };
    },
  });
}
