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
      `CALL THIS TOOL to escalate to ${config.owner.name} (the store owner).`,
      `IMPORTANT: Escalation happens ONLY when you call this tool. Writing text like "I'm passing this to Yaakov" without calling the tool does NOT escalate — it's just words.`,
      `You MUST call this tool for: price negotiation / discount requests ("יש הנחה?"), order status ("איפה ההזמנה שלי?"),`,
      `damaged goods ("קיבלתי X שבור"), refund/return requests, complaints, or any question you genuinely cannot answer after searching.`,
      `After calling this tool, write a SHORT natural Hebrew message to the user ("רגע, אני מעביר את זה ליעקב" or similar).`,
      `Parameters: reason (enum) + summary (one Hebrew sentence so the owner sees what the customer needs without reading full scrollback).`,
      `Do NOT call this tool for: regular price questions ("כמה עולה?" — use prices from search_products/history), product info, or anything get_shop_facts can answer.`,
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
