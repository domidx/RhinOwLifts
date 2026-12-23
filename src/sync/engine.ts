// Reconciles the local database with Drive. The UI never waits for this: it reads and writes locally.
import {
  decodeRemote,
  editBeatsTombstone,
  fileName,
  makeTombstone,
  mergeLog,
  mergePlan,
  mergeSettings,
  metaKey,
  parseFileName,
  settingsFile,
  stable,
  tombstoneExpired,
  type EntityRef,
  type RemoteDoc,
} from '../domain/sync';
import { newId, type IdFactory } from '../domain/ids';
import type { Plan, Settings, TrainingLog } from '../domain/types';
import { DriveError, type RemoteFile, type RemoteStore } from '../storage/DriveProvider';
import type { Entity, SyncMeta, SyncOutcome, SyncStore } from '../storage/StorageProvider';

/** How the first sign-in with data on both sides is resolved (SYN-4). */
export type FirstSignIn = 'merge' | 'cloud' | 'device';

export interface SyncReport {
  pulled: number;
  pushed: number;
  merged: number;
  /** Conflict copies of plans created. */
  conflicts: number;
  deleted: number;
  /** Files that could not be read, in words. Sync carried on with the rest. */
  problems: string[];
  /** Something is waiting (a running workout was pushed recently): sync again after this many ms. */
  retryInMs?: number;
}

export interface EngineOptions {
  now?: () => Date;
  newId?: IdFactory;
  /** Entities that must not be touched now, for example the plan open in the editor. */
  isBusy?: (ref: EntityRef) => boolean;
  /** A log with a workout in progress is pushed no more often than this (SYN-6). */
  inProgressPushMs?: number;
}

/** The entity changed, in Drive or here, while sync was working on it: look at it again. */
class ConcurrentEdit extends Error {}

export class SyncEngine {
  private running: Promise<SyncReport> | undefined;
  private queued = false;
  private readonly lastInProgressPush = new Map<string, number>();
  private readonly now: () => Date;
  private readonly make: IdFactory;
  private readonly inProgressPushMs: number;

  constructor(
    private readonly local: SyncStore,
    private readonly remote: RemoteStore,
    private readonly opts: EngineOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.make = opts.newId ?? newId;
    this.inProgressPushMs = opts.inProgressPushMs ?? 30_000;
  }

  /**
   * Counts what each side holds, to decide whether the first sign-in needs a question. Tombstones in
   * Drive do not count as data.
   */
  async peek(): Promise<{ local: number; remote: number }> {
    const [plans, logs, files] = await Promise.all([this.local.listPlans(), this.local.listLogs(), this.remote.list()]);
    let remote = 0;
    for (const file of files) {
      const ref = parseFileName(file.name);
      if (!ref || ref.kind === 'settings') continue;
      const d = decodeRemote(await this.remote.read(file.id), ref);
      if (!d.ok || d.doc.kind !== 'tombstone') remote += 1;
    }
    return { local: plans.length + logs.length, remote };
  }

  /** Runs one sync. Calls made while one is running share it, and one more run follows. */
  sync(mode: FirstSignIn | 'normal' = 'normal'): Promise<SyncReport> {
    if (this.running) {
      this.queued = true;
      return this.running;
    }
    const run = (async () => {
      let report = await this.cycle(mode);
      while (this.queued) {
        this.queued = false;
        report = merge(report, await this.cycle('normal'));
      }
      return report;
    })().finally(() => {
      this.running = undefined;
    });
    this.running = run;
    return run;
  }

  private async cycle(mode: FirstSignIn | 'normal'): Promise<SyncReport> {
    if (mode === 'cloud') {
      await this.remote.list(); // be sure Drive answers before anything here is deleted
      await this.local.clearAll();
    }
    let report = empty();
    for (let pass = 0; pass < 3; pass++) {
      const result = await this.pass(mode === 'device' && pass === 0);
      report = merge(report, result.report);
      if (!result.again) break;
    }
    await this.purge();
    return report;
  }

