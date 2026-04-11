// Canonical table names for the merital bot.
// All tables share the ChatFlow Supabase project and are namespaced with `merital_`.
export const TABLES = {
  products: 'merital_products',
  productEmbeddings: 'merital_product_embeddings',
  conversations: 'merital_conversations',
  messages: 'merital_messages',
  escalations: 'merital_escalations',
} as const;

export type TableName = (typeof TABLES)[keyof typeof TABLES];
