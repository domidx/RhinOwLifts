import { strings } from '../../config/strings';
import type { EffectiveSet, SetPatch } from '../../domain/runner';
import { NumberInput } from '../fields';

const t = strings.session;
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Reps and weight of one set, with steppers sized for a gloved or sweaty thumb. */
export function SetFields(p: {
  value: EffectiveSet;
  parts?: string[];
  stepKg: number;
  lastHint?: string;
  onChange: (patch: SetPatch) => void;
}) {
  const { reps, weightKg } = p.value;
  return (
    <div class="set-fields">
      {Array.isArray(reps) ? (
        <div class="stepper-group" role="group" aria-label={t.reps}>
          {reps.map((n, i) => (
            <Stepper
              key={i}
              label={t.part(p.parts?.[i] ?? String(i + 1))}
              value={n}
              step={1}
              integer
              min={0}
              onChange={(v) => v !== undefined && p.onChange({ reps: reps.map((x, k) => (k === i ? v : x)) })}
            />
          ))}
        </div>
      ) : (
        <Stepper label={t.reps} value={reps} step={1} integer min={0} onChange={(v) => v !== undefined && p.onChange({ reps: v })} />
      )}
      <Stepper
        label={t.weight}
        value={weightKg}
        step={p.stepKg}
        min={0}
        optional
        onChange={(v) => p.onChange({ weightKg: v })}
      />
      {p.lastHint && <small class="muted">{p.lastHint}</small>}
    </div>
  );
}

export function Stepper(p: {
  label: string;
  /** Visible caption, when shorter than the accessible name. */
  text?: string;
  value: number | undefined;
  step: number;
  min: number;
  integer?: boolean;
  /** An empty value clears the number (bodyweight). */
  optional?: boolean;
  onChange: (value: number | undefined) => void;
}) {
  const change = (delta: number) => p.onChange(Math.max(p.min, round((p.value ?? 0) + delta)));
  return (
    <div class="stepper" role="group" aria-label={p.label}>
      <span class="lbl">{p.text ?? p.label}</span>
      <div class="row tight">
        <button type="button" class="icon-btn" aria-label={`${p.label} −`} onClick={() => change(-p.step)}>
          −
        </button>
        <NumberInput
          label={p.label}
          value={p.value}
          integer={p.integer}
          onChange={(v) => {
            if (Number.isFinite(v) && v >= p.min && (!p.integer || Number.isInteger(v))) p.onChange(v);
            else if (p.optional && Number.isNaN(v)) p.onChange(undefined);
          }}
        />
        <button type="button" class="icon-btn" aria-label={`${p.label} +`} onClick={() => change(p.step)}>
          +
        </button>
      </div>
    </div>
  );
}
