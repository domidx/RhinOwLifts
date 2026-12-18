// parse -> detect type -> migrate -> validate. Saving and id conflicts are handled by the caller.
import { strings } from '../config/strings';
import { describeErrors, type Issue } from './errors';
import { validateLog, validatePlan } from './generated/validators';
import { assignPlanIds, newId, type IdFactory } from './ids';
import { migrate, type JsonObject } from './migrate';
import { checkLog, checkPlan } from './semantic';
import type { Plan, TrainingLog } from './types';

export const MAX_BYTES = { 'training-plan': 5 * 1024 * 1024, other: 50 * 1024 * 1024 };

export type ParsedFile =
  | { ok: true; type: 'training-plan'; value: Plan }
  | { ok: true; type: 'training-log'; value: TrainingLog }
  | { ok: false; issues: Issue[] };

const t = strings.importErrors;
const fail = (message: string): ParsedFile => ({ ok: false, issues: [{ path: '', message }] });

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
  if (type !== 'training-plan' && type !== 'training-log') {
    return fail(type === 'backup' ? t.backupNotYet : t.unknownType);
  }
  if (type === 'training-plan' && bytes > MAX_BYTES['training-plan']) return fail(t.tooLarge(5));

  const migrated = migrate(file);
  if (!migrated.ok) return fail(migrated.reason === 'newer' ? t.newer : t.badVersion);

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
