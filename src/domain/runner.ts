// Pure state transitions of a workout. Every function returns a new session and never touches storage,
// the clock or sound, so each rule can be tested on its own.
import { exerciseKey } from './names';
import { restBounds } from './rest';
import type { EntryResult, Reps, Session, SetResult, Settings } from './types';

export interface Position {
  entryIndex: number;
  setIndex: number;
}

export interface Clock {
  nowMs: number;
  nowIso: string;
}

/** Last weight used per normalised exercise name (see `exerciseKey`), for sets whose plan gives no weight. */
export type LastWeights = ReadonlyMap<string, number>;

export const isPending = (entry: EntryResult, set: SetResult) => !entry.skipped && !set.done && !set.skipped;

const coords = (session: Session): Position[] =>
  session.entries.flatMap((e, entryIndex) => e.sets.map((_, setIndex) => ({ entryIndex, setIndex })));

const pendingAt = (session: Session, p: Position) => {
  const entry = session.entries[p.entryIndex];
  const set = entry?.sets[p.setIndex];
  return entry !== undefined && set !== undefined && isPending(entry, set);
};

/** The next pending set after `from` (or at it), wrapping round to earlier exercises. */
export function pendingAfter(session: Session, from: Position, includeFrom = false): Position | undefined {
  const all = coords(session);
  const at = all.findIndex((c) => c.entryIndex === from.entryIndex && c.setIndex === from.setIndex);
  const start = at < 0 ? 0 : includeFrom ? at : at + 1;
  const order = [...all.slice(start), ...all.slice(0, start)];
  const self = (c: Position) => !includeFrom && at >= 0 && c.entryIndex === from.entryIndex && c.setIndex === from.setIndex;
  return order.find((c) => !self(c) && pendingAt(session, c));
}

export function position(session: Session): Position {
  return { entryIndex: session.runner?.entryIndex ?? 0, setIndex: session.runner?.setIndex ?? 0 };
}

/** The set the primary button acts on, if the position points at one that is still pending. */
export function current(session: Session): Position | undefined {
  const p = position(session);
  return pendingAt(session, p) ? p : undefined;
}

const withRunner = (session: Session, patch: Partial<NonNullable<Session['runner']>>): Session => ({
  ...session,
  runner: { ...position(session), ...session.runner, ...patch },
});

/** Moves the position to a pending set when it points at a finished one. */
export function normalize(session: Session): Session {
  if (session.status !== 'in-progress' || current(session)) return session;
  const next = pendingAfter(session, position(session), true);
  return next ? withRunner(session, next) : session;
}

const replaceSet = (session: Session, p: Position, fn: (set: SetResult) => SetResult): Session => ({
  ...session,
  entries: session.entries.map((e, i) =>
    i !== p.entryIndex ? e : { ...e, sets: e.sets.map((s, k) => (k === p.setIndex ? fn(s) : s)) },
  ),
});

const replaceEntry = (session: Session, index: number, fn: (e: EntryResult) => EntryResult): Session => ({
  ...session,
  entries: session.entries.map((e, i) => (i === index ? fn(e) : e)),
});

const touch = (session: Session, c: Clock): Session => ({ ...session, updatedAt: c.nowIso });

// --- Values shown and stored for a set ---

/** A planned range pre-fills its maximum reps. */
export function defaultReps(planned: Reps | undefined): number | number[] {
  if (planned === undefined) return 0;
  if (typeof planned === 'number' || Array.isArray(planned)) return planned;
  return planned.max;
}

/** A planned range pre-fills its minimum weight. */
export const defaultWeight = (planned: SetResult['planned']): number | undefined =>
  planned?.weightKg === undefined
    ? undefined
    : typeof planned.weightKg === 'number'
      ? planned.weightKg
      : planned.weightKg.min;

export interface EffectiveSet {
  reps: number | number[];
  weightKg?: number;
  /** Where the weight came from, so the screen can say "last: 20 kg". */
  weightFrom: 'actual' | 'planned' | 'last' | 'none';
}

/** What the set shows now: the user's value, else the plan's, else the last weight used. */
export function effective(set: SetResult, entryName: string, last?: LastWeights): EffectiveSet {
  const reps = set.reps ?? defaultReps(set.planned?.reps);
  if (set.weightKg !== undefined) return { reps, weightKg: set.weightKg, weightFrom: 'actual' };
  const planned = defaultWeight(set.planned);
  if (planned !== undefined) return { reps, weightKg: planned, weightFrom: 'planned' };
  const remembered = last?.get(exerciseKey(entryName));
  return remembered === undefined ? { reps, weightFrom: 'none' } : { reps, weightKg: remembered, weightFrom: 'last' };
}

