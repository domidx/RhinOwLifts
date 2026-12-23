import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb';
import { repairLog } from '../domain/repair';
import { withDefaults } from '../domain/settings';
import { metaKey, SETTINGS_ID, type EntityRef } from '../domain/sync';
import type { Plan, Settings, TrainingLog } from '../domain/types';
import type { Entity, SyncMeta, SyncOutcome, SyncStore } from './StorageProvider';

interface Schema extends DBSchema {
  plans: { key: string; value: Plan };
  logs: { key: string; value: TrainingLog };
  settings: { key: string; value: Settings };
  syncMeta: { key: string; value: SyncMeta };
  syncState: { key: string; value: unknown };
}

type Tx = IDBPTransaction<Schema, StoreNames<Schema>[], 'readwrite'>;
const STORES = ['plans', 'logs', 'settings', 'syncMeta'] as const;
const planRef = (id: string): EntityRef => ({ kind: 'plan', id });
const logRef = (id: string): EntityRef => ({ kind: 'log', id });
const settingsRef: EntityRef = { kind: 'settings', id: SETTINGS_ID };

export class LocalProvider implements SyncStore {
  private db: Promise<IDBPDatabase<Schema>> | undefined;
  private readonly local = new Set<() => void>();
  private readonly applied = new Set<() => void>();

  constructor(private readonly name = 'rhinowlifts') {}

