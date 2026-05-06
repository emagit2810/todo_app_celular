/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_GEMINI_API_KEY: string;
  readonly VITE_DATABASE_URL?: string;
  readonly VITE_SYNC_USER_TOKEN?: string;
  readonly VITE_SYNC_INTERVAL_MS?: string;
  readonly VITE_SYNC_MAX_RETRIES?: string;
  readonly VITE_SYNC_LINEAR_RETRY_MS?: string;
  readonly VITE_ENABLE_FASTAPI_INTEGRATION?: string;
  readonly VITE_FASTAPI_HEALTH_URL?: string;
  readonly VITE_N8N_HEALTH_URL?: string;
  readonly VITE_SERVICE_WAKE_INTERVAL_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
