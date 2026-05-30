# Todo Mobile Prototype (Aislado)

Ubicacion: `C:\Users\Lenovo\OneDrive\Desktop\chatbot\todo_app1\todo-mobile`

## Objetivo
- Prototipo aislado para sincronizacion entre web y celular sin romper la web estable.
- Fuente de verdad en Neon/Postgres.
- Cola offline local + reintento lineal + reconciliacion Last Write Wins (LWW).

## Arquitectura fase 1
React/PWA
-> FastAPI backend (`/v1/sync/*`)
-> Neon/Postgres

## Estado local por navegador
- Cada navegador tiene memoria local (IndexedDB + localStorage).
- Fase 1 usa token temporal de backend (`VITE_SYNC_AUTH_TOKEN`).
- Fase 2 debe reemplazar ese token visible por login Google/Gmail y Google ID token.

## Fuente de verdad
- `sync_items` en Neon guarda tareas, notas recientes, carpetas, gastos y medicinas.
- `sync_operations_dedupe` evita aplicar operaciones duplicadas por `op_id`.
- Adjuntos/imagenes no se guardan como base64 en Postgres durante fase 1; deben ir a R2/S3.

## Sincronizacion incremental
```sql
SELECT *
FROM sync_items
WHERE user_token = $1
  AND updated_at > $lastSync
ORDER BY updated_at ASC;
```

## SLA objetivo
- Intervalo default: 30s (`VITE_SYNC_INTERVAL_MS=30000`).

## Reglas actuales
- Notas: solo creadas o editadas en los ultimos 92 dias (`VITE_NOTE_SYNC_WINDOW_DAYS` / `TODO_SYNC_NOTE_WINDOW_DAYS`).
- Conflictos: Last Write Wins por `client_updated_at`.

## Metricas expuestas
- `queue_size`
- `sync_errors`
- `sync_latency`

Visibles en:
- Panel de servicio de la UI
- Consola del navegador (`[sync:ok]`, `[sync:error]`, `[sync:failed]`)
