import sql, { isRemoteDatabaseConfigured } from '../src/lib/db';
import * as localDb from './db';
import { SyncQueueItem, SyncStatsSnapshot, SyncStoreName } from '../types';

const SYNC_USER_STORAGE_KEY = 'todo_mobile_sync_user_token';
const LAST_SYNC_META_KEY = 'remote_last_sync_at';
const LAST_ATTACHMENT_SYNC_META_KEY = 'remote_last_attachment_sync_at';
const BOOTSTRAP_META_KEY = 'remote_bootstrap_v1_done';

const DEFAULT_SYNC_INTERVAL_MS = 30_000;
const DEFAULT_MAX_RETRIES = 5;
const DEFAULT_LINEAR_RETRY_MS = 10_000;

const MAX_ATTACHMENT_SIZE_BYTES = 20 * 1024 * 1024;
const MAX_ATTACHMENTS_PER_USER = 15;
const MAX_NOTES_PER_USER = 15;

const parsePositiveInt = (raw: string | undefined, fallback: number) => {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.round(parsed);
};

export const SYNC_INTERVAL_MS = parsePositiveInt(import.meta.env.VITE_SYNC_INTERVAL_MS, DEFAULT_SYNC_INTERVAL_MS);
const SYNC_MAX_RETRIES = parsePositiveInt(import.meta.env.VITE_SYNC_MAX_RETRIES, DEFAULT_MAX_RETRIES);
const SYNC_LINEAR_RETRY_MS = parsePositiveInt(import.meta.env.VITE_SYNC_LINEAR_RETRY_MS, DEFAULT_LINEAR_RETRY_MS);

const storeToEntityType: Record<SyncStoreName, string> = {
  todos: 'task',
  notes: 'note',
  note_folders: 'note_folder',
  expenses: 'expense',
  medicines: 'medicine',
  attachments: 'attachment',
};

const entityTypeToStore = (entityType: string): SyncStoreName | null => {
  if (entityType === 'task') return 'todos';
  if (entityType === 'note') return 'notes';
  if (entityType === 'note_folder') return 'note_folders';
  if (entityType === 'expense') return 'expenses';
  if (entityType === 'medicine') return 'medicines';
  return null;
};

let schemaReady = false;

const syncStats: SyncStatsSnapshot = {
  queueSize: 0,
  syncErrors: 0,
  lastSyncLatencyMs: null,
  lastSyncAt: null,
  lastError: null,
};

const toErrorMessage = (error: unknown) => {
  if (error instanceof Error && error.message) return error.message;
  return 'unknown_sync_error';
};

const shouldUseProvidedToken = () => {
  const token = import.meta.env.VITE_SYNC_USER_TOKEN;
  return !!token && token.trim().length > 0;
};

export const getSyncUserToken = () => {
  if (typeof window === 'undefined') {
    return 'server-runtime';
  }

  if (shouldUseProvidedToken()) {
    return import.meta.env.VITE_SYNC_USER_TOKEN!.trim();
  }

  const params = new URLSearchParams(window.location.search);
  const tokenFromQuery = params.get('u')?.trim();
  if (tokenFromQuery) {
    window.localStorage.setItem(SYNC_USER_STORAGE_KEY, tokenFromQuery);
    return tokenFromQuery;
  }

  const existing = window.localStorage.getItem(SYNC_USER_STORAGE_KEY)?.trim();
  if (existing) return existing;

  const generated = `tmp_${crypto.randomUUID()}`;
  window.localStorage.setItem(SYNC_USER_STORAGE_KEY, generated);
  return generated;
};

const updateStats = (patch: Partial<SyncStatsSnapshot>) => {
  Object.assign(syncStats, patch);
};

const markSyncError = (error: unknown) => {
  const message = toErrorMessage(error);
  updateStats({
    syncErrors: syncStats.syncErrors + 1,
    lastError: message,
  });
  console.error('[sync:error]', message, error);
};

const clearSyncError = () => {
  updateStats({ lastError: null });
};

export const getSyncStatsSnapshot = (): SyncStatsSnapshot => {
  return { ...syncStats };
};