  private open() {
    this.db ??= openDB<Schema>(this.name, 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('plans', { keyPath: 'id' });
          db.createObjectStore('logs', { keyPath: 'id' });
          db.createObjectStore('settings');
        }
        if (oldVersion < 2) {
          db.createObjectStore('syncMeta', { keyPath: 'key' });
          db.createObjectStore('syncState');
        }
      },
      // Let a newer version of the app in another tab upgrade the database.
      blocking: () => void this.close(),
      terminated: () => (this.db = undefined),
    }).catch((error: unknown) => {
      this.db = undefined;
      throw error;
    });
    return this.db;
  }

  async close() {
    const db = this.db;
    this.db = undefined;
    (await db)?.close();
  }

  onLocalChange(fn: () => void) {
    this.local.add(fn);
    return () => void this.local.delete(fn);
  }
  onRemoteApplied(fn: () => void) {
    this.applied.add(fn);
    return () => void this.applied.delete(fn);
  }
  private emit(set: Set<() => void>) {
    for (const fn of set) fn();
  }

  // --- Metadata, written in the same transaction as the data ---

  /** Marks an entity as changed here. */
  private async touch(tx: Tx, ref: EntityRef, patch: Partial<SyncMeta> = {}) {
    const store = tx.objectStore('syncMeta');
    const key = metaKey(ref);
    const have = await store.get(key);
    const next: SyncMeta = { ...have, key, kind: ref.kind, id: ref.id, dirty: true, rev: (have?.rev ?? 0) + 1 };
    if (!patch.deleted) {
      delete next.deleted;
      delete next.deletedAt;
    }
    await store.put({ ...next, ...patch });
  }

  private async write(
    fn: (tx: Tx) => Promise<void>,
  ): Promise<void> {
    const db = await this.open();
    const tx = db.transaction([...STORES], 'readwrite');
    await fn(tx);
    await tx.done;
    this.emit(this.local);
  }

  // --- Plans ---

  async listPlans() {
    return (await this.open()).getAll('plans');
  }
  async getPlan(id: string) {
    return (await this.open()).get('plans', id);
  }
  savePlan(plan: Plan) {
    return this.write(async (tx) => {
      await tx.objectStore('plans').put(plan);
      await this.touch(tx, planRef(plan.id));
    });
  }
  deletePlan(id: string) {
    return this.write(async (tx) => {
      if (!(await tx.objectStore('plans').get(id))) return;
      await tx.objectStore('plans').delete(id);
      await this.touch(tx, planRef(id), { deleted: true, deletedAt: new Date().toISOString() });
    });
  }

  // --- Logs ---

  async listLogs() {
    return (await (await this.open()).getAll('logs')).map(repairLog);
  }
  async getLog(id: string) {
    const log = await (await this.open()).get('logs', id);
    return log && repairLog(log);
  }
  saveLog(log: TrainingLog) {
    return this.write(async (tx) => {
      await tx.objectStore('logs').put(log);
      await this.touch(tx, logRef(log.id));
    });
  }
  updateLog(id: string, fn: (log: TrainingLog) => TrainingLog) {
    return this.write(async (tx) => {
      const log = await tx.objectStore('logs').get(id);
      if (!log) throw new Error('Log not found');
      // `fn` is synchronous: awaiting anything else here would close the transaction.
      await tx.objectStore('logs').put(fn(repairLog(log)));
      await this.touch(tx, logRef(id));
    });
  }
  deleteLog(id: string) {
    return this.write(async (tx) => {
      if (!(await tx.objectStore('logs').get(id))) return;
      await tx.objectStore('logs').delete(id);
      await this.touch(tx, logRef(id), { deleted: true, deletedAt: new Date().toISOString() });
    });
  }

  // --- Settings ---

  async getSettingsRaw() {
    return (await this.open()).get('settings', 'current');
  }
  async getSettings() {
    return withDefaults(await this.getSettingsRaw());
  }
  saveSettings(settings: Settings) {
    return this.write(async (tx) => {
      await tx.objectStore('settings').put(settings, 'current');
      await this.touch(tx, settingsRef);
    });
  }

  // --- Sync ---

  async listMeta() {
    return (await this.open()).getAll('syncMeta');
  }
  async getMeta(ref: EntityRef) {
    return (await this.open()).get('syncMeta', metaKey(ref));
  }

  async syncUpdate(
    ref: EntityRef,
    remote: { fileId: string; modifiedTime: string } | undefined,
    fn: (local: Entity | undefined, meta: SyncMeta | undefined) => SyncOutcome,
  ): Promise<SyncMeta | undefined> {
    const db = await this.open();
    const tx = db.transaction([...STORES], 'readwrite');
    const key = metaKey(ref);
    const metas = tx.objectStore('syncMeta');
    const meta = await metas.get(key);
    const local: Entity | undefined =
      ref.kind === 'plan'
        ? await tx.objectStore('plans').get(ref.id)
        : ref.kind === 'log'
          ? await tx.objectStore('logs').get(ref.id)
          : await tx.objectStore('settings').get('current');

    const outcome = fn(local, meta);
    const result = outcome.entity;
    if (result === 'delete') {
      if (ref.kind === 'plan') await tx.objectStore('plans').delete(ref.id);
      else if (ref.kind === 'log') await tx.objectStore('logs').delete(ref.id);
      else await tx.objectStore('settings').delete('current');
    } else if (result) {
      if (ref.kind === 'plan') await tx.objectStore('plans').put(result as Plan);
      else if (ref.kind === 'log') await tx.objectStore('logs').put(result as TrainingLog);
      else await tx.objectStore('settings').put(result as Settings, 'current');
    }
    for (const copy of outcome.extraPlans ?? []) {
      await tx.objectStore('plans').put(copy);
      await metas.put({ key: metaKey(planRef(copy.id)), kind: 'plan', id: copy.id, dirty: true, rev: 1 });
    }

    const changedHere = outcome.dirty;
    const next: SyncMeta = {
      key,
      kind: ref.kind,
      id: ref.id,
      dirty: outcome.dirty,
      rev: (meta?.rev ?? 0) + (changedHere ? 1 : 0),
      ...(remote ? { remoteFileId: remote.fileId, remoteModifiedTime: remote.modifiedTime } : meta?.remoteFileId ? { remoteFileId: meta.remoteFileId, ...(meta.remoteModifiedTime ? { remoteModifiedTime: meta.remoteModifiedTime } : {}) } : {}),
      ...(result === 'delete' ? { deleted: true, deletedAt: outcome.deletedAt ?? meta?.deletedAt ?? new Date().toISOString() } : {}),
    };
    await metas.put(next);
    await tx.done;
    if (result !== undefined || outcome.extraPlans?.length) this.emit(this.applied);
    return next;
  }

  async markSynced(ref: EntityRef, remote: { fileId: string; modifiedTime: string }, ifRev: number) {
    const db = await this.open();
    const tx = db.transaction('syncMeta', 'readwrite');
    const key = metaKey(ref);
    const meta = await tx.store.get(key);
    if (meta) {
      await tx.store.put({ ...meta, remoteFileId: remote.fileId, remoteModifiedTime: remote.modifiedTime, dirty: meta.rev !== ifRev });
    }
    await tx.done;
  }

  async dropMeta(ref: EntityRef) {
    await (await this.open()).delete('syncMeta', metaKey(ref));
  }

  async getState<T>(key: string) {
    return (await (await this.open()).get('syncState', key)) as T | undefined;
  }
  async setState(key: string, value: unknown) {
    await (await this.open()).put('syncState', value, key);
  }

  async clearSyncData() {
    const db = await this.open();
    const tx = db.transaction(['syncMeta', 'syncState'], 'readwrite');
    await Promise.all([tx.objectStore('syncMeta').clear(), tx.objectStore('syncState').clear()]);
    await tx.done;
  }

  async clearAll() {
    const db = await this.open();
    const tx = db.transaction(['plans', 'logs', 'settings', 'syncMeta', 'syncState'], 'readwrite');
    await Promise.all(['plans', 'logs', 'settings', 'syncMeta', 'syncState'].map((s) => tx.objectStore(s as 'plans').clear()));
    await tx.done;
    this.emit(this.applied);
  }
}
