-- Neon/Postgres schema for todo-mobile prototype

CREATE TABLE IF NOT EXISTS sync_items (
  user_token TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  client_updated_at BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version BIGINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_token, entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_items_user_updated
  ON sync_items (user_token, updated_at);

CREATE TABLE IF NOT EXISTS sync_operations_dedupe (
  user_token TEXT NOT NULL,
  op_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_token, op_id)
);

CREATE TABLE IF NOT EXISTS sync_attachments (
  user_token TEXT NOT NULL,
  attachment_id TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  file_name TEXT,
  mime_type TEXT,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  data_base64 TEXT,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  client_updated_at BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_token, attachment_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_attachments_user_updated
  ON sync_attachments (user_token, updated_at);
