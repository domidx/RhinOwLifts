import { formatRange, formatReps } from '../domain/format';
import type { SetResult } from '../domain/types';

/** `5 @ 102.5 kg`, `(1+1) @ 60 kg` or `8` for a set without weight. */
const text = (reps: Parameters<typeof formatReps>[0] | undefined, kg: string | undefined) =>
  [reps === undefined ? '' : formatReps(reps), kg === undefined ? '' : `@ ${kg} kg`].filter(Boolean).join(' ');

export const plannedText = (set: SetResult): string =>
  text(set.planned?.reps, set.planned?.weightKg === undefined ? undefined : formatRange(set.planned.weightKg));

export const actualText = (set: SetResult): string =>
  text(set.reps, set.weightKg === undefined ? undefined : String(set.weightKg));

/** `1:32` for a number of seconds. */
export const mmss = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
