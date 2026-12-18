import type { Count, Exercise, Range, Reps, SetGroup } from './types';
import { strings } from '../config/strings';

const num = (n: number) => (Number.isFinite(n) ? String(Number(n.toFixed(3))) : '?');

export function formatRange(value: Range | Count): string {
  if (typeof value === 'number') return num(value);
  return value.min === value.max ? num(value.min) : `${num(value.min)}–${num(value.max)}`;
}

export function formatReps(reps: Reps): string {
  return Array.isArray(reps) ? `(${reps.map(num).join('+')})` : formatRange(reps);
}

/** The one spreadsheet-style notation used everywhere: `3–4 × 5 @ 87.5 kg`. */
export function formatSetGroup(group: SetGroup, exercise?: Exercise): string {
  let text = `${formatRange(group.count ?? 1)} × ${formatReps(group.reps)}`;
  if (group.weightKg !== undefined) text += ` @ ${formatRange(group.weightKg)} kg`;
  if (exercise?.perSide) text += ` ${strings.common.eachSide}`;
  return text;
}

export function formatSets(sets: SetGroup[], exercise?: Exercise): string {
  return sets.map((s) => formatSetGroup(s, exercise)).join(', ');
}
