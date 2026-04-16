import type { z } from 'zod';

export type StoreConfig = {
  id: string;
  name: string;
  domain: string;
  languages: ('he' | 'en' | 'ru')[];
  catalogNamespace: string;
  owner: { name: string; whatsapp: string };
  persona: PersonaConfig;
  shopFacts: ShopFacts;
  knowledgeBase: KnowledgeBase;
  escalationRules: EscalationRule[];
};

export type PersonaConfig = {
  voice: string;
  forbiddenOpeners: string[];
  preferredOpeners: string[];
  maxResponseSentences: number;
  fewShotExamples: FewShotExample[];
};

export type FewShotExample = {
  scenario: string;
  userMessage: string;
  botReply: string;
};

export type ShopFacts = Record<string, string>;

export type KnowledgeBase = {
  vocabulary: VocabularyMap;
  brands: BrandInfo[];
  domain: string;
  troubleshooting: string;
};

export type VocabularyAlias = {
  canonical: string;
  category: string;
  brandsToSurface: string[];
  searchHint: string;
};

export type VocabularyMap = {
  aliases: Record<string, VocabularyAlias>;
  brandSpellings: Record<string, string[]>;
};

export type BrandInfo = {
  name: string;
  nameHe: string;
  category: string;
  variants: { name: string; notes?: string }[];
  compatibilityNotes: string;
  ownerPerspective: string[];
  commonQuestions: string[];
  thingsToAvoid?: string[];
};

export type EscalationRule = {
  trigger: 'price_negotiation' | 'order_status' | 'damaged_goods' | 'refund' | 'complaint' | 'unresolved_after_search' | 'user_requested_human' | 'out_of_scope';
  description: string;
};

export type Tool<TCtx = StoreConfig> = {
  name: string;
  description: string;
  parameters: z.ZodSchema;
  execute: (args: unknown, ctx: TCtx, state: ToolExecutionState) => Promise<ToolResult>;
};

export type ToolExecutionState = {
  queriesTriedThisTurn: string[];
  activeProductSku: string | null;
  linkedProductSkus: string[];
};

export type ToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string; hint?: string };

export type SearchProductResult = {
  id: string;
  title_he: string;
  price_ils: number | null;
  url: string;
  one_line_he: string;
  score: number;
};

export type SearchProductsToolReturn = {
  query: string;
  status: 'ok' | 'no_results' | 'near_duplicate_of_prior';
  results: SearchProductResult[];
  prior_queries_this_turn: string[];
};

export type ProductDetails = {
  sku: string;
  title_he: string;
  price_ils: number | null;
  url: string;
  description: string;
  tags: string[];
  category: string;
  one_line_he: string;
};

export type AgentTraceFlags = {
  duplicate_query: boolean;
  no_results: boolean;
  stopped_at_max_steps: boolean;
  answered_without_search: boolean;
  escalated: boolean;
};

export type AgentStep =
  | {
      kind: 'tool_call';
      name: string;
      args: unknown;
      result: ToolResult;
      durationMs: number;
    }
  | { kind: 'final_text'; text: string };

export type AgentTrace = {
  steps: AgentStep[];
  totalTokens: number;
  totalDurationMs: number;
  flags: AgentTraceFlags;
  linkTokensFound: string[];
  linkTokensInvalid: string[];
};

export type ConversationTurn = {
  role: 'user' | 'assistant';
  content: string;
};

export type RunAgentResult = {
  text: string;
  trace: AgentTrace;
  escalated: boolean;
  escalationReason?: string;
  escalationSummary?: string;
  topSearchResultSku?: string | null;
  /** Optional follow-up messages to send after the main reply (e.g. link card + "I'm here"). */
  followupMessages?: Array<{ text: string; delayMs: number }>;
};

export type CapabilityResult = {
  reply: string;
  productSkus: string[];
  escalated: boolean;
  escalationReason?: string;
  debugTrace: AgentTrace & {
    invalidSkusDropped?: string[];
    forceLinkInjected?: boolean;
  };
};
