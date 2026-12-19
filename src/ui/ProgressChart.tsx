import { strings } from '../config/strings';
import { formatDate } from '../domain/dates';
import type { ChartPoint } from '../domain/history';

const t = strings.exerciseHistory;
const W = 320;
const H = 180;
const PAD = { l: 44, r: 12, t: 12, b: 28 };

/** A line chart of weight over time. Colours come from the theme; the results list below is its text form. */
export function ProgressChart({ points }: { points: ChartPoint[] }) {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return <p class="muted">{t.chartNeedsTwo}</p>;
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const x0 = day(first.date);
  const x1 = day(last.date);
  const lo = Math.min(...points.map((p) => p.weightKg));
  const hi = Math.max(...points.map((p) => p.weightKg));
  const pad = (hi - lo || hi || 1) * 0.15;
  const yMin = Math.max(0, lo - pad);
  const yMax = hi + pad;
  const x = (d: string) => PAD.l + ((day(d) - x0) / (x1 - x0 || 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - ((v - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b);
  const ticks = [yMin + (yMax - yMin) * 0.1, (yMin + yMax) / 2, yMax - (yMax - yMin) * 0.1].map((v) => Math.round(v * 2) / 2);
  const label = t.chartLabel(String(first.weightKg), String(last.weightKg), formatDate(first.date), formatDate(last.date));
  return (
    <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <title>{t.chartTitle}</title>
      {ticks.map((v) => (
        <g key={v}>
          <line class="grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
          <text class="axis" x={PAD.l - 6} y={y(v) + 4} text-anchor="end">
            {v}
          </text>
        </g>
      ))}
      <polyline class="line" fill="none" points={points.map((p) => `${x(p.date)},${y(p.weightKg)}`).join(' ')} />
      {points.map((p) => (
        <circle key={p.date} class="dot" cx={x(p.date)} cy={y(p.weightKg)} r="4">
          <title>{`${formatDate(p.date)}: ${p.weightKg} kg`}</title>
        </circle>
      ))}
      <text class="axis" x={PAD.l} y={H - 8} text-anchor="start">
        {formatDate(first.date)}
      </text>
      <text class="axis" x={W - PAD.r} y={H - 8} text-anchor="end">
        {formatDate(last.date)}
      </text>
    </svg>
  );
}
