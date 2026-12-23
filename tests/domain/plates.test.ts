import { describe, expect, it } from 'vitest';
import { sanitizeSettings } from '../../src/domain/backup';
import { changePlates, loadBar, PLATE_SIZES } from '../../src/domain/plates';
import { DEFAULT_SETTINGS } from '../../src/domain/settings';

const std = { barKg: 20, collarKg: 0, plates: PLATE_SIZES };

describe('loadBar', () => {
  it('loads heaviest first with the fewest plates', () => {
    expect(loadBar(100, std)?.perSide).toEqual([25, 15]);
    expect(loadBar(102.5, std)?.perSide).toEqual([25, 15, 1.25]);
    expect(loadBar(65, std)?.perSide).toEqual([20, 2.5]);
    expect(loadBar(87.5, std)).toMatchObject({ perSide: [25, 5, 2.5, 1.25], shortKg: 0 });
  });
  it('counts the collars and the bar', () => {
    expect(loadBar(100, { ...std, collarKg: 2.5 })?.perSide).toEqual([25, 10, 2.5]);
    expect(loadBar(55, { ...std, barKg: 15 })?.perSide).toEqual([20]);
  });
  it('knows an empty bar from a weight below it', () => {
    expect(loadBar(20, std)).toMatchObject({ perSide: [], totalKg: 20 });
    expect(loadBar(15, std)).toBeUndefined();
    expect(loadBar(Number.NaN, std)).toBeUndefined();
  });
  it('finds combinations a greedy choice misses, and says how far short it is', () => {
    expect(loadBar(100, { ...std, plates: [25, 20] })).toMatchObject({ perSide: [20, 20], shortKg: 0 });
    expect(loadBar(101, { ...std, plates: [20, 25] })).toMatchObject({ perSide: [20, 20], totalKg: 100, shortKg: 1 });
    expect(loadBar(60, { ...std, plates: [] })).toMatchObject({ perSide: [], totalKg: 20, shortKg: 40 });
  });
});

describe('changePlates', () => {
  it('takes off from the outside down to the first difference', () => {
    expect(changePlates([25, 15, 2.5], [25, 15, 2.5])).toEqual({ off: [], on: [] });
    expect(changePlates([25, 5], [25, 10])).toEqual({ off: [5], on: [10] });
    expect(changePlates([20, 5], [25, 5])).toEqual({ off: [5, 20], on: [25, 5] });
  });
});

describe('plate settings', () => {
  it('keeps only known, well-formed values', () => {
    const s = sanitizeSettings({ barKg: 15, collarKg: -1, plates: [5, 999, 'x', 25], noBarExercises: ['a', 3] });
    expect(s).toMatchObject({ barKg: 15, collarKg: 0, plates: [25, 5], noBarExercises: ['a'], showPlates: true });
    expect(sanitizeSettings({})?.plates).toEqual(DEFAULT_SETTINGS.plates);
  });
});
