import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { strings } from '../config/strings';
import type { Range, Reps } from '../domain/types';

const t = strings.editor;
const fmt = (n: number | undefined) => (n === undefined || Number.isNaN(n) ? '' : String(n));
const parse = (text: string) => (text.trim() === '' ? NaN : Number(text.replace(',', '.')));

export function TextField(p: {
  label: string;
  value: string;
  onInput: (value: string) => void;
  multiline?: boolean;
  hint?: string;
}) {
  const id = useId();
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      {p.multiline ? (
        <textarea id={id} rows={3} value={p.value} onInput={(e) => p.onInput(e.currentTarget.value)} />
      ) : (
        <input id={id} type="text" value={p.value} onInput={(e) => p.onInput(e.currentTarget.value)} />
      )}
      {p.hint && <small class="muted">{p.hint}</small>}
    </div>
  );
}

/** Keeps what the user typed ("10." and so on) and reports NaN for an empty or invalid entry. */
export function NumberInput(p: {
  label: string;
  value: number | undefined;
  onChange: (value: number) => void;
  integer?: boolean;
}) {
  const [text, setText] = useState(fmt(p.value));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // An emptied field stays empty while it is being retyped, even if the value falls back to the plan's.
    if (text.trim() === '' && document.activeElement === input.current) return;
    if (!Object.is(parse(text), p.value ?? NaN)) setText(fmt(p.value));
  }, [p.value]);
  const bad = text.trim() !== '' && Number.isNaN(parse(text));
  return (
    <input
      ref={input}
      class="num"
      type="text"
      inputMode={p.integer ? 'numeric' : 'decimal'}
      aria-label={p.label}
      aria-invalid={bad || text.trim() === '' ? 'true' : undefined}
      value={text}
      onInput={(e) => {
        setText(e.currentTarget.value);
        p.onChange(parse(e.currentTarget.value));
      }}
      // Selected on focus, so that typing replaces the number.
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => text.trim() === '' && setText(fmt(p.value))}
    />
  );
}

export function NumberField(p: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  integer?: boolean;
  hint?: string;
}) {
  return (
    <div class="field">
      <span class="lbl">{p.label}</span>
      <NumberInput label={p.label} value={p.value} onChange={p.onChange} integer={p.integer} />
      {p.hint && <small class="muted">{p.hint}</small>}
    </div>
  );
}

export function Select<T extends string>(p: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      <select id={id} value={p.value} onChange={(e) => p.onChange(e.currentTarget.value as T)}>
        {p.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Check(p: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label class="check">
      <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.currentTarget.checked)} />
      <span>{p.label}</span>
    </label>
  );
}

type Mode = 'none' | 'single' | 'range';

/** A number, or { min, max }; optionally unset. Used for weight, rest and number of sets. */
export function RangeField(p: {
  label: string;
  value: Range | undefined;
  onChange: (value: Range | undefined) => void;
  allowNone?: boolean;
  integer?: boolean;
  defaultValue?: number;
  hint?: string;
}) {
  const v = p.value;
  const mode: Mode = v === undefined ? 'none' : typeof v === 'number' ? 'single' : 'range';
  const setMode = (m: Mode) => {
    const base = v === undefined ? (p.defaultValue ?? 1) : typeof v === 'number' ? v : v.min;
    if (m === 'none') p.onChange(undefined);
    else if (m === 'single') p.onChange(base);
    else p.onChange({ min: base, max: typeof v === 'object' ? v.max : base });
  };
  const options: { value: Mode; label: string }[] = [
    ...(p.allowNone ? [{ value: 'none' as const, label: t.mode.none }] : []),
    { value: 'single', label: t.mode.single },
    { value: 'range', label: t.mode.range },
  ];
  return (
    <div class="field" role="group" aria-label={p.label}>
      <span class="lbl">{p.label}</span>
      <div class="row">
        <select
          aria-label={`${p.label}: ${t.type}`}
          value={mode}
          onChange={(e) => setMode(e.currentTarget.value as Mode)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {typeof v === 'number' && (
          <NumberInput label={p.label} value={v} integer={p.integer} onChange={p.onChange} />
        )}
        {typeof v === 'object' && (
          <>
            <NumberInput
              label={`${p.label} ${t.min}`}
              value={v.min}
              integer={p.integer}
              onChange={(min) => p.onChange({ min, max: v.max })}
            />
            <span aria-hidden="true">–</span>
            <NumberInput
              label={`${p.label} ${t.max}`}
              value={v.max}
              integer={p.integer}
              onChange={(max) => p.onChange({ min: v.min, max })}
            />
          </>
        )}
      </div>
      {p.hint && <small class="muted">{p.hint}</small>}
    </div>
  );
}

/** Reps: one number, a range, or one number per part of a complex. */
export function RepsField(p: { value: Reps; parts?: string[]; onChange: (value: Reps) => void }) {
  const hasParts = (p.parts?.length ?? 0) >= 2;
  if (Array.isArray(p.value)) {
    const reps = p.value;
    if (!hasParts) {
      return (
        <div class="field">
          <span class="lbl">{t.reps}</span>
          <button type="button" class="button secondary" onClick={() => p.onChange(reps[0] ?? 1)}>
            {t.repsSingle}
          </button>
        </div>
      );
    }
    return (
      <div class="field" role="group" aria-label={t.reps}>
        <span class="lbl">{t.reps}</span>
        <div class="row">
          {reps.map((n, i) => (
            <label key={i} class="part">
              <span>{p.parts?.[i] ?? `Part ${i + 1}`}</span>
              <NumberInput
                label={t.repsPart(p.parts?.[i] ?? `${i + 1}`)}
                value={n}
                integer
                onChange={(x) => p.onChange(reps.map((r, k) => (k === i ? x : r)))}
              />
            </label>
          ))}
        </div>
      </div>
    );
  }
  if (hasParts) {
    return (
      <div class="field">
        <span class="lbl">{t.reps}</span>
        <button
          type="button"
          class="button secondary"
          onClick={() => p.onChange(Array<number>(p.parts?.length ?? 2).fill(1))}
        >
          {t.repsPerPart}
        </button>
      </div>
    );
  }
  return (
    <RangeField
      label={t.reps}
      value={p.value}
      integer
      onChange={(v) => p.onChange(v ?? 1)}
    />
  );
}
