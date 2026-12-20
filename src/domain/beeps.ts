import { BEEP_LEADS_SEC } from '../config/audio';

export interface Cue {
  /** Elapsed seconds since the rest started. */
  at: number;
  kind: 'beep' | 'end';
}

const key = (n: number) => Math.round(n * 1000) / 1000;

/**
 * The cues of one rest. Around both the minimum and the maximum (once if equal): a beep 30 s, 20 s and 10 s
 * before, one every second for the last 5 s, and a longer end tone at the point itself. Cues at or
 * before the start are dropped, cues on the same second are merged (an end tone wins), and nothing
 * sounds after the maximum.
 */
export function beepOffsets(minSec: number, maxSec: number): Cue[] {
  const cues = new Map<number, Cue>();
  for (const end of new Set([key(minSec), key(maxSec)])) {
    for (const lead of BEEP_LEADS_SEC) {
      const at = key(end - lead);
      if (at > 0 && !cues.has(at)) cues.set(at, { at, kind: 'beep' });
    }
    if (end > 0) cues.set(end, { at: end, kind: 'end' });
  }
  return [...cues.values()].sort((a, b) => a.at - b.at);
}

/** Cues with `from < at <= to`: those that fell due between two ticks. */
export const cuesBetween = (cues: Cue[], from: number, to: number): Cue[] =>
  cues.filter((c) => c.at > from && c.at <= to);
