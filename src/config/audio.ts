// Rest-timer sounds. All tunable values live here.
export const AUDIO = {
  beep: { frequencyHz: 880, durationSec: 0.12 },
  /** Longer and higher than a beep. */
  end: { frequencyHz: 1320, durationSec: 0.6 },
  /** Seconds of fade at the start and end of each tone, so it does not click. */
  fadeSec: 0.01,
  /** Peak gain at volume 1. */
  peakGain: 0.5,
  vibrationBeepMs: 60,
  vibrationEndMs: 400,
} as const;

/** Seconds before each end point at which a beep sounds: 30, 20, then every second for the last 10. */
export const BEEP_LEADS_SEC = [30, 20, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1] as const;

/** A cue that was due this many seconds ago is still played after returning to the app. */
export const LATE_CUE_GRACE_SEC = 1;
