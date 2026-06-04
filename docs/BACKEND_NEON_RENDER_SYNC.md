# Backend + Neon sync setup

## Neon

Create a Neon project/database named `todo_db_fuente`. In Neon SQL Editor, run:

```sql
CREATE TABLE IF NOT EXISTS app_users (
  user_token TEXT PRIMARY KEY,
  email TEXT,
  name TEXT,
  provider TEXT NOT NULL DEFAULT 'google',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_app_users_email
  ON app_users (LOWER(email))
  WHERE email IS NOT NULL;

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
  storage_provider TEXT,
  object_key TEXT,
  public_url TEXT,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  client_updated_at BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_token, attachment_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_attachments_user_updated
  ON sync_attachments (user_token, updated_at);
```

## Render backend env

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST/neondb?sslmode=require&channel_binding=require
API_BEARER_TOKEN=replace_with_long_random_token
TODO_SYNC_DEFAULT_USER_TOKEN=emmanuel_main
TODO_SYNC_DEFAULT_EMAIL=your_gmail@gmail.com
TODO_SYNC_ALLOWED_EMAILS=your_gmail@gmail.com
TODO_SYNC_NOTE_WINDOW_DAYS=92
TODO_SYNC_HTTP_TIMEOUT_SEC=8
```

Optional R2/S3 object storage env for phase 2 attachments/images:

```env
S3_ENDPOINT_URL=https://ACCOUNT_ID.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID=replace_with_r2_access_key
S3_SECRET_ACCESS_KEY=replace_with_r2_secret_key
S3_BUCKET=todo-app-files
S3_PUBLIC_BASE_URL=https://files.your-domain.com
```

Phase 2 Gmail auth:

```env
GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
```

Use the same OAuth web client in both frontends:

```env
VITE_GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
```

Register the HTTPS origins of the web app and PWA in Google Cloud. FastAPI
validates the returned Google ID token and reuses the imported account when the
verified Gmail matches.

## Render frontend env

Use these in both `todo-finalboss` web and the PWA/mobile frontend:

```env
VITE_SYNC_API_URL=https://fast-api-v-r6s0.onrender.com
VITE_SYNC_AUTH_TOKEN=replace_with_same_value_as_API_BEARER_TOKEN
VITE_SYNC_INTERVAL_MS=30000
VITE_SYNC_MAX_RETRIES=5
VITE_SYNC_LINEAR_RETRY_MS=10000
VITE_SYNC_HTTP_TIMEOUT_MS=12000
VITE_NOTE_SYNC_WINDOW_DAYS=92
```

`VITE_SYNC_AUTH_TOKEN` is only for phase 1. It is visible in the browser bundle. Phase 2 should replace it with Google login and a Google ID token sent to the backend.
Never add `VITE_DATABASE_URL`: the browser must not connect directly to Neon.
The supported path is `web/PWA -> FastAPI -> Neon`.

## Data rules

- Sync entities: tasks, expenses, medicines, note folders, notes.
- Notes sync only when `updatedAt` or `createdAt` is inside the last 92 days.
- Conflict rule: Last Write Wins by `client_updated_at`.
- Attachment/image blobs are not synced as base64 in phase 1. Use R2/S3 object storage for files/images.