/** The weight carried over from sets already done in this session, which beats history. */
export function weightsInSession(session: Session, base?: LastWeights): LastWeights {
  const map = new Map(base);
  for (const entry of session.entries) {
    const done = entry.sets.filter((s) => s.done && s.type !== 'warmup' && s.weightKg !== undefined);
    const last = done.at(-1);
    if (last?.weightKg !== undefined) map.set(exerciseKey(entry.name), last.weightKg);
  }
  return map;
}

// --- Primary action ---

const latestCompletion = (session: Session): number | undefined => {
  const times = session.entries.flatMap((e) =>
    e.sets.filter((s) => s.done && s.completedAt).map((s) => Date.parse(s.completedAt as string)),
  );
  return times.length ? Math.max(...times) : undefined;
};

export interface CompleteOptions {
  clock: Clock;
  settings: Pick<Settings, 'defaultRestSec' | 'restTimerForWarmups'>;
  last?: LastWeights;
  outcome?: 'made' | 'missed';
}

/**
 * The one button. Marks the current set done with the values shown, then restarts the countdown from
 * the maximum rest of the set just finished and moves on. After the last set of the workout, or a
 * warm-up while the warm-up timer is off, no countdown runs.
 */
export function completeSet(session: Session, o: CompleteOptions): Session {
  const at = current(session);
  const entry = at && session.entries[at.entryIndex];
  const set = at && entry?.sets[at.setIndex];
  if (!at || !entry || !set) return session;

  const eff = effective(set, entry.name, weightsInSession(session, o.last));
  const previous = latestCompletion(session);
  const done: SetResult = {
    ...set,
    reps: eff.reps,
    ...(eff.weightKg === undefined ? {} : { weightKg: eff.weightKg }),
    done: true,
    completedAt: o.clock.nowIso,
    ...(previous === undefined ? {} : { intervalSec: Math.max(0, Math.round((o.clock.nowMs - previous) / 1000)) }),
    ...(o.outcome ? { outcome: o.outcome } : {}),
  };
  const updated = replaceSet(session, at, () => done);
  const next = pendingAfter(updated, at);
  const timer =
    !next || (set.type === 'warmup' && !o.settings.restTimerForWarmups)
      ? { restStartedAt: undefined, restMinSec: undefined, restMaxSec: undefined }
      : (() => {
          const b = restBounds(set.planned?.restSec, o.settings.defaultRestSec);
          return { restStartedAt: o.clock.nowMs, restMinSec: b.min, restMaxSec: b.max };
        })();
  return touch(withRunner(updated, { ...(next ?? at), ...timer }), o.clock);
}

/** True when the current set is the last pending one: the button then reads "Finish workout". */
export function isLastSet(session: Session): boolean {
  const at = current(session);
  return at !== undefined && pendingAfter(session, at) === undefined;
}

export const anyPending = (session: Session): boolean => coords(session).some((c) => pendingAt(session, c));

// --- Editing on the day ---

const sameGroup = (a: SetResult, b: SetResult) =>
  a.type === b.type && JSON.stringify(a.planned) === JSON.stringify(b.planned);

export interface SetPatch {
  reps?: number | number[];
  /** `undefined` with the key present clears the weight (bodyweight). */
  weightKg?: number | undefined;
}

/** Plan values stay beside the actual ones. A weight change can go to the pending sets of the same prescription. */
export function editSet(session: Session, p: Position, patch: SetPatch, applyToRemaining: boolean, c: Clock): Session {
  const set = session.entries[p.entryIndex]?.sets[p.setIndex];
  if (!set) return session;
  const withWeight = (s: SetResult): SetResult => {
    const next = { ...s };
    // Anything that is not a number clears the weight: NaN would be written to files as null.
    if (patch.weightKg === undefined || !Number.isFinite(patch.weightKg)) delete next.weightKg;
    else next.weightKg = patch.weightKg;
    return next;
  };
  let result = replaceSet(session, p, (s) => {
    const next = 'weightKg' in patch ? withWeight(s) : { ...s };
    if (patch.reps !== undefined) next.reps = patch.reps;
    return next;
  });
  if ('weightKg' in patch && applyToRemaining) {
    result = replaceEntry(result, p.entryIndex, (e) => ({
      ...e,
      sets: e.sets.map((s, k) =>
        k > p.setIndex && !s.done && !s.skipped && sameGroup(s, set) ? withWeight(s) : s,
      ),
    }));
  }
  return touch(result, c);
}

export function setRpe(session: Session, p: Position, rpe: number | undefined, c: Clock): Session {
  return touch(
    replaceSet(session, p, (s) => {
      const { rpe: _old, ...rest } = s;
      return rpe === undefined ? rest : { ...rest, rpe };
    }),
    c,
  );
}

