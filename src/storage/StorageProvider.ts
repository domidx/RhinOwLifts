import type { EntityKind, EntityRef } from '../domain/sync';
import type { Plan, Settings, TrainingLog } from '../domain/types';

export interface StorageProvider {
  listPlans(): Promise<Plan[]>;
  getPlan(id: string): Promise<Plan | undefined>;
  savePlan(plan: Plan): Promise<void>;
  deletePlan(id: string): Promise<void>;
  listLogs(): Promise<TrainingLog[]>;
  getLog(id: string): Promise<TrainingLog | undefined>;
  saveLog(log: TrainingLog): Promise<void>;
  /** Reads, changes and writes a log in one transaction, so a sync merge cannot be overwritten. */
  updateLog(id: string, fn: (log: TrainingLog) => TrainingLog): Promise<void>;
  deleteLog(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
}

export type Entity = Plan | TrainingLog | Settings;

/** What sync remembers about one entity. */
export interface SyncMeta {
  key: string;
  kind: EntityKind;
  id: string;
  remoteFileId?: string;
  /** The file's `modifiedTime` when it was last read or written. */
  remoteModifiedTime?: string;
  /** Changed here since the last sync. */
  dirty: boolean;
  /** Raised on every local change, so that a push can tell whether anything changed while it ran. */
  rev: number;
  /** No local data: it was deleted here (and `dirty` says whether Drive knows) or a remote tombstone was applied. */
  deleted?: boolean;
  deletedAt?: string;
}

export interface SyncOutcome {
  /** The new local version, `'delete'` to remove it, or nothing to leave it as it is. */
  entity?: Entity | 'delete';
  /** Whether Drive still has to be updated. */
  dirty: boolean;
  /** When the entity is removed: when it was deleted, if known (a remote tombstone says so). */
  deletedAt?: string;
  /** Conflict copies of plans, stored as new plans that are not yet in Drive. */
  extraPlans?: Plan[];
}

/** The part of the local database that sync uses, on top of the ordinary storage. */
export interface SyncStore extends StorageProvider {
  getSettingsRaw(): Promise<Settings | undefined>;
  listMeta(): Promise<SyncMeta[]>;
  getMeta(ref: EntityRef): Promise<SyncMeta | undefined>;
  /** Reads the local entity, lets `fn` decide, and writes the result and its metadata in one transaction. */
  syncUpdate(
    ref: EntityRef,
    remote: { fileId: string; modifiedTime: string } | undefined,
    fn: (local: Entity | undefined, meta: SyncMeta | undefined) => SyncOutcome,
  ): Promise<SyncMeta | undefined>;
  /** Records a successful upload. The entity only counts as clean if it did not change during the upload. */
  markSynced(ref: EntityRef, remote: { fileId: string; modifiedTime: string }, ifRev: number): Promise<void>;
  dropMeta(ref: EntityRef): Promise<void>;
  getState<T>(key: string): Promise<T | undefined>;
  setState(key: string, value: unknown): Promise<void>;
  /** Forgets all sync metadata, so that every entity counts as not yet synced. */
  clearSyncData(): Promise<void>;
  /** Deletes all plans, logs, settings and sync metadata. */
  clearAll(): Promise<void>;
  /** Called after a change made here (not one applied by sync). */
  onLocalChange(fn: () => void): () => void;
  /** Called after sync wrote remote changes into the local database. */
  onRemoteApplied(fn: () => void): () => void;
}
