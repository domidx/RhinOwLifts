import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { strings } from '../config/strings';
import type { WeekKind } from '../domain/types';

const t = strings.load;

export interface ChartWeek {
  kind: WeekKind;
  planned?: number;
  done?: number;
  /** What is read out for the week. */
  text: string;
}

const HEIGHT = 190;
const LEFT = 46;
const TOP = 10;
const BOTTOM = 36;
/** Narrower than this and the columns can no longer be tapped; the chart scrolls instead. */
const MIN_COLUMN = 26;

/** Round tick values covering `min` to `max`. */
export function ticks(min: number, max: number): number[] {
  const span = max - min || Math.abs(max) || 1;
  const rough = span / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= rough) ?? 10) * power;
  const from = Math.floor(min / step) * step;
  const to = Math.ceil(max / step) * step || step;
  return Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
}

const short = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(Math.round(n * 10) / 10));

/** A rectangle standing on the baseline with a rounded top. */
const bar = (x: number, y: number, w: number, base: number) => {
  const r = Math.min(4, w / 2, base - y);
  return `M${x},${base}V${y + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${base}z`;
};

/**
 * One measure per week, planned beside done. Bars compare amounts from zero; the line shows how a
 * level rises and falls. A week is picked by tapping it, and its values are read out underneath.
 */
export function WeekChart(p: {
  title: string;
  kind: 'bars' | 'line';
  weeks: ChartWeek[];
  compare: boolean;
  selected: number;
  onSelect: (week: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(320);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setAvailable(el.clientWidth || 320);
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, []);

  const n = p.weeks.length;
  const column = Math.max(MIN_COLUMN, Math.min(160, (available - LEFT) / Math.max(n, 1)));
  const width = LEFT + column * n;
  const values = p.weeks.flatMap((w) => [w.planned, w.done].filter((v): v is number => v !== undefined));
  if (!values.length) return <p class="muted">{t.noWeights}</p>;
  const top = Math.max(...values);
  const bottom = p.kind === 'bars' ? 0 : Math.min(...values) * 0.9;
  const marks = ticks(bottom, top);
  const lo = marks[0] as number;
  const hi = marks[marks.length - 1] as number;
  const base = HEIGHT - BOTTOM;
  const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - TOP);
  const mid = (i: number) => LEFT + column * i + column / 2;
  const barWidth = Math.min(28, (column - 8) / (p.compare ? 2 : 1));
  const main = p.compare ? 'done' : 'solo';

  /** A line is broken where a week has no value. */
  const path = (key: 'planned' | 'done') =>
    p.weeks
      .map((w, i) => (w[key] === undefined ? '' : `${p.weeks[i - 1]?.[key] === undefined ? 'M' : 'L'}${mid(i)},${y(w[key])}`))
      .join('');

  return (
    <figure class="week-chart">
      <div class="scroll" ref={box}>
        <svg width={width} height={HEIGHT} role="group" aria-label={p.title}>
          {p.weeks.map(
            (w, i) =>
              w.kind !== 'normal' && <rect key={i} class={`band ${w.kind}`} x={LEFT + column * i + 1} y={TOP} width={column - 2} height={base - TOP} />,
          )}
          {marks.map((v) => (
            <g key={v}>
              <line class="grid" x1={LEFT} x2={width} y1={y(v)} y2={y(v)} />
              <text class="axis" x={LEFT - 6} y={y(v) + 4} text-anchor="end">
                {short(v)}
              </text>
            </g>
          ))}
          {p.kind === 'bars' ? (
            p.weeks.map((w, i) => (
              <g key={i}>
                {p.compare && w.planned !== undefined && w.planned > 0 && (
                  <path class="bar planned" d={bar(mid(i) - barWidth - 1, y(w.planned), barWidth, base)} />
                )}
                {(() => {
                  const v = p.compare ? w.done : w.planned;
                  return v !== undefined && v > 0 && <path class={`bar ${main}`} d={bar(p.compare ? mid(i) + 1 : mid(i) - barWidth / 2, y(v), barWidth, base)} />;
                })()}
              </g>
            ))
          ) : (
            <>
              <path class={`line ${p.compare ? 'planned' : 'solo'}`} d={path('planned')} />
              {p.compare && <path class="line done" d={path('done')} />}
              {p.weeks.map((w, i) => (
                <g key={i}>
                  {w.planned !== undefined && <circle class={`dot ${p.compare ? 'planned' : 'solo'}`} cx={mid(i)} cy={y(w.planned)} r="5" />}
                  {p.compare && w.done !== undefined && <circle class="dot done" cx={mid(i)} cy={y(w.done)} r="4" />}
                </g>
              ))}
            </>
          )}
          {p.weeks.map((w, i) => (
            <g key={i}>
              <text class="axis" x={mid(i)} y={base + 15} text-anchor="middle">
                {i + 1}
              </text>
              {w.kind !== 'normal' && (
                <text class={`axis kind ${w.kind}`} x={mid(i)} y={base + 30} text-anchor="middle">
                  {t.kindLetter[w.kind]}
                </text>
              )}
              <rect
                class={`hit${i === p.selected ? ' on' : ''}`}
                x={LEFT + column * i}
                y={TOP}
                width={column}
                height={base - TOP + BOTTOM - 2}
                role="button"
                tabIndex={0}
                aria-label={w.text}
                aria-pressed={i === p.selected}
                onClick={() => p.onSelect(i)}
                onMouseEnter={() => p.onSelect(i)}
                onFocus={() => p.onSelect(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    p.onSelect(i);
                  }
                }}
              />
            </g>
          ))}
        </svg>
      </div>
      <p class="readout" aria-live="polite">
        {p.weeks[p.selected]?.text}
      </p>
    </figure>
  );
}
