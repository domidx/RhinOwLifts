import type { TrainingLog } from './types';

/**
 * Versions up to 1.1.0 could store a cleared weight as NaN, which JSON writes as null. Both make the
 * log fail validation, so the weight is dropped: the set then counts as having none.
 */
export function repairLog<T extends Pick<TrainingLog, 'sessions'>>(log: T): T {
  const bad = (s: { weightKg?: unknown }) => s.weightKg !== undefined && !Number.isFinite(s.weightKg);
  if (!log.sessions?.some((x) => x.entries?.some((e) => e.sets?.some(bad)))) return log;
  return {
    ...log,
    sessions: log.sessions.map((x) => ({
      ...x,
      entries: x.entries.map((e) => ({
        ...e,
        sets: e.sets.map((s) => {
          if (!bad(s)) return s;
          const { weightKg: _bad, ...rest } = s;
          return rest;
        }),
      })),
    })),
  };
}
