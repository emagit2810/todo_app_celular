# Todo Mobile Prototype (Aislado)

Ubicacion: `C:\Users\Lenovo\OneDrive\Desktop\chatbot\todo_app1\todo-mobile`

## Objetivo
- Prototipo aislado para sincronizacion entre web y celular sin romper la web estable.
- Fuente de verdad en Neon/Postgres.
- Cola offline local + reintento lineal + reconciliacion Last Write Wins (LWW).

## Arquitectura
React
?
Neon driver (`@neondatabase/serverless`)
?
Postgres (Neon)

## Estado local por navegador
- Cada navegador tiene memoria local (IndexedDB + localStorage).
- El token temporal de usuario esta en `localStorage` (`todo_mobile_sync_user_token`).
- Para compartir estado entre dispositivos en el prototipo, usar el mismo token (`VITE_SYNC_USER_TOKEN` o `?u=TOKEN`).

## Fuente de verdad
- `sync_items` en Neon guarda tareas, notas, carpetas, gastos y medicinas.
- `sync_attachments` guarda blobs base64 de adjuntos.
- `sync_operations_dedupe` evita aplicar operaciones duplicadas por `op_id`.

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

## Metricas expuestas
- `queue_size`
- `sync_errors`
- `sync_latency`

Visibles en:
- Panel de servicio de la UI
- Consola del navegador (`[sync:ok]`, `[sync:error]`, `[sync:failed]`)
