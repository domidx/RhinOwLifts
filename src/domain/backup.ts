// The full backup file: every plan, log and the settings in one JSON file (spec: IMP-5, IMP-8).
import type { Issue } from './errors';
import { DEFAULT_SETTINGS } from './settings';
import { mergeLog, mergePlan, mergeSettings } from './sync';
import { newId, type IdFactory } from './ids';
import { PLATE_SIZES } from './plates';
import { SCHEMA_VERSION, type Plan, type Settings, type TrainingLog } from './types';

export interface Backup {
  plans: Plan[];
  logs: TrainingLog[];
  settings?: Settings;
}

export const backupFile = (plans: Plan[], logs: TrainingLog[], settings: Settings | undefined, exportedAt: string, appVersion: string) => ({
  schemaVersion: SCHEMA_VERSION,
  type: 'backup' as const,
  exportedAt,
  appVersion,
  plans,
  logs,
  ...(settings ? { settings } : {}),
});

export const backupFileName = (date: string) => `RhinOwLifts backup ${date}.backup.json`;

/** Keeps only the settings the app knows, each with the right type; anything else falls back to the default. */
export function sanitizeSettings(raw: unknown): Settings | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const bool = (k: keyof Settings): boolean => (typeof r[k] === 'boolean' ? (r[k] as boolean) : (d[k] as boolean));
  const num = (k: keyof Settings, min: number, max: number): number => {
    const v = r[k];
    return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : (d[k] as number);
  };
  const theme = r.theme === 'light' || r.theme === 'dark' || r.theme === 'system' ? r.theme : d.theme;
  const updatedAt = typeof r.updatedAt === 'string' && !Number.isNaN(Date.parse(r.updatedAt)) ? r.updatedAt : d.updatedAt;
  return {
    unit: 'kg',
    defaultRestSec: num('defaultRestSec', 1, 3600),
    sound: bool('sound'),
    volume: num('volume', 0, 1),
    soundInSilentMode: bool('soundInSilentMode'),
    vibration: bool('vibration'),
    keepScreenAwake: bool('keepScreenAwake'),
    restNotifications: bool('restNotifications'),
    theme,
    weightStepKg: num('weightStepKg', 0.01, 1000),
    restTimerForWarmups: bool('restTimerForWarmups'),
    rpeEntry: bool('rpeEntry'),
    showPlates: bool('showPlates'),
    barKg: num('barKg', 0, 100),
    collarKg: num('collarKg', 0, 25),
    plates: Array.isArray(r.plates) ? PLATE_SIZES.filter((size) => (r.plates as unknown[]).includes(size)) : [...d.plates],
    noBarExercises: Array.isArray(r.noBarExercises) ? r.noBarExercises.filter((k): k is string => typeof k === 'string') : [],
    updatedAt,
  };
}

export interface Current {
  plans: Plan[];
  logs: TrainingLog[];
  settings?: Settings;
}

export interface RestorePlan {
  savePlans: Plan[];
  saveLogs: TrainingLog[];
  settings?: Settings;
  /** Replace only: what to delete because the backup does not have it. */
  deletePlanIds: string[];
  deleteLogIds: string[];
}

/**
 * Merge: union by id with the sync rules (a plan that differs keeps the later one and the other as a
 * conflict copy; logs merge session by session; the later settings win). Replace: the backup becomes
 * everything.
 */
export function planRestore(
  backup: Backup,
  current: Current,
  mode: 'merge' | 'replace',
  now: string,
  make: IdFactory = newId,
): RestorePlan {
  if (mode === 'replace') {
    const planIds = new Set(backup.plans.map((p) => p.id));
    const logIds = new Set(backup.logs.map((l) => l.id));
    return {
      savePlans: backup.plans,
      saveLogs: backup.logs,
      ...(backup.settings ? { settings: backup.settings } : {}),
      deletePlanIds: current.plans.filter((p) => !planIds.has(p.id)).map((p) => p.id),
      deleteLogIds: current.logs.filter((l) => !logIds.has(l.id)).map((l) => l.id),
    };
  }
  const savePlans: Plan[] = [];
  const localPlans = new Map(current.plans.map((p) => [p.id, p]));
  for (const incoming of backup.plans) {
    const have = localPlans.get(incoming.id);
    if (!have) {
      savePlans.push(incoming);
      continue;
    }
    const m = mergePlan(have, incoming, now, make);
    if (m.winner !== have) savePlans.push(m.winner);
    if (m.conflictCopy) savePlans.push(m.conflictCopy);
  }
  const saveLogs: TrainingLog[] = [];
  const localLogs = new Map(current.logs.map((l) => [l.id, l]));
  for (const incoming of backup.logs) {
    const have = localLogs.get(incoming.id);
    saveLogs.push(have ? mergeLog(have, incoming) : incoming);
  }
  const settings = backup.settings ? (current.settings ? mergeSettings(current.settings, backup.settings) : backup.settings) : undefined;
  return { savePlans, saveLogs, ...(settings ? { settings } : {}), deletePlanIds: [], deleteLogIds: [] };
}

export const prefixIssues = (issues: Issue[], prefix: string): Issue[] =>
  issues.map((i) => ({ ...i, path: i.path ? `${prefix}.${i.path}` : prefix }));
