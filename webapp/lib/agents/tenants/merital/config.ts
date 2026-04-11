import type { StoreConfig, EscalationRule } from '../../core/types';
import { meritalPersona } from './persona';
import { loadMeritalShopFacts } from './facts';
import { loadMeritalKnowledgeBase } from './knowledge-loader';

const ESCALATION_RULES: EscalationRule[] = [
  { trigger: 'price_negotiation', description: 'customer asks for discount or negotiates price' },
  { trigger: 'order_status', description: 'customer asks about a specific order' },
  { trigger: 'damaged_goods', description: 'customer reports damaged product' },
  { trigger: 'refund', description: 'customer wants refund or return' },
  { trigger: 'complaint', description: 'customer is angry or filing complaint' },
  { trigger: 'unresolved_after_search', description: 'agent tried 4 searches without finding answer' },
  { trigger: 'user_requested_human', description: 'customer asked to speak with a person' },
  { trigger: 'out_of_scope', description: 'question unrelated to water filtration' },
];

let cached: StoreConfig | null = null;

export function getMeritalConfig(): StoreConfig {
  if (cached) return cached;
  cached = {
    id: 'merital',
    name: 'Merital',
    domain: 'merital.co.il',
    languages: ['he', 'en'],
    catalogNamespace: 'merital_products',
    owner: {
      name: 'יעקב',
      whatsapp: '055-9661561',
    },
    persona: meritalPersona,
    shopFacts: loadMeritalShopFacts(),
    knowledgeBase: loadMeritalKnowledgeBase(),
    escalationRules: ESCALATION_RULES,
  };
  return cached;
}
