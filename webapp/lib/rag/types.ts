export interface ExtractedEntities {
  tags: Record<string, string[]>;
}

export interface RetrievedProduct {
  sku: string;
  title: string;
  short_description: string | null;
  description_plain: string | null;
  category: string | null;
  more_categories: string[];
  tags: Record<string, string[]>;
  retail_price: number | null;
  sell_price: number | null;
  stock: number | null;
  permalink_url: string | null;
  image_urls: string[];
  similarity: number;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type BotDecision =
  | {
      action: 'answer';
      reply_hebrew: string;
      product_skus: string[];
    }
  | {
      action: 'clarify';
      question_hebrew: string;
    }
  | {
      action: 'escalate';
      reason: EscalationReason;
      message_hebrew: string;
    };

export type EscalationReason =
  | 'order_status'
  | 'returns'
  | 'complaint'
  | 'out_of_scope'
  | 'low_confidence'
  | 'human_request';
