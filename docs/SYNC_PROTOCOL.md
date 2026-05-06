# Sync Protocol (Prototipo)

## Entidades sincronizadas
- `todos`
- `notes`
- `note_folders`
- `expenses`
- `medicines`
- `attachments` (blobs)

## Estrategia
1. UI escribe primero en IndexedDB.
2. Cada mutacion crea operacion en `sync_queue` con `op_id` unico.
3. Sync push procesa cola:
   - idempotencia: tabla `sync_operations_dedupe`
   - reconciliacion: Last Write Wins por `client_updated_at`
4. Sync pull incremental por `updated_at`.
5. Cambios remotos se aplican a IndexedDB con `skipSyncQueue=true` para evitar loops.

## Reintentos y resiliencia
- Reintento lineal: `attempt * VITE_SYNC_LINEAR_RETRY_MS`.
- Max intentos: `VITE_SYNC_MAX_RETRIES` (default 5).
- Estado final tras max intentos: `dead_letter`.

## Limites del prototipo
- Notas maximas por usuario temporal: 15.
- Adjuntos maximos por usuario temporal: 15.
- Tamano maximo adjunto: 20 MB.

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