  private async pass(overwrite: boolean): Promise<{ report: SyncReport; again: boolean }> {
    const report = empty();
    let again = false;
    const files = await this.remote.list();
    const remoteByKey = new Map<string, { ref: EntityRef; file: RemoteFile }>();
    for (const file of files) {
      const ref = parseFileName(file.name);
      if (ref) remoteByKey.set(metaKey(ref), { ref, file });
    }
    const [plans, logs, settings, metas] = await Promise.all([
      this.local.listPlans(),
      this.local.listLogs(),
      this.local.getSettingsRaw(),
      this.local.listMeta(),
    ]);
    const refs = new Map<string, EntityRef>();
    const add = (ref: EntityRef) => refs.set(metaKey(ref), ref);
    if (settings) add({ kind: 'settings', id: 'settings' });
    plans.forEach((p) => add({ kind: 'plan', id: p.id }));
    logs.forEach((l) => add({ kind: 'log', id: l.id }));
    metas.filter((m) => m.deleted).forEach((m) => add({ kind: m.kind, id: m.id }));
    remoteByKey.forEach(({ ref }) => add(ref));

    const order = { settings: 0, plan: 1, log: 2 } as const;
    for (const ref of [...refs.values()].sort((a, b) => order[a.kind] - order[b.kind])) {
      if (this.opts.isBusy?.(ref)) continue;
      const key = metaKey(ref);
      try {
        const created = await this.one(ref, remoteByKey.get(key)?.file, overwrite, report);
        if (created) again = true;
      } catch (error) {
        if (error instanceof ConcurrentEdit) again = true;
        else if (error instanceof DriveError && error.kind !== 'client') throw error;
        else report.problems.push(`${fileName(ref)}: ${error instanceof Error ? error.message : 'failed'}`);
      }
    }
    return { report, again };
  }

  /** Syncs one entity. Returns true when it created something that needs another pass. */
  private async one(ref: EntityRef, file: RemoteFile | undefined, overwrite: boolean, report: SyncReport): Promise<boolean> {
    // Read now, not at the start of the pass, and the metadata first: a later save then shows as a new `rev`.
    const meta = await this.local.getMeta(ref);
    const local = await this.get(ref);
    const live = local !== undefined;
    const deletedLocal = !live && meta?.deleted === true;
    const dirty = live ? meta === undefined || meta.dirty : deletedLocal && meta.dirty;
    const rev = meta?.rev ?? 0;

    if (!file) {
      // Never uploaded, or removed from Drive behind our back: upload it again rather than lose it.
      if (live) await this.push(ref, local, undefined, rev, report);
      else if (deletedLocal) await this.local.dropMeta(ref);
      return false;
    }

    const remoteChanged = !meta || meta.remoteModifiedTime !== file.modifiedTime;
    if (!remoteChanged || overwrite) {
      if (live && (dirty || overwrite)) await this.push(ref, local, file, rev, report);
      else if (deletedLocal && (meta.dirty || overwrite)) await this.pushTombstone(ref, file, meta, report);
      else if (!live && !deletedLocal && overwrite && ref.kind !== 'settings') await this.pushTombstone(ref, file, undefined, report);
      return false;
    }

    const decoded = decodeRemote(await this.remote.read(file.id), ref);
    if (!decoded.ok) {
      report.problems.push(
        decoded.reason === 'newer'
          ? `${fileName(ref)} was made by a newer version of the app. Update the app to sync it.`
          : `${fileName(ref)} could not be read (${decoded.detail}).`,
      );
      return false;
    }
    return this.reconcile(ref, file, decoded.doc, { local, meta, live, deletedLocal, dirty }, report);
  }

  private async reconcile(
    ref: EntityRef,
    file: RemoteFile,
    doc: RemoteDoc,
    s: { local: Entity | undefined; meta: SyncMeta | undefined; live: boolean; deletedLocal: boolean; dirty: boolean },
    report: SyncReport,
  ): Promise<boolean> {
    const at = { fileId: file.id, modifiedTime: file.modifiedTime };
    const nowIso = this.now().toISOString();

    if (doc.kind === 'tombstone') {
      const t = doc.value;
      if (s.live && s.dirty && editBeatsTombstone(s.local!.updatedAt, t.deletedAt)) {
        // Edited after it was deleted elsewhere: the edit wins and replaces the tombstone.
        const next = await this.local.syncUpdate(ref, at, () => ({ dirty: true }));
        await this.push(ref, s.local!, file, next?.rev ?? 0, report);
        return false;
      }
      await this.replace(ref, at, s.meta, { entity: 'delete', dirty: false, deletedAt: t.deletedAt });
      if (s.live) report.deleted += 1;
      return false;
    }

    const remoteEntity = doc.value as Entity;
    if (!s.live) {
      if (s.deletedLocal && !editBeatsTombstone(remoteEntity.updatedAt, s.meta!.deletedAt ?? '')) {
        await this.pushTombstone(ref, file, s.meta, report); // our deletion is the later change
        return false;
      }
      await this.replace(ref, at, s.meta, { entity: remoteEntity, dirty: false });
      report.pulled += 1;
      return false;
    }
    if (!s.dirty) {
      await this.replace(ref, at, s.meta, { entity: remoteEntity, dirty: false });
      report.pulled += 1;
      return false;
    }

    // Changed on both sides: merge inside the database transaction, so a save made meanwhile is not lost.
    let created = false;
    const next = await this.local.syncUpdate(ref, at, (current) => {
      if (!current) throw new ConcurrentEdit(); // deleted meanwhile
      const mine = current;
      if (ref.kind === 'plan') {
        const m = mergePlan(mine as Plan, remoteEntity as Plan, nowIso, this.make);
        if (m.conflictCopy) {
          created = true;
          report.conflicts += 1;
        }
        return { entity: m.winner, dirty: stable(m.winner) !== stable(remoteEntity), extraPlans: m.conflictCopy ? [m.conflictCopy] : [] };
      }
      const merged = ref.kind === 'log' ? mergeLog(mine as TrainingLog, remoteEntity as TrainingLog) : mergeSettings(mine as Settings, remoteEntity as Settings);
      return { entity: merged, dirty: stable(merged) !== stable(remoteEntity) };
    });
    report.merged += 1;
    if (next?.dirty) {
      const merged = await this.get(ref);
      if (merged) await this.push(ref, merged, file, next.rev, report);
    }
    return created;
  }