const ensureRemoteSchema = async () => {
  if (schemaReady) return;

  await sql`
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
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_sync_items_user_updated
    ON sync_items (user_token, updated_at)
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS sync_operations_dedupe (
      user_token TEXT NOT NULL,
      op_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_token, op_id)
    )
  `;

  await sql`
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
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_sync_attachments_user_updated
    ON sync_attachments (user_token, updated_at)
  `;

  schemaReady = true;
};

const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const fromBase64 = (base64: string) => {
  const binary = atob(base64);
  const output = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    output[i] = binary.charCodeAt(i);
  }
  return output;
};

const resolveClientUpdatedAt = (item: Record<string, any>) => {
  if (typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)) return item.updatedAt;
  if (typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)) return item.createdAt;
  if (typeof item.date === 'number' && Number.isFinite(item.date)) return item.date;
  if (typeof item.lastUpdated === 'number' && Number.isFinite(item.lastUpdated)) return item.lastUpdated;
  return Date.now();
};

const enqueueBootstrapSnapshotIfNeeded = async () => {
  const alreadyBootstrapped = await localDb.getSyncMeta(BOOTSTRAP_META_KEY);
  if (alreadyBootstrapped === '1') return;

  const now = Date.now();
  const syncStores: Array<Exclude<SyncStoreName, 'attachments'>> = [
    'todos',
    'notes',
    'note_folders',
    'expenses',
    'medicines',
  ];

  for (const storeName of syncStores) {
    const records = await localDb.getAll(storeName as any);
    for (const record of records as Array<Record<string, any>>) {
      const entityId = String(record.id || '');
      if (!entityId) continue;
      await localDb.putSyncQueueItem({
        id: crypto.randomUUID(),
        opId: crypto.randomUUID(),
        storeName,
        entityId,
        action: 'upsert',
        payload: record,
        clientUpdatedAt: resolveClientUpdatedAt(record),
        createdAt: now,
        attempts: 0,
        nextRetryAt: now,
        status: 'pending',
      });
    }
  }

  const attachments = await localDb.getAll('attachments');
  for (const attachment of attachments as Array<{ id: string; blob: Blob; createdAt: number }>) {
    if (!attachment?.id) continue;
    await localDb.putSyncQueueItem({
      id: crypto.randomUUID(),
      opId: crypto.randomUUID(),
      storeName: 'attachments',
      entityId: attachment.id,
      action: 'upsert',
      payload: {
        id: attachment.id,
        size: attachment.blob?.size || 0,
        type: attachment.blob?.type || 'application/octet-stream',
      },
      clientUpdatedAt: attachment.createdAt || now,
      createdAt: now,
      attempts: 0,
      nextRetryAt: now,
      status: 'pending',
    });
  }

  await localDb.setSyncMeta(BOOTSTRAP_META_KEY, '1');
};

const wasOperationAlreadyApplied = async (
  userToken: string,
  operation: SyncQueueItem,
  entityType: string
) => {
  const inserted = await sql`
    INSERT INTO sync_operations_dedupe (user_token, op_id, entity_type, entity_id, action)
    VALUES (${userToken}, ${operation.opId}, ${entityType}, ${operation.entityId}, ${operation.action})
    ON CONFLICT (user_token, op_id) DO NOTHING
    RETURNING op_id
  `;

  return inserted.length === 0;
};

const enforceNotesLimitIfNeeded = async (userToken: string, operation: SyncQueueItem, entityType: string) => {
  if (entityType !== 'note' || operation.action !== 'upsert') return;

  const existing = await sql`
    SELECT entity_id
    FROM sync_items
    WHERE user_token = ${userToken}
      AND entity_type = 'note'
      AND entity_id = ${operation.entityId}
    LIMIT 1
  `;

  if (existing.length > 0) return;

  const countRows = await sql`
    SELECT COUNT(*)::int AS count
    FROM sync_items
    WHERE user_token = ${userToken}
      AND entity_type = 'note'
      AND deleted = FALSE
  `;

  const count = Number(countRows[0]?.count || 0);
  if (count >= MAX_NOTES_PER_USER) {
    throw new Error(`notes_limit_reached_${MAX_NOTES_PER_USER}`);
  }
};

