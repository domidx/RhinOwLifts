// Pure rules for syncing with Google Drive: file names, tombstones, reading remote files and merging.
// Nothing here touches storage, the network or the clock.
import { todayLocal } from './dates';
import { assignPlanIds, newId, type IdFactory } from './ids';
import { parseFile } from './importFile';
import { sanitizeSettings } from './backup';
import type { Plan, Session, Settings, TrainingLog } from './types';

export type EntityKind = 'plan' | 'log' | 'settings';

export interface EntityRef {
  kind: EntityKind;
  /** `settings` for the settings file. */
  id: string;
}

export const SETTINGS_ID = 'settings';
/** How long a tombstone stays in Drive so that other devices can learn about the deletion. */
export const TOMBSTONE_DAYS = 30;

/** The key under which sync metadata is kept locally. */
export const metaKey = (ref: EntityRef): string => (ref.kind === 'settings' ? 'settings' : `${ref.kind}:${ref.id}`);

/** `plan-<id>.json`, `log-<id>.json`, `settings.json`. Ids with unusual characters are percent-encoded. */
export function fileName(ref: EntityRef): string {
  return ref.kind === 'settings' ? 'settings.json' : `${ref.kind}-${encodeURIComponent(ref.id)}.json`;
}

export function parseFileName(name: string): EntityRef | undefined {
  if (name === 'settings.json') return { kind: 'settings', id: SETTINGS_ID };
  const m = /^(plan|log)-(.+)\.json$/.exec(name);
  if (!m?.[1] || !m[2]) return undefined;
  try {
    return { kind: m[1] as 'plan' | 'log', id: decodeURIComponent(m[2]) };
  } catch {
    return undefined;
  }
}

export interface Tombstone {
  schemaVersion: 1;
  type: 'tombstone';
  entity: 'training-plan' | 'training-log';
  id: string;
  deletedAt: string;
  updatedAt: string;
}

export const makeTombstone = (ref: EntityRef, deletedAt: string): Tombstone => ({
  schemaVersion: 1,
  type: 'tombstone',
  entity: ref.kind === 'plan' ? 'training-plan' : 'training-log',
  id: ref.id,
  deletedAt,
  updatedAt: deletedAt,
});

/** The settings file wraps the settings so that the type and version sit beside them. */
export interface SettingsFile {
  schemaVersion: 1;
  type: 'settings';
  updatedAt: string;
  settings: Settings;
}

export const settingsFile = (settings: Settings): SettingsFile => ({
  schemaVersion: 1,
  type: 'settings',
  updatedAt: settings.updatedAt,
  settings,
});

export type RemoteDoc =
  | { kind: 'plan'; value: Plan }
  | { kind: 'log'; value: TrainingLog }
  | { kind: 'settings'; value: Settings }
  | { kind: 'tombstone'; value: Tombstone };

export type Decoded = { ok: true; doc: RemoteDoc } | { ok: false; reason: 'newer' | 'invalid'; detail: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/**
 * Reads a file from Drive. Plans and logs go through the same validation as an import, because the
 * file may have been edited by hand or written by a newer version of the app.
 */
export function decodeRemote(text: string, expected: EntityRef): Decoded {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid', detail: 'not JSON' };
  }
  if (!isObject(raw)) return { ok: false, reason: 'invalid', detail: 'not an object' };
  if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > 1) return { ok: false, reason: 'newer', detail: 'newer format' };

  if (raw.type === 'tombstone') {
    const entity = expected.kind === 'plan' ? 'training-plan' : 'training-log';
    if (expected.kind === 'settings' || raw.entity !== entity || raw.id !== expected.id || !isTime(raw.deletedAt))
      return { ok: false, reason: 'invalid', detail: 'bad tombstone' };
    return { ok: true, doc: { kind: 'tombstone', value: raw as unknown as Tombstone } };
  }
  if (expected.kind === 'settings') {
    if (raw.type !== 'settings' || !isObject(raw.settings) || !isTime(raw.updatedAt)) return { ok: false, reason: 'invalid', detail: 'bad settings' };
    return { ok: true, doc: { kind: 'settings', value: { ...(sanitizeSettings(raw.settings) as Settings), updatedAt: raw.updatedAt } } };
  }
  const parsed = parseFile(text);
  if (!parsed.ok) return { ok: false, reason: 'invalid', detail: parsed.issues[0]?.message ?? 'invalid' };
  if (parsed.type === 'training-plan' && expected.kind === 'plan' && parsed.value.id === expected.id)
    return { ok: true, doc: { kind: 'plan', value: parsed.value } };
  if (parsed.type === 'training-log' && expected.kind === 'log' && parsed.value.id === expected.id)
    return { ok: true, doc: { kind: 'log', value: parsed.value } };
  return { ok: false, reason: 'invalid', detail: 'file does not match its name' };
}

