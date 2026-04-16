-- Merital bot database schema
-- Runs against the SHARED ChatFlow Supabase project
-- (https://wipjgechqsuazizehqbt.supabase.co)
-- All tables are prefixed `merital_` to avoid collision with ChatFlow tables.
--
-- Apply via Supabase dashboard → SQL Editor, or via the Supabase CLI.
-- Idempotent: safe to re-run.

-- ============================================================================
-- Extensions (enable once per project — no-op if already enabled)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;  -- pgvector for embeddings

-- ============================================================================
-- merital_products — the catalog (source: Algolia, synced periodically)
-- ============================================================================

CREATE TABLE IF NOT EXISTS merital_products (
  sku               text        PRIMARY KEY,
  title             text        NOT NULL,
  short_description text,
  description_plain text,                     -- stripped HTML from LongDescription
  description_html  text,                     -- raw HTML (for display if needed)
  category          text,                     -- primary CategoryName
  more_categories   text[]      DEFAULT '{}', -- parsed from comma-split MoreCategories
  tags              jsonb       DEFAULT '{}'::jsonb,  -- parsed key:value pairs from Algolia Tags
  retail_price      numeric,
  sell_price        numeric,
  stock             integer,
  weight            numeric,
  permalink_url     text,                     -- for building https://www.merital.co.il/p/{permalink_url}
  image_urls        text[]      DEFAULT '{}',
  youtube_url       text,
  is_active         boolean     NOT NULL DEFAULT true,
  language          text        DEFAULT 'hebrew',
  raw_data          jsonb,                    -- full Algolia document for debugging
  content_hash      text        NOT NULL,     -- for detecting changes and re-embedding
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS merital_products_is_active_idx ON merital_products (is_active);
CREATE INDEX IF NOT EXISTS merital_products_category_idx  ON merital_products (category);
CREATE INDEX IF NOT EXISTS merital_products_tags_idx      ON merital_products USING gin (tags);

-- ============================================================================
-- product_type column (added Phase 6 Tier 1 — 2026-04-11)
-- Classifies each product as main_unit / replacement_part / accessory / service.
-- Used as a HARD filter when the LLM query understanding layer is confident
-- about what the customer wants. Closes the "mini bar query returns accessories"
-- class of bug at the data layer instead of through scoring tweaks.
-- ============================================================================

ALTER TABLE merital_products
  ADD COLUMN IF NOT EXISTS product_type text
  CHECK (product_type IN ('main_unit', 'replacement_part', 'accessory', 'service', 'unknown'));

CREATE INDEX IF NOT EXISTS merital_products_product_type_idx
  ON merital_products (product_type);

-- ============================================================================
-- one_line_he column (added 2026-04-11 for agentic refactor)
-- Short one-line Hebrew summary generated at ingest time. The agent's
-- search_products tool returns this instead of the full description — lean
-- payloads prevent context bloat and reduce hallucination risk.
-- ============================================================================

ALTER TABLE merital_products
  ADD COLUMN IF NOT EXISTS one_line_he text;

-- ============================================================================
-- merital_product_embeddings — vector embeddings for RAG
-- Separate table so we can re-embed independently of product updates
-- ============================================================================

CREATE TABLE IF NOT EXISTS merital_product_embeddings (
  product_sku   text        PRIMARY KEY REFERENCES merital_products(sku) ON DELETE CASCADE,
  embedding     vector(1536) NOT NULL,       -- 1536 dim — compatible with both text-embedding-3-small AND Cohere embed-v4
  embedded_text text        NOT NULL,         -- the actual text that was embedded, for debugging
  model         text        NOT NULL DEFAULT 'embed-v4.0',
  embedded_at   timestamptz NOT NULL DEFAULT now()
);

-- IVFFlat index for fast approximate cosine similarity search
-- (lists = rows/1000 is a common heuristic; for ~500 rows, lists=10 is fine)
CREATE INDEX IF NOT EXISTS merital_product_embeddings_vec_idx
  ON merital_product_embeddings
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 10);

-- ============================================================================
-- merital_conversations — per-chat state (history, active context, kill switch)
-- ============================================================================

CREATE TABLE IF NOT EXISTS merital_conversations (
  id               bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chat_id          text        NOT NULL UNIQUE,  -- GreenAPI chat JID or demo session ID
  channel          text        NOT NULL DEFAULT 'whatsapp',  -- 'whatsapp' | 'demo'
  customer_phone   text,
  customer_name    text,
  history          jsonb       NOT NULL DEFAULT '[]'::jsonb,
  active_context   jsonb       NOT NULL DEFAULT '{}'::jsonb,  -- flexible: active_product_sku, active_order_id, ...
  escalated_at     timestamptz,
  bot_silent_until timestamptz,                 -- cousin took over this chat → bot stays silent until this time
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS merital_conversations_chat_id_idx ON merital_conversations (chat_id);

-- ============================================================================
-- merital_messages — individual messages (audit log, debugging, analytics)
-- ============================================================================

CREATE TABLE IF NOT EXISTS merital_messages (
  id              bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id bigint      NOT NULL REFERENCES merital_conversations(id) ON DELETE CASCADE,
  direction       text        NOT NULL,  -- 'incoming' | 'outgoing_bot' | 'outgoing_human'
  content         text        NOT NULL,
  metadata        jsonb       NOT NULL DEFAULT '{}'::jsonb,  -- capability used, retrieved products, scores, llm model, cost
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS merital_messages_conversation_id_idx ON merital_messages (conversation_id);
CREATE INDEX IF NOT EXISTS merital_messages_created_at_idx      ON merital_messages (created_at DESC);

-- ============================================================================
-- merital_escalations — escalation log for analytics and tuning
-- ============================================================================

CREATE TABLE IF NOT EXISTS merital_escalations (
  id               bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id  bigint      NOT NULL REFERENCES merital_conversations(id) ON DELETE CASCADE,
  chat_id          text        NOT NULL,
  reason           text        NOT NULL,  -- 'order_status' | 'return' | 'complaint' | 'low_confidence' | 'human_keyword' | 'out_of_scope' | ...
  customer_message text        NOT NULL,
  resolved         boolean     NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS merital_escalations_reason_idx          ON merital_escalations (reason);
CREATE INDEX IF NOT EXISTS merital_escalations_conversation_id_idx ON merital_escalations (conversation_id);

-- ============================================================================
-- RLS: enable but add no permissive policies
-- Only service_role (backend) can read/write. No public/anon access by design.
-- ============================================================================

ALTER TABLE merital_products            ENABLE ROW LEVEL SECURITY;
ALTER TABLE merital_product_embeddings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE merital_conversations       ENABLE ROW LEVEL SECURITY;
ALTER TABLE merital_messages            ENABLE ROW LEVEL SECURITY;
ALTER TABLE merital_escalations         ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- updated_at auto-update trigger
-- ============================================================================

CREATE OR REPLACE FUNCTION merital_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS merital_products_set_updated_at ON merital_products;
CREATE TRIGGER merital_products_set_updated_at
  BEFORE UPDATE ON merital_products
  FOR EACH ROW EXECUTE FUNCTION merital_set_updated_at();

DROP TRIGGER IF EXISTS merital_conversations_set_updated_at ON merital_conversations;
CREATE TRIGGER merital_conversations_set_updated_at
  BEFORE UPDATE ON merital_conversations
  FOR EACH ROW EXECUTE FUNCTION merital_set_updated_at();
