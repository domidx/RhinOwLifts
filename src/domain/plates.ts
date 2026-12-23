// Which plates go on each end of the bar for a given total weight.

/** Plate sizes the app knows, heaviest first. */
export const PLATE_SIZES = [25, 20, 15, 10, 5, 2.5, 2, 1.5, 1.25, 1, 0.5] as const;

export interface BarSetup {
  barKg: number;
  /** One collar; there is one on each end. */
  collarKg: number;
  /** Plate sizes available, in any order. Pairs are assumed to be unlimited. */
  plates: readonly number[];
}

export interface Loading {
  /** One end of the bar, from the inside out. */
  perSide: number[];
  /** What these plates, the bar and the collars weigh together. */
  totalKg: number;
  /** How far that falls short of the weight asked for; 0 when it is exact. */
  shortKg: number;
}

// Whole grams keep the arithmetic exact.
const grams = (kg: number) => Math.round(kg * 1000);
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * The closest loading that does not exceed `totalKg`, with the fewest plates and, among those, the
 * heaviest first. A greedy choice is not enough when some sizes are missing (25 and 20 only: 40 is
 * 20 + 20). Undefined when the weight is below the empty bar with its collars.
 */
export function loadBar(totalKg: number, setup: BarSetup): Loading | undefined {
  const empty = grams(setup.barKg) + 2 * grams(setup.collarKg);
  const spare = grams(totalKg) - empty;
  if (!Number.isFinite(spare) || spare < 0) return undefined;

  const sizes = [...new Set(setup.plates.map(grams))].filter((g) => g > 0).sort((a, b) => b - a);
  const unit = sizes.reduce(gcd, 0);
  let perSide: number[] = [];
  if (unit > 0) {
    // Far beyond any real bar; it only stops a mistyped weight from freezing the screen.
    const target = Math.min(Math.floor(spare / 2 / unit), 20_000);
    const count = new Array<number>(target + 1).fill(Infinity);
    const pick = new Array<number>(target + 1).fill(0);
    count[0] = 0;
    for (let v = 1; v <= target; v += 1)
      for (const size of sizes) {
        const rest = v - size / unit;
        if (rest >= 0 && (count[rest] as number) + 1 < (count[v] as number)) {
          count[v] = (count[rest] as number) + 1;
          pick[v] = size;
        }
      }
    let v = target;
    while (v > 0 && count[v] === Infinity) v -= 1;
    for (; v > 0; v -= (pick[v] as number) / unit) perSide.push((pick[v] as number) / 1000);
    perSide = perSide.sort((a, b) => b - a);
  }

  const total = empty + 2 * perSide.reduce((sum, kg) => sum + grams(kg), 0);
  return { perSide, totalKg: total / 1000, shortKg: (grams(totalKg) - total) / 1000 };
}

/**
 * What to take off and put on one end to get from one loading to the next. Plates come off from the
 * outside, so everything outside the first difference has to come off and may go back on.
 */
export function changePlates(from: number[], to: number[]): { off: number[]; on: number[] } {
  let same = 0;
  while (same < from.length && same < to.length && from[same] === to[same]) same += 1;
  return { off: from.slice(same).reverse(), on: to.slice(same) };
}
