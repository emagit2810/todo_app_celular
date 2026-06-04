import * as db from './db';
import { Expense, Medicine, NoteDoc, NoteFolder, Todo } from '../types';

const STATIC_SEED_URL = '/neon_seed.json';
const STATIC_SEED_META_KEY = 'static_neon_seed_version';

type SeedStores = {
  todos?: Todo[];
  notes?: NoteDoc[];
  note_folders?: NoteFolder[];
  medicines?: Medicine[];
  expenses?: Expense[];
};

type StaticSeedPayload = {
  version?: string;
  stores?: SeedStores;
};

const putSeedRecords = async (storeName: keyof SeedStores, records: Array<Record<string, unknown>> = []) => {
  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id) continue;
    await db.putItem(storeName as any, record as any, { skipSyncQueue: true });
  }
};

export const applyStaticSeedIfNeeded = async () => {
  try {
    const response = await fetch(STATIC_SEED_URL, { cache: 'no-store' });
    if (!response.ok) return false;

    const seed = (await response.json()) as StaticSeedPayload;
    const version = seed.version?.trim();
    if (!version || !seed.stores) return false;

    const appliedVersion = await db.getSyncMeta(STATIC_SEED_META_KEY);
    if (appliedVersion === version) return false;

    await putSeedRecords('note_folders', seed.stores.note_folders as any);
    await putSeedRecords('todos', seed.stores.todos as any);
    await putSeedRecords('notes', seed.stores.notes as any);
    await putSeedRecords('medicines', seed.stores.medicines as any);
    await putSeedRecords('expenses', seed.stores.expenses as any);
    await db.setSyncMeta(STATIC_SEED_META_KEY, version);

    return true;
  } catch (error) {
    console.warn('No se pudo aplicar seed local de Neon.', error);
    return false;
  }
};
