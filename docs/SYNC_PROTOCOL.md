# Sync Protocol (Prototipo)

## Entidades sincronizadas
- `todos`
- `notes`
- `note_folders`
- `expenses`
- `medicines`

Adjuntos/imagenes quedan fuera del flujo base64 de Postgres en fase 1.

## Estrategia
1. UI escribe primero en IndexedDB.
2. Cada mutacion crea operacion en `sync_queue` con `op_id` unico.
3. Sync push procesa cola:
   - idempotencia: tabla `sync_operations_dedupe`
   - reconciliacion: Last Write Wins por `client_updated_at`
4. Sync pull incremental por `updated_at`.
5. Cambios remotos se aplican a IndexedDB con `skipSyncQueue=true` para evitar loops.
6. Notas se sincronizan solo si `createdAt` o `updatedAt` cae dentro de los ultimos 92 dias.

## Reintentos y resiliencia
- Reintento lineal: `attempt * VITE_SYNC_LINEAR_RETRY_MS`.
- Max intentos: `VITE_SYNC_MAX_RETRIES` (default 5).
- Estado final tras max intentos: `dead_letter`.

## Adjuntos e imagenes
- No guardar blobs en Postgres como base64.
- Usar R2/S3: el archivo va a object storage y Neon guarda metadata/URL/key.
- Columnas preparadas en Neon: `storage_provider`, `object_key`, `public_url`.
- Base64 infla el tamano aprox. 33%, encarece Postgres y hace mas lenta la sync.
- R2/S3 sirve archivos por objeto, escala mejor y no bloquea la DB principal.

## Forzar sync
- Boton `Sync ahora` en la UI.
- Trigger automatico cada 30s.
- Trigger en evento `online` del navegador.

## Observabilidad
- Consola: `[sync:ok]`, `[sync:error]`, `[sync:failed]`.
- Panel UI:
  - `queue_size`
  - `sync_errors`
  - `sync_latency`
  - `last_error`
