import { describe, expect, it } from 'vitest';
import { beepOffsets, cuesBetween } from '../../src/domain/beeps';
import { formatCountdown, formatElapsed, restBounds, restPhase, resolveRest } from '../../src/domain/rest';

const at = (min: number, max: number) => beepOffsets(min, max).map((c) => `${c.at}${c.kind === 'end' ? 'E' : ''}`);

describe('beepOffsets', () => {
  it('matches the worked example, rest 60-120', () => {
    expect(at(60, 120)).toEqual([
      '30', '40', '50', '51', '52', '53', '54', '55', '56', '57', '58', '59', '60E',
      '90', '100', '110', '111', '112', '113', '114', '115', '116', '117', '118', '119', '120E',
    ]);
  });
  it('uses one set of cues when min equals max', () => {
    expect(beepOffsets(60, 60)).toHaveLength(13);
    expect(at(60, 60).at(-1)).toBe('60E');
  });
  it('drops cues at or before the start for short rests', () => {
    expect(at(20, 20)).toEqual(['10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20E']);
    expect(at(30, 30)[0]).toBe('10');
  });
  it('merges cues on the same second, the end tone winning', () => {
    const cues = beepOffsets(60, 65);
    const seconds = cues.map((c) => c.at);
    expect(new Set(seconds).size).toBe(seconds.length);
    expect(cues.find((c) => c.at === 60)?.kind).toBe('end');
    expect(cues.at(-1)).toEqual({ at: 65, kind: 'end' });
  });
  it('never sounds after the maximum', () => {
    expect(Math.max(...beepOffsets(60, 120).map((c) => c.at))).toBe(120);
  });
  it('picks the cues that fell due between two ticks', () => {
    const cues = beepOffsets(60, 120);
    expect(cuesBetween(cues, 58.2, 60.1).map((c) => c.at)).toEqual([59, 60]);
    expect(cuesBetween(cues, 60, 60)).toEqual([]);
  });
});

describe('rest helpers', () => {
  it('resolves in order and falls back to the setting', () => {
    expect(resolveRest(undefined, 60, { min: 90, max: 150 })).toBe(60);
    expect(restBounds(undefined, 90)).toEqual({ min: 90, max: 90 });
    expect(restBounds(75, 90)).toEqual({ min: 75, max: 75 });
    expect(restBounds({ min: 150, max: 210 }, 90)).toEqual({ min: 150, max: 210 });
  });
  it('names the phase by time, not only colour', () => {
    const b = { min: 60, max: 120 };
    expect([restPhase(10, b), restPhase(60, b), restPhase(119, b), restPhase(120, b)]).toEqual([
      'waiting', 'ready', 'ready', 'over',
    ]);
  });
  it('formats time', () => {
    expect(formatCountdown(90)).toBe('1:30');
    expect(formatCountdown(0.4)).toBe('0:01');
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-12)).toBe('−0:12');
    expect(formatElapsed(65)).toBe('1:05');
    expect(formatElapsed(3725)).toBe('1:02:05');
  });
});