// --- Comparing ---

const later = (a: string, b: string): number => Date.parse(a) - Date.parse(b);

/** JSON with sorted keys, so equal content compares equal whatever the key order. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (isObject(value))
    return `{${Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

/** Content without the top-level `updatedAt`: two versions with equal content are not in conflict. */
export function sameContent(a: object, b: object): boolean {
  const strip = (o: object) => {
    const { updatedAt: _u, ...rest } = o as { updatedAt?: string };
    return stable(rest);
  };
  return strip(a) === strip(b);
}

// --- Merging ---

/** Later `updatedAt` wins; on a tie the local version stays. */
export const pickLater = <T extends { updatedAt: string }>(local: T, remote: T): T =>
  later(remote.updatedAt, local.updatedAt) > 0 ? remote : local;

const sessionStart = (s: Session) => s.startedAt ?? s.updatedAt;

/**
 * Training log: sessions are merged by id and, for one id, the later `updatedAt` wins. A deleted session
 * stays deleted unless it was changed after the deletion. Everything else (name, status, schedule, plan
 * copy) comes from the log with the later `updatedAt`.
 */
export function mergeLog(local: TrainingLog, remote: TrainingLog): TrainingLog {
  const base = pickLater(local, remote);

  const sessions = new Map<string, Session>();
  for (const s of remote.sessions) sessions.set(s.id, s);
  for (const s of local.sessions) {
    const other = sessions.get(s.id);
    if (!other || later(s.updatedAt, other.updatedAt) >= 0) sessions.set(s.id, s); // a tie keeps the local one
  }

  const deleted = new Map<string, { id: string; deletedAt: string }>();
  for (const d of [...(remote.deletedSessions ?? []), ...(local.deletedSessions ?? [])]) {
    const have = deleted.get(d.id);
    if (!have || later(d.deletedAt, have.deletedAt) > 0) deleted.set(d.id, d);
  }
  for (const [id, d] of deleted) {
    const s = sessions.get(id);
    if (!s) continue;
    if (later(s.updatedAt, d.deletedAt) > 0) deleted.delete(id);
    else sessions.delete(id);
  }

  const { deletedSessions: _d, ...rest } = base;
  return {
    ...rest,
    sessions: [...sessions.values()].sort((a, b) => sessionStart(a).localeCompare(sessionStart(b)) || a.id.localeCompare(b.id)),
    ...(deleted.size ? { deletedSessions: [...deleted.values()].sort((a, b) => a.id.localeCompare(b.id)) } : {}),
    updatedAt: later(local.updatedAt, remote.updatedAt) >= 0 ? local.updatedAt : remote.updatedAt,
  };
}

export interface PlanMerge {
  winner: Plan;
  /** The losing version, kept as a new plan, when both versions differ. */
  conflictCopy?: Plan;
}

/** Plan: the later `updatedAt` wins and the losing version is kept as "<name> (conflict <date>)". */
export function mergePlan(local: Plan, remote: Plan, now: string, make: IdFactory = newId): PlanMerge {
  const winner = pickLater(local, remote);
  if (sameContent(local, remote)) return { winner };
  const loser = winner === local ? remote : local;
  const copy = assignPlanIds(structuredClone(loser), make, true);
  return {
    winner,
    conflictCopy: { ...copy, name: `${loser.name} (conflict ${todayLocal(new Date(now))})`, updatedAt: now },
  };
}

export const mergeSettings = (local: Settings, remote: Settings): Settings => pickLater(local, remote);

/** Whether a tombstone beats a live version: the edit wins only if it is later than the deletion. */
export const editBeatsTombstone = (editedAt: string, deletedAt: string): boolean => later(editedAt, deletedAt) > 0;

/** Tombstones older than this are removed from Drive. */
export const tombstoneExpired = (t: Tombstone, now: string): boolean =>
  Date.parse(now) - Date.parse(t.deletedAt) > TOMBSTONE_DAYS * 24 * 3600 * 1000;