const pushEntityOperation = async (userToken: string, operation: SyncQueueItem) => {
  const entityType = storeToEntityType[operation.storeName];

  const alreadyApplied = await wasOperationAlreadyApplied(userToken, operation, entityType);
  if (alreadyApplied) return;

  if (operation.action === 'delete') {
    await sql`
      INSERT INTO sync_items (user_token, entity_type, entity_id, data, deleted, client_updated_at, updated_at, version)
      VALUES (${userToken}, ${entityType}, ${operation.entityId}, ${JSON.stringify({})}::jsonb, TRUE, ${operation.clientUpdatedAt}, NOW(), 1)
      ON CONFLICT (user_token, entity_type, entity_id)
      DO UPDATE SET
        data = EXCLUDED.data,
        deleted = TRUE,
        client_updated_at = EXCLUDED.client_updated_at,
        updated_at = NOW(),
        version = sync_items.version + 1
      WHERE sync_items.client_updated_at <= EXCLUDED.client_updated_at
    `;
    return;
  }

  await enforceNotesLimitIfNeeded(userToken, operation, entityType);

  const payload = {
    ...(operation.payload || {}),
    id: operation.entityId,
  };

  await sql`
    INSERT INTO sync_items (user_token, entity_type, entity_id, data, deleted, client_updated_at, updated_at, version)
    VALUES (${userToken}, ${entityType}, ${operation.entityId}, ${JSON.stringify(payload)}::jsonb, FALSE, ${operation.clientUpdatedAt}, NOW(), 1)
    ON CONFLICT (user_token, entity_type, entity_id)
    DO UPDATE SET
      data = EXCLUDED.data,
      deleted = FALSE,
      client_updated_at = EXCLUDED.client_updated_at,
      updated_at = NOW(),
      version = sync_items.version + 1
    WHERE sync_items.client_updated_at <= EXCLUDED.client_updated_at
  `;
};

const enforceAttachmentLimitIfNeeded = async (userToken: string, attachmentId: string) => {
  const existing = await sql`
    SELECT attachment_id
    FROM sync_attachments
    WHERE user_token = ${userToken}
      AND attachment_id = ${attachmentId}
    LIMIT 1
  `;

  if (existing.length > 0) return;

  const countRows = await sql`
    SELECT COUNT(*)::int AS count
    FROM sync_attachments
    WHERE user_token = ${userToken}
      AND deleted = FALSE
  `;

  const count = Number(countRows[0]?.count || 0);
  if (count >= MAX_ATTACHMENTS_PER_USER) {
    throw new Error(`attachments_limit_reached_${MAX_ATTACHMENTS_PER_USER}`);
  }
};

