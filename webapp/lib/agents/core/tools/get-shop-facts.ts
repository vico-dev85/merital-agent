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
    'payment_methods',
    'store_locations',
    'technician_pricing',
    'tami4_error_codes',
    'tami4_filter_comparison',
    'tami4_model_identification',
    'tami4_models_comparison',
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
      `Use for: shipping, warranty, returns, hours, contact, about_store, technician_pricing, tami4_error_codes (customer mentions a specific error code), tami4_filter_comparison (customer asks about difference between single FPB filter vs annual set, or which parts to buy), tami4_models_comparison (customer asks "what's the difference between Primo and Family?" or "which Tami4 model should I buy?" — COMPARISON between model types), tami4_model_identification (customer doesn't know WHICH MODEL THEY ALREADY HAVE — MUST call this, do NOT guess), AND symptom-based customer problems (cloudy water, low pressure, bad taste, limescale complaints).`,
      `When a customer describes a SYMPTOM, call this FIRST before search_products — it tells you which product category actually solves the problem.`,
      `Example: "customer says 'I need water softening'" → call get_shop_facts({topic:'softening_vs_scale'}) first to learn most Israelis saying 'softening' actually need anti-scale products.`,
      `Example: "how much is a technician visit?" → get_shop_facts({topic:'technician_pricing'}).`,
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
