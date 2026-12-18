import type { Range } from './types';

export interface RestBounds {
  min: number;
  max: number;
}

/** First that exists: set group rest, exercise default rest, plan default rest. */
export const resolveRest = (...candidates: (Range | undefined)[]): Range | undefined =>
  candidates.find((c) => c !== undefined);

/** A single number n means min = max = n. The app setting is the last fallback. */
export function restBounds(range: Range | undefined, fallbackSec: number): RestBounds {
  if (range === undefined) return { min: fallbackSec, max: fallbackSec };
  if (typeof range === 'number') return { min: range, max: range };
  return { min: Math.min(range.min, range.max), max: Math.max(range.min, range.max) };
}

export type RestPhase = 'waiting' | 'ready' | 'over';

/** Neutral until the minimum, ready from the minimum, over from the maximum. */
export const restPhase = (elapsedSec: number, b: RestBounds): RestPhase =>
  elapsedSec >= b.max ? 'over' : elapsedSec >= b.min ? 'ready' : 'waiting';

/** `1:30`, `0:00`, `−0:12`. Rounds up, so the display changes on the second a beep sounds. */
export function formatCountdown(remainingSec: number): string {
  const whole = Math.ceil(remainingSec - 1e-9);
  const abs = Math.abs(whole);
  const text = `${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
  return whole < 0 ? `−${text}` : text;
}

/** `42:05`, or `1:02:05` past an hour. */
export function formatElapsed(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