const pushAttachmentOperation = async (userToken: string, operation: SyncQueueItem) => {
  const entityType = storeToEntityType[operation.storeName];

  const alreadyApplied = await wasOperationAlreadyApplied(userToken, operation, entityType);
  if (alreadyApplied) return;

  if (operation.action === 'delete') {
    await sql`
      INSERT INTO sync_attachments (
        user_token,
        attachment_id,
        entity_type,
        entity_id,
        mime_type,
        size_bytes,
        data_base64,
        deleted,
        client_updated_at,
        updated_at
      )
      VALUES (
        ${userToken},
        ${operation.entityId},
        ${operation.payload?.entityType || null},
        ${operation.payload?.entityId || null},
        ${operation.payload?.type || 'application/octet-stream'},
        ${Number(operation.payload?.size || 0)},
        NULL,
        TRUE,
        ${operation.clientUpdatedAt},
        NOW()
      )
      ON CONFLICT (user_token, attachment_id)
      DO UPDATE SET
        deleted = TRUE,
        data_base64 = NULL,
        client_updated_at = EXCLUDED.client_updated_at,
        updated_at = NOW()
      WHERE sync_attachments.client_updated_at <= EXCLUDED.client_updated_at
    `;
    return;
  }

  await enforceAttachmentLimitIfNeeded(userToken, operation.entityId);

  const blob = await localDb.getAttachmentBlob(operation.entityId);
  if (!blob) {
    throw new Error('attachment_blob_not_found');
  }

  if (blob.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new Error(`attachment_too_large_${MAX_ATTACHMENT_SIZE_BYTES}`);
  }

  const buffer = await blob.arrayBuffer();
  const base64Payload = toBase64(new Uint8Array(buffer));
  const payloadMime = operation.payload?.type || blob.type || 'application/octet-stream';
  const payloadName = operation.payload?.name || operation.entityId;

  await sql`
    INSERT INTO sync_attachments (
      user_token,
      attachment_id,
      entity_type,
      entity_id,
      file_name,
      mime_type,
      size_bytes,
      data_base64,
      deleted,
      client_updated_at,
      updated_at
    )
    VALUES (
      ${userToken},
      ${operation.entityId},
      ${operation.payload?.entityType || null},
      ${operation.payload?.entityId || null},
      ${payloadName},
      ${payloadMime},
      ${blob.size},
      ${base64Payload},
      FALSE,
      ${operation.clientUpdatedAt},
      NOW()
    )
    ON CONFLICT (user_token, attachment_id)
    DO UPDATE SET
      entity_type = EXCLUDED.entity_type,
      entity_id = EXCLUDED.entity_id,
      file_name = EXCLUDED.file_name,
      mime_type = EXCLUDED.mime_type,
      size_bytes = EXCLUDED.size_bytes,
      data_base64 = EXCLUDED.data_base64,
      deleted = FALSE,
      client_updated_at = EXCLUDED.client_updated_at,
      updated_at = NOW()
    WHERE sync_attachments.client_updated_at <= EXCLUDED.client_updated_at
  `;
};

const pushOperation = async (userToken: string, operation: SyncQueueItem) => {
  if (operation.storeName === 'attachments') {
    await pushAttachmentOperation(userToken, operation);
    return;
  }

  await pushEntityOperation(userToken, operation);
};

const pullEntitiesIncremental = async (userToken: string): Promise<Set<SyncStoreName>> => {
  const changedStores = new Set<SyncStoreName>();
  const lastSyncAt = (await localDb.getSyncMeta(LAST_SYNC_META_KEY)) || new Date(0).toISOString();

  const rows = await sql`
    SELECT
      entity_type,
      entity_id,
      data,
      deleted,
      updated_at
    FROM sync_items
    WHERE user_token = ${userToken}
      AND updated_at > ${lastSyncAt}::timestamptz
    ORDER BY updated_at ASC
    LIMIT 2000
  `;

  let maxUpdatedAt = lastSyncAt;

  for (const row of rows) {
    const storeName = entityTypeToStore(String(row.entity_type));
    if (!storeName) continue;

    const entityId = String(row.entity_id);
    const deleted = Boolean(row.deleted);

    if (deleted) {
      await localDb.deleteItem(storeName, entityId, { skipSyncQueue: true });
    } else {
      const payload = (row.data || {}) as Record<string, any>;
      payload.id = payload.id || entityId;
      await localDb.putItem(storeName, payload as any, { skipSyncQueue: true });
    }

    changedStores.add(storeName);

    const rowIso = new Date(row.updated_at as string).toISOString();
    if (rowIso > maxUpdatedAt) {
      maxUpdatedAt = rowIso;
    }
  }

  if (rows.length > 0) {
    await localDb.setSyncMeta(LAST_SYNC_META_KEY, maxUpdatedAt);
  }

  return changedStores;
};

