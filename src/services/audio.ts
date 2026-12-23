import { AUDIO, LATE_CUE_GRACE_SEC } from '../config/audio';
import { cuesBetween, type Cue } from '../domain/beeps';

/** The slice of the Web Audio API that is used, so tests can supply a stand-in. */
export interface AudioLike {
  currentTime: number;
  state: string;
  destination: unknown;
  resume(): Promise<void>;
  createOscillator(): {
    frequency: { value: number };
    connect(n: unknown): void;
    start(t: number): void;
    stop(t: number): void;
    onended: (() => void) | null;
  };
  createGain(): {
    gain: { setValueAtTime(v: number, t: number): void; linearRampToValueAtTime(v: number, t: number): void };
    connect(n: unknown): void;
  };
}

declare global {
  interface Navigator {
    audioSession?: { type: string };
  }
  interface Window {
    __rhinowliftsAudio?: () => AudioLike;
  }
}

export interface RestPlayerOptions {
  sound: boolean;
  volume: number;
  vibration: boolean;
  soundInSilentMode: boolean;
}

/**
 * Plays the cues of one rest. The context is created and resumed inside the press that starts a rest
 * (a user gesture, which iOS requires), and every cue is scheduled on the audio clock so that the beeps
 * stay on time while the page is in the background. Pressing again, undoing or leaving cancels all of it.
 */
export class RestPlayer {
  private ctx: AudioLike | undefined;
  private nodes: { stop(t: number): void }[] = [];
  private cues: Cue[] = [];
  private startedAt = 0;
  private lastTick = 0;
  /** True when the browser would not let the context run, so the screen can offer "Tap to enable sound". */
  blocked = false;

  constructor(private opts: () => RestPlayerOptions) {}

  private context(): AudioLike | undefined {
    if (this.ctx) return this.ctx;
    try {
      const make = window.__rhinowliftsAudio;
      const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as
        | (new () => AudioLike)
        | undefined;
      this.ctx = make ? make() : Ctor ? new Ctor() : undefined;
    } catch {
      this.ctx = undefined;
    }
    return this.ctx;
  }

  private token = 0;

  /** Call from a tap. Safe to call again to retry after the browser blocked sound. */
  unlock(): Promise<void> {
    const o = this.opts();
    if (o.soundInSilentMode && navigator.audioSession) navigator.audioSession.type = 'playback';
    const ctx = o.sound ? this.context() : undefined;
    if (!ctx) return Promise.resolve();
    return ctx.resume().then(
      () => {
        this.blocked = ctx.state !== 'running';
      },
      () => {
        this.blocked = true;
      },
    );
  }

  /** Starts a rest that began `elapsedSec` ago (0 for a press, more after returning to the app). */
  start(cues: Cue[], elapsedSec: number): void {
    this.cancel();
    const token = ++this.token;
    this.cues = cues;
    this.startedAt = Date.now() - elapsedSec * 1000;
    this.lastTick = elapsedSec;
    const run = () => {
      if (token !== this.token) return;
      const now = (Date.now() - this.startedAt) / 1000;
      // A cue that fell due a moment ago, for example while the screen was off, still plays.
      this.schedule(cues.filter((c) => c.at > now - LATE_CUE_GRACE_SEC), now);
    };
    // The resume must be requested inside the tap; scheduling waits for it to finish.
    void this.unlock().then(run);
  }

  private schedule(cues: Cue[], elapsedSec: number): void {
    const o = this.opts();
    const ctx = o.sound ? this.context() : undefined;
    if (!ctx || ctx.state !== 'running') return;
    for (const cue of cues) {
      const tone = cue.kind === 'end' ? AUDIO.end : AUDIO.beep;
      const when = ctx.currentTime + Math.max(0, cue.at - elapsedSec);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const peak = AUDIO.peakGain * Math.min(1, Math.max(0, o.volume));
      osc.frequency.value = tone.frequencyHz;
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(peak, when + AUDIO.fadeSec);
      gain.gain.setValueAtTime(peak, when + tone.durationSec - AUDIO.fadeSec);
      gain.gain.linearRampToValueAtTime(0, when + tone.durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(when);
      osc.stop(when + tone.durationSec);
      this.nodes.push(osc);
    }
  }

  /**
   * Called a few times a second while a rest runs. Vibrates on cues, and when the browser has suspended
   * the audio context, tries to resume it and schedules the remaining cues again.
   */
  tick(): void {
    if (!this.cues.length) return;
    const now = (Date.now() - this.startedAt) / 1000;
    const due = cuesBetween(this.cues, this.lastTick, now);
    this.lastTick = now;
    const o = this.opts();
    if (!due.length) return;
    if (o.vibration && navigator.vibrate) {
      navigator.vibrate(due.some((c) => c.kind === 'end') ? AUDIO.vibrationEndMs : AUDIO.vibrationBeepMs);
    }
    const ctx = this.ctx;
    if (o.sound && ctx && ctx.state !== 'running') {
      this.blocked = true;
      void ctx.resume().then(
        () => {
          this.blocked = ctx.state !== 'running';
          // The clock stood still while suspended, so anything scheduled earlier would be late.
          if (!this.blocked && this.cues.length) this.start(this.cues, (Date.now() - this.startedAt) / 1000);
        },
        () => undefined,
      );
    }
  }

  cancel(): void {
    this.token += 1;
    for (const n of this.nodes) {
      try {
        n.stop(0);
      } catch {
        /* already finished */
      }
    }
    this.nodes = [];
    this.cues = [];
  }
}