/** Manual correction: toggles a set without touching the countdown. */
export function toggleDone(session: Session, p: Position, c: Clock, last?: LastWeights): Session {
  const entry = session.entries[p.entryIndex];
  const set = entry?.sets[p.setIndex];
  if (!entry || !set) return session;
  if (set.done) {
    return normalize(
      touch(
        replaceSet(session, p, (s) => {
          const { completedAt: _c, intervalSec: _i, outcome: _o, ...rest } = s;
          return { ...rest, done: false };
        }),
        c,
      ),
    );
  }
  const eff = effective(set, entry.name, weightsInSession(session, last));
  return normalize(
    touch(
      replaceSet(session, p, (s) => ({
        ...s,
        reps: eff.reps,
        ...(eff.weightKg === undefined ? {} : { weightKg: eff.weightKg }),
        skipped: undefined,
        done: true,
        completedAt: c.nowIso,
      })),
      c,
    ),
  );
}

/** Only optional sets can be skipped; the countdown is not affected. */
export function skipSet(session: Session, p: Position, c: Clock): Session {
  const set = session.entries[p.entryIndex]?.sets[p.setIndex];
  if (!set || !set.optional || set.done) return session;
  return normalize(touch(replaceSet(session, p, (s) => ({ ...s, skipped: true })), c));
}

export function unskipSet(session: Session, p: Position, c: Clock): Session {
  return touch(
    replaceSet(session, p, (s) => {
      const { skipped: _s, ...rest } = s;
      return rest;
    }),
    c,
  );
}

/** Leaves the remaining sets not done and opens the next exercise; the countdown is not affected. */
export function skipEntry(session: Session, entryIndex: number, c: Clock): Session {
  const entry = session.entries[entryIndex];
  if (!entry) return session;
  const marked = replaceEntry(session, entryIndex, (e) => ({ ...e, skipped: true }));
  const next = pendingAfter(marked, { entryIndex, setIndex: entry.sets.length - 1 });
  return touch(next ? withRunner(marked, next) : marked, c);
}

export function unskipEntry(session: Session, entryIndex: number, c: Clock): Session {
  const unmarked = replaceEntry(session, entryIndex, ({ skipped: _s, ...e }) => e);
  const next = pendingAfter(unmarked, { entryIndex, setIndex: -1 }, true);
  return touch(next?.entryIndex === entryIndex ? withRunner(unmarked, next) : unmarked, c);
}

/** Adds a set (stored as `extra`) that repeats the last set of the exercise. */
export function addSet(session: Session, entryIndex: number, c: Clock): Session {
  const entry = session.entries[entryIndex];
  if (!entry) return session;
  const last = entry.sets.at(-1);
  const added: SetResult = {
    type: last?.type ?? 'work',
    extra: true,
    ...(last?.planned ? { planned: last.planned } : {}),
    ...(last?.weightKg === undefined ? {} : { weightKg: last.weightKg }),
    ...(last?.reps === undefined ? {} : { reps: last.reps }),
    done: false,
  };
  const result = replaceEntry(session, entryIndex, (e) => ({ ...e, sets: [...e.sets, added] }));
  return touch(normalize(result), c);
}

/** Only a set that is not yet done can be removed. */
export function removeSet(session: Session, p: Position, c: Clock): Session {
  const entry = session.entries[p.entryIndex];
  const set = entry?.sets[p.setIndex];
  if (!entry || !set || set.done) return session;
  const result = replaceEntry(session, p.entryIndex, (e) => ({ ...e, sets: e.sets.filter((_, k) => k !== p.setIndex) }));
  const at = position(session);
  // Removing a set above the current one moves the current set up by one, so the position follows it.
  const shifted = at.entryIndex === p.entryIndex && p.setIndex < at.setIndex ? at.setIndex - 1 : at.setIndex;
  const length = result.entries[at.entryIndex]?.sets.length ?? 1;
  const fixed = withRunner(result, { setIndex: Math.max(0, Math.min(shifted, length - 1)) });
  return touch(normalize(fixed), c);
}

/** Jump to any exercise; the order is only guidance. */
export function jumpToEntry(session: Session, entryIndex: number): Session {
  const entry = session.entries[entryIndex];
  if (!entry) return session;
  const next = pendingAfter(session, { entryIndex, setIndex: -1 }, true);
  const target = next?.entryIndex === entryIndex ? next : { entryIndex, setIndex: 0 };
  return withRunner(session, target);
}

export function makeCurrent(session: Session, p: Position): Session {
  return pendingAt(session, p) ? withRunner(session, p) : session;
}

export function finishSession(session: Session, c: Clock, extra: { note?: string; sessionRpe?: number }): Session {
  const { runner: _runner, ...rest } = session;
  return {
    ...rest,
    status: 'completed',
    finishedAt: c.nowIso,
    updatedAt: c.nowIso,
    ...(extra.note?.trim() ? { note: extra.note.trim() } : {}),
    ...(extra.sessionRpe === undefined ? {} : { sessionRpe: extra.sessionRpe }),
  };
}
