// parse -> detect type -> migrate -> validate. Saving and id conflicts are handled by the caller.
import { strings } from '../config/strings';
import { describeErrors, type Issue } from './errors';
import { validateLog, validatePlan } from './generated/validators';
import { assignPlanIds, newId, type IdFactory } from './ids';
import { repairLog } from './repair';
import { migrate, type JsonObject } from './migrate';
import { checkLog, checkPlan } from './semantic';
import { prefixIssues, sanitizeSettings, type Backup } from './backup';
import type { Plan, TrainingLog } from './types';

export const MAX_BYTES = { 'training-plan': 5 * 1024 * 1024, other: 50 * 1024 * 1024 };

export type ParsedFile =
  | { ok: true; type: 'training-plan'; value: Plan }
  | { ok: true; type: 'training-log'; value: TrainingLog }
  | { ok: true; type: 'backup'; value: Backup }
  | { ok: false; issues: Issue[] };

const t = strings.importErrors;
const fail = (message: string): ParsedFile => ({ ok: false, issues: [{ path: '', message }] });

/** Trims every string, so stray spaces in names and notes never reach the data (IMP-7). */
function trimStrings<T>(value: T): T {
  if (typeof value === 'string') return value.trim() as T;
  if (Array.isArray(value)) return value.map(trimStrings) as T;
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trimStrings(v)])) as T;
  }
  return value;
}

function parseBackup(file: JsonObject, make: IdFactory): ParsedFile {
  const migrated = migrate(file);
  if (!migrated.ok) return fail(migrated.reason === 'newer' ? t.newer : t.badVersion);
  const { plans, logs, settings } = migrated.file;
  if (!Array.isArray(plans) || !Array.isArray(logs)) return fail(t.backupShape);
  const issues: Issue[] = [];
  const outPlans: Plan[] = [];
  const outLogs: TrainingLog[] = [];
  plans.forEach((item, i) => {
    const r = parseFile(JSON.stringify(item), make);
    if (!r.ok) issues.push(...prefixIssues(r.issues, `plans[${i}]`));
    else if (r.type !== 'training-plan') issues.push({ path: `plans[${i}]`, message: t.backupWrongItem });
    else outPlans.push(r.value);
  });
  logs.forEach((item, i) => {
    const r = parseFile(JSON.stringify(item), make);
    if (!r.ok) issues.push(...prefixIssues(r.issues, `logs[${i}]`));
    else if (r.type !== 'training-log') issues.push({ path: `logs[${i}]`, message: t.backupWrongItem });
    else outLogs.push(r.value);
  });
  if (issues.length) return { ok: false, issues };
  const s = sanitizeSettings(settings);
  return { ok: true, type: 'backup', value: { plans: outPlans, logs: outLogs, ...(s ? { settings: s } : {}) } };
}

export function parseFile(text: string, make: IdFactory = newId): ParsedFile {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_BYTES.other) return fail(t.tooLarge(50));
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail(t.notJson);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail(t.notObject);
  const file = raw as JsonObject;

  const type = file.type;
  if (type === 'backup') return parseBackup(file, make);
  if (type !== 'training-plan' && type !== 'training-log') return fail(t.unknownType);
  if (type === 'training-plan' && bytes > MAX_BYTES['training-plan']) return fail(t.tooLarge(5));

  const migrated = migrate(file);
  if (!migrated.ok) return fail(migrated.reason === 'newer' ? t.newer : t.badVersion);
  migrated.file = trimStrings(migrated.file);
  if (type === 'training-log' && Array.isArray(migrated.file.sessions)) {
    migrated.file = repairLog(migrated.file as unknown as TrainingLog) as unknown as JsonObject;
  }

  const validator = type === 'training-plan' ? validatePlan : validateLog;
  if (!validator(migrated.file)) {
    return { ok: false, issues: describeErrors(validator.errors ?? []) };
  }

  if (type === 'training-plan') {
    const plan = migrated.file as unknown as Plan;
    const issues = checkPlan(plan);
    if (issues.length) return { ok: false, issues };
    const value = assignPlanIds(plan, make);
    return {
      ok: true,
      type,
      value: { ...value, updatedAt: value.updatedAt ?? new Date().toISOString() },
    };
  }
  const log = migrated.file as unknown as TrainingLog;
  const issues = checkLog(log);
  return issues.length ? { ok: false, issues } : { ok: true, type, value: log };
}
