import 'fake-indexeddb/auto';
import { assignPlanIds } from '../../src/domain/ids';
import { createLog } from '../../src/domain/schedule';
import { startSession } from '../../src/domain/session';
import samplePlan from '../../src/domain/schemas/sample-plan.json';
import type { Plan, Session, TrainingLog } from '../../src/domain/types';
import { DriveError, type RemoteFile, type RemoteStore } from '../../src/storage/DriveProvider';
import { LocalProvider } from '../../src/storage/LocalProvider';
import { SyncEngine, type EngineOptions } from '../../src/sync/engine';

/** Drive in memory. Every write moves the file's modifiedTime on. */
export class MemoryRemote implements RemoteStore {
  files = new Map<string, { name: string; text: string; modifiedTime: string }>();
  private n = 0;
  offline = false;
  calls = { list: 0, read: 0, create: 0, update: 0, remove: 0 };
  /** Runs once, just before the next `modifiedTime` check: simulates someone else writing in between. */
  beforeCheck?: () => void;

  private tick() {
    return new Date(Date.UTC(2027, 0, 1, 0, 0, ++this.n)).toISOString();
  }
  private guard() {
    if (this.offline) throw new DriveError('network', 'Could not reach Google.');
  }
  async list(): Promise<RemoteFile[]> {
    this.guard();
    this.calls.list++;
    return [...this.files].map(([id, f]) => ({ id, name: f.name, modifiedTime: f.modifiedTime }));
  }
  async read(id: string) {
    this.guard();
    this.calls.read++;
    return this.files.get(id)!.text;
  }
  async create(name: string, text: string) {
    this.guard();
    this.calls.create++;
    const id = `f${this.files.size + 1}-${this.n}`;
    const modifiedTime = this.tick();
    this.files.set(id, { name, text, modifiedTime });
    return { id, name, modifiedTime };
  }
  async update(id: string, text: string) {
    this.guard();
    this.calls.update++;
    const f = this.files.get(id)!;
    f.text = text;
    f.modifiedTime = this.tick();
    return { id, name: f.name, modifiedTime: f.modifiedTime };
  }
  async modifiedTime(id: string) {
    this.guard();
    const hook = this.beforeCheck;
    this.beforeCheck = undefined;
    hook?.();
    return this.files.get(id)?.modifiedTime;
  }
  async remove(id: string) {
    this.guard();
    this.calls.remove++;
    this.files.delete(id);
  }
  byName(name: string) {
    return [...this.files.values()].find((f) => f.name === name);
  }
  json(name: string) {
    const f = this.byName(name);
    return f ? (JSON.parse(f.text) as Record<string, unknown>) : undefined;
  }
}

export const t = (n: number) => new Date(Date.UTC(2027, 0, 10, 12, 0, n)).toISOString();
let dbs = 0;

export class Device {
  local = new LocalProvider(`sync-${++dbs}`);
  engine: SyncEngine;
  constructor(
    readonly remote: MemoryRemote,
    opts: EngineOptions = {},
  ) {
    this.engine = new SyncEngine(this.local, remote, { now: () => new Date(t(500)), ...opts });
  }
  sync = (mode: 'normal' | 'merge' | 'cloud' | 'device' = 'normal') => this.engine.sync(mode);
  async plans() {
    return Object.fromEntries((await this.local.listPlans()).map((p) => [p.id, p]));
  }
  async logs() {
    return Object.fromEntries((await this.local.listLogs()).map((l) => [l.id, l]));
  }
  close = () => this.local.close();
}

/** The sample plan with ids on every week, day and entry, as an import gives it. */
export const plan = (id: string, name: string, updatedAt = t(1)): Plan => ({
  ...assignPlanIds(structuredClone(samplePlan) as unknown as Plan),
  id,
  name,
  updatedAt,
});
export const logOf = (p: Plan, id: string, updatedAt = t(1)): TrainingLog => ({ ...createLog(p, `Log ${id}`, '2027-01-04'), id, updatedAt });
export const withSession = (log: TrainingLog, updatedAt: string, id: string): TrainingLog => {
  const s: Session = { ...startSession(log, log.schedule[0]!.dayId, '2027-01-04'), id, startedAt: updatedAt, updatedAt };
  return { ...log, sessions: [...log.sessions, s], updatedAt };
};
