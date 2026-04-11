import { tool } from 'ai';
import { z } from 'zod';
import type { StoreConfig } from '../types';

const EscalateParams = z.object({
  reason: z.enum([
    'price_negotiation',
    'order_status',
    'damaged_goods',
    'refund',
    'complaint',
    'unresolved_after_search',
    'user_requested_human',
    'out_of_scope',
  ]),
  summary: z.string().min(5).max(300).describe('One Hebrew sentence summarizing what the user needs, so the owner does not have to read full scrollback.'),
});

type EscalateArgs = z.infer<typeof EscalateParams>;

export function buildEscalateToHumanTool(config: StoreConfig) {
  return tool({
    description: [
      `Escalate to ${config.owner.name} (the store owner) for situations the agent cannot handle:`,
      `price negotiation / discount requests, order status questions, damaged goods, refunds, complaints,`,
      `or any question you genuinely cannot answer after searching. This ends the conversation turn.`,
      `Always provide a short Hebrew summary of what the user needs.`,
    ].join(' '),
    inputSchema: EscalateParams,
    execute: async ({ reason, summary }: EscalateArgs) => {
      return {
        ok: true,
        data: {
          escalated: true,
          reason,
          summary,
          owner_name: config.owner.name,
          owner_whatsapp: config.owner.whatsapp,
        },
      };
    },
  });
}