const pullAttachmentsIncremental = async (): Promise<boolean> => {
  const userToken = getSyncUserToken();
  const lastSyncAt = (await localDb.getSyncMeta(LAST_ATTACHMENT_SYNC_META_KEY)) || new Date(0).toISOString();

  const rows = await sql`
    SELECT
      attachment_id,
      mime_type,
      data_base64,
      deleted,
      updated_at
    FROM sync_attachments
    WHERE user_token = ${userToken}
      AND updated_at > ${lastSyncAt}::timestamptz
    ORDER BY updated_at ASC
    LIMIT 500
  `;

  let changed = false;
  let maxUpdatedAt = lastSyncAt;

  for (const row of rows) {
    const attachmentId = String(row.attachment_id);
    const deleted = Boolean(row.deleted);

    if (deleted) {
      await localDb.deleteAttachmentBlob(attachmentId, { skipSyncQueue: true });
      changed = true;
    } else {
      const base64Payload = String(row.data_base64 || '');
      if (!base64Payload) continue;
      const mimeType = String(row.mime_type || 'application/octet-stream');
      const bytes = fromBase64(base64Payload);
      const blob = new Blob([bytes], { type: mimeType });
      await localDb.putAttachmentBlob(attachmentId, blob, { skipSyncQueue: true });
      changed = true;
    }

    const rowIso = new Date(row.updated_at as string).toISOString();
    if (rowIso > maxUpdatedAt) {
      maxUpdatedAt = rowIso;
    }
  }

  if (rows.length > 0) {
    await localDb.setSyncMeta(LAST_ATTACHMENT_SYNC_META_KEY, maxUpdatedAt);
  }

  return changed;
};

const processQueue = async (userToken: string) => {
  const queueItems = await localDb.listPendingSyncQueue();
  updateStats({ queueSize: queueItems.length });

  const now = Date.now();
  for (const queueItem of queueItems) {
    if (queueItem.nextRetryAt > now) continue;

    try {
      await pushOperation(userToken, queueItem);
      await localDb.deleteSyncQueueItem(queueItem.id);
    } catch (error) {
      markSyncError(error);
      const attempts = queueItem.attempts + 1;
      const status = attempts >= SYNC_MAX_RETRIES ? 'dead_letter' : 'failed';
      const retryAt = now + attempts * SYNC_LINEAR_RETRY_MS;
      await localDb.putSyncQueueItem({
        ...queueItem,
        attempts,
        status,
        nextRetryAt: retryAt,
        lastError: toErrorMessage(error),
      });
    }
  }

  const pendingAfter = await localDb.listPendingSyncQueue();
  updateStats({ queueSize: pendingAfter.length });
};

export const forceSyncNow = async (reason: string = 'manual') => {
  const startedAt = Date.now();
  const changedStores = new Set<SyncStoreName>();

  try {
    if (!isRemoteDatabaseConfigured) {
      updateStats({
        queueSize: 0,
        lastSyncLatencyMs: Date.now() - startedAt,
        lastSyncAt: Date.now(),
        lastError: 'remote_sync_disabled',
      });
      console.info('[sync:disabled]', { reason, missing: 'VITE_DATABASE_URL' });
      return { changedStores, stats: getSyncStatsSnapshot() };
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      updateStats({
        lastSyncLatencyMs: Date.now() - startedAt,
        lastSyncAt: Date.now(),
        lastError: 'offline',
      });
      return { changedStores, stats: getSyncStatsSnapshot() };
    }

    await ensureRemoteSchema();
    const userToken = getSyncUserToken();

    await enqueueBootstrapSnapshotIfNeeded();
    await processQueue(userToken);

    const changedEntities = await pullEntitiesIncremental(userToken);
    changedEntities.forEach((storeName) => changedStores.add(storeName));

    const attachmentChanged = await pullAttachmentsIncremental();
    if (attachmentChanged) {
      changedStores.add('attachments');
    }

    clearSyncError();
    updateStats({
      lastSyncLatencyMs: Date.now() - startedAt,
      lastSyncAt: Date.now(),
    });

    console.info('[sync:ok]', {
      reason,
      changedStores: Array.from(changedStores.values()),
      queueSize: syncStats.queueSize,
      latencyMs: syncStats.lastSyncLatencyMs,
    });

    return { changedStores, stats: getSyncStatsSnapshot() };
  } catch (error) {
    markSyncError(error);
    updateStats({
      lastSyncLatencyMs: Date.now() - startedAt,
      lastSyncAt: Date.now(),
    });

    console.error('[sync:failed]', { reason, error });
    return { changedStores, stats: getSyncStatsSnapshot() };
  }
};
