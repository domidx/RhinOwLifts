// Per-exercise progression across a plan or a training log: what is prescribed, and what was done.
import { formatSets } from './format';
import { hasKey } from './planEdit';
import { currentSession, dayStatus } from './schedule';
import type { Exercise, Plan, Session, SetResult, TrainingLog } from './types';

export type RowStatus = 'planned' | 'in-progress' | 'completed' | 'skipped';

export interface ProgressionRow {
  weekLabel: string;
  dayLabel: string;
  dayId: string;
  /** Planned date (logs only). */
  date?: string;
  /** The date it was done, when that differs from the planned one. */
  doneDate?: string;
  status: RowStatus;
  /** The plan's prescription, in the usual `3 × 5 @ 100 kg` notation. */
  prescribed: string;
  /** What was done, for finished days: `4 × 5 @ 102.5 kg`. */
  done?: string;
}

export interface ProgressionExercise {
  /** The plan's library id. */
  id: string;
  name: string;
  rows: ProgressionRow[];
}

/** Adjacent equal sets are joined: `4 × 5 @ 100 kg`. Warm-ups are left out; a missed attempt is marked. */
export function summariseDone(sets: SetResult[], text: (s: SetResult) => string): string {
  const parts: { text: string; n: number }[] = [];
  for (const s of sets) {
    if (!s.done || s.skipped || s.type === 'warmup') continue;
    const t = (text(s) || '✓') + (s.type === 'attempt' && s.outcome === 'missed' ? ' (missed)' : '');
    const last = parts[parts.length - 1];
    if (last?.text === t) last.n += 1;
    else parts.push({ text: t, n: 1 });
  }
  return parts.map((p) => (p.n > 1 ? `${p.n} × ${p.text}` : p.text)).join(', ');
}

function build(plan: Plan, entryFor: (dayId: string) => { date?: string; status: RowStatus; session?: Session } | undefined, order: { dayId: string; date?: string }[] | undefined, text: (s: SetResult) => string) {
  const days = plan.weeks.flatMap((week) => week.days.flatMap((day) => (day.rest === true ? [] : [{ week, day }])));
  const byDay = new Map(days.map((d) => [d.day.id, d]));
  const sequence = order ? order.flatMap((o) => (byDay.has(o.dayId) ? [{ ...byDay.get(o.dayId)!, date: o.date }] : [])) : days.map((d) => ({ ...d, date: undefined as string | undefined }));
  const out = new Map<string, ProgressionExercise>();
  for (const { week, day, date } of sequence) {
    const info = entryFor(day.id);
    const seen = new Map<string, number>();
    for (const entry of day.exercises) {
      // The same exercise can appear twice in a day (heavy, then volume): match them in order.
      const nth = seen.get(entry.exercise) ?? 0;
      seen.set(entry.exercise, nth + 1);
      const ex: Exercise | undefined = hasKey(plan.exercises, entry.exercise) ? plan.exercises[entry.exercise] : undefined;
      const item = out.get(entry.exercise) ?? { id: entry.exercise, name: ex?.name || entry.exercise, rows: [] };
      const result = info?.session?.entries.filter((e) => e.exerciseId === entry.exercise)[nth];
      const done = info?.status === 'completed' && result && !result.skipped ? summariseDone(result.sets, text) : undefined;
      item.rows.push({
        weekLabel: week.label,
        dayLabel: day.label,
        dayId: day.id,
        ...(date === undefined ? {} : { date }),
        ...(info?.session && info.status !== 'planned' && info.session.date !== date ? { doneDate: info.session.date } : {}),
        status: info?.status ?? 'planned',
        prescribed: formatSets(entry.sets, ex),
        ...(done ? { done } : {}),
      });
      out.set(entry.exercise, item);
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Prescribed work for every exercise of a plan, in plan order. */
export const planProgression = (plan: Plan): ProgressionExercise[] => build(plan, () => undefined, undefined, () => '');

/** Prescribed and done work for every exercise of a log, in schedule order. */
export function logProgression(log: TrainingLog, text: (s: SetResult) => string): ProgressionExercise[] {
  return build(
    log.plan,
    (dayId) => {
      const status = dayStatus(log, dayId);
      const session = currentSession(log, dayId);
      return { status: status === 'planned' ? 'planned' : status, ...(session ? { session } : {}) } as { status: RowStatus; session?: Session };
    },
    [...log.schedule].sort((a, b) => a.date.localeCompare(b.date)),
    text,
  );
}