  /** Overwrites or deletes the local entity, unless it was saved after it was looked at. */
  private replace(ref: EntityRef, at: { fileId: string; modifiedTime: string }, seen: SyncMeta | undefined, outcome: SyncOutcome) {
    return this.local.syncUpdate(ref, at, (_current, meta) => {
      if ((meta?.rev ?? 0) !== (seen?.rev ?? 0)) throw new ConcurrentEdit();
      return outcome;
    });
  }

  private get(ref: EntityRef): Promise<Entity | undefined> {
    return ref.kind === 'plan' ? this.local.getPlan(ref.id) : ref.kind === 'log' ? this.local.getLog(ref.id) : this.local.getSettingsRaw();
  }

  private serialize(ref: EntityRef, value: Entity): string {
    return JSON.stringify(ref.kind === 'settings' ? settingsFile(value as Settings) : value);
  }

  private async push(ref: EntityRef, value: Entity | undefined, file: RemoteFile | undefined, rev: number, report: SyncReport) {
    if (!value) return;
    const key = metaKey(ref);
    if (ref.kind === 'log' && (value as TrainingLog).sessions.some((s) => s.status === 'in-progress')) {
      // A workout is running: push at most every 30 seconds.
      const since = this.now().getTime() - (this.lastInProgressPush.get(key) ?? 0);
      if (since < this.inProgressPushMs) {
        report.retryInMs = Math.max(report.retryInMs ?? 0, this.inProgressPushMs - since);
        return;
      }
      this.lastInProgressPush.set(key, this.now().getTime());
    }
    await this.write(ref, file, this.serialize(ref, value), rev);
    report.pushed += 1;
  }

  private async pushTombstone(ref: EntityRef, file: RemoteFile, meta: SyncMeta | undefined, report: SyncReport) {
    const deletedAt = meta?.deletedAt ?? this.now().toISOString();
    await this.write(ref, file, JSON.stringify(makeTombstone(ref, deletedAt)), meta?.rev ?? 0);
    report.pushed += 1;
  }

  private async write(ref: EntityRef, file: RemoteFile | undefined, text: string, rev: number) {
    let saved: RemoteFile;
    if (file) {
      // Check the file again just before overwriting it (SYN-2).
      const current = await this.remote.modifiedTime(file.id);
      if (current !== undefined && current !== file.modifiedTime) throw new ConcurrentEdit();
      saved = current === undefined ? await this.remote.create(fileName(ref), text) : await this.remote.update(file.id, text);
    } else {
      saved = await this.remote.create(fileName(ref), text);
    }
    await this.local.markSynced(ref, { fileId: saved.id, modifiedTime: saved.modifiedTime }, rev);
  }

  /** Removes tombstones that are older than 30 days from Drive. */
  private async purge() {
    const now = this.now().toISOString();
    for (const m of await this.local.listMeta()) {
      if (!m.deleted || m.dirty || !m.remoteFileId || !m.deletedAt || m.kind === 'settings') continue;
      if (!tombstoneExpired(makeTombstone({ kind: m.kind, id: m.id }, m.deletedAt), now)) continue;
      await this.remote.remove(m.remoteFileId);
      await this.local.dropMeta({ kind: m.kind, id: m.id });
    }
  }
}

const empty = (): SyncReport => ({ pulled: 0, pushed: 0, merged: 0, conflicts: 0, deleted: 0, problems: [] });
const merge = (a: SyncReport, b: SyncReport): SyncReport => ({
  pulled: a.pulled + b.pulled,
  pushed: a.pushed + b.pushed,
  merged: a.merged + b.merged,
  conflicts: a.conflicts + b.conflicts,
  deleted: a.deleted + b.deleted,
  problems: [...a.problems, ...b.problems],
  ...(a.retryInMs !== undefined || b.retryInMs !== undefined ? { retryInMs: Math.max(a.retryInMs ?? 0, b.retryInMs ?? 0) } : {}),
});
