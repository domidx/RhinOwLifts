import { strings } from '../config/strings';
import { formatDate } from '../domain/dates';
import { formatSets } from '../domain/format';
import { hasKey } from '../domain/planEdit';
import type { PrepEntry, PrepRow, PrepValues } from '../domain/prep';
import type { Exercise, Plan, TrainingDay } from '../domain/types';
import { NumberInput } from './fields';

const t = strings.prep;

/** "4 × 6 @ 80 kg" for the sets done last time, one item per run of equal sets. */
function summary(sets: NonNullable<PrepEntry['last']>['sets']): string {
  const out: { n: number; text: string }[] = [];
  for (const s of sets) {
    const reps = Array.isArray(s.reps) ? `(${s.reps.join('+')})` : String(s.reps ?? 0);
    const text = s.weightKg === undefined ? reps : `${reps} @ ${s.weightKg} kg`;
    const previous = out.at(-1);
    if (previous?.text === text) previous.n += 1;
    else out.push({ n: 1, text });
  }
  return out.map((r) => `${r.n} × ${r.text}`).join(', ');
}

function Row(p: { row: PrepRow; label: string; parts?: string[]; onChange: (patch: Partial<PrepValues>) => void; onClear: (field: keyof PrepValues) => void }) {
  const { group, values } = p.row;
  const number = (field: 'sets' | 'weightKg', v: number) => {
    if (Number.isNaN(v)) p.onClear(field);
    else if (field === 'weightKg' && v >= 0 && v <= 1000) p.onChange({ weightKg: v });
    else if (field === 'sets' && Number.isInteger(v) && v >= 1 && v <= 30) p.onChange({ sets: v });
  };
  const rep = (v: number, i?: number) => {
    if (Number.isNaN(v)) return p.onClear('reps');
    if (!Number.isInteger(v) || v < 0 || v > 1000) return;
    p.onChange({ reps: i === undefined || !Array.isArray(values.reps) ? v : values.reps.map((x, k) => (k === i ? v : x)) });
  };
  const type = group.type && group.type !== 'work' ? t.types[group.type] : group.optional ? t.types.optional : undefined;
  return (
    <div class="prep-row" role="group" aria-label={p.label}>
      {type && <span class="prep-type">{type}</span>}
      <label>
        <span>{t.sets}</span>
        <NumberInput label={`${p.label}: ${t.sets}`} value={values.sets} integer onChange={(v) => number('sets', v)} />
      </label>
      {Array.isArray(values.reps) ? (
        values.reps.map((n, i) => {
          const part = p.parts?.[i] ?? t.part(i + 1);
          return (
            <label key={i}>
              <span>{part}</span>
              <NumberInput label={`${p.label}: ${part}`} value={n} integer onChange={(v) => rep(v, i)} />
            </label>
          );
        })
      ) : (
        <label>
          <span>{t.reps}</span>
          <NumberInput label={`${p.label}: ${t.reps}`} value={values.reps} integer onChange={(v) => rep(v)} />
        </label>
      )}
      <label>
        <span>{t.weight}</span>
        <NumberInput label={`${p.label}: ${t.weight}`} value={values.weightKg} onChange={(v) => number('weightKg', v)} />
      </label>
    </div>
  );
}

/** Today's exercises with the numbers the workout will start with, all of them editable. */
export function PrepDay(p: {
  plan: Plan;
  day: TrainingDay;
  prepared: PrepEntry[];
  onChange: (key: string, patch: Partial<PrepValues>) => void;
  onClear: (key: string, field: keyof PrepValues) => void;
}) {
  return (
    <ol class="day-exercises">
      {p.day.exercises.map((entry, i) => {
        const ex: Exercise | undefined = hasKey(p.plan.exercises, entry.exercise) ? p.plan.exercises[entry.exercise] : undefined;
        const prep = p.prepared[i];
        if (!prep) return null;
        return (
          <li key={entry.id}>
            <strong>
              {String.fromCharCode(65 + (i % 26))}. {prep.name}
            </strong>
            <span class="muted sets-text">{t.plan(formatSets(entry.sets, ex))}</span>
            {entry.note && <span class="muted">{entry.note}</span>}
            {prep.last && (
              <span class="muted sets-text">{t.last(prep.last.dayLabel, formatDate(prep.last.date), summary(prep.last.sets))}</span>
            )}
            {prep.rows.map((row, g) => (
              <Row
                key={row.key}
                row={row}
                label={prep.rows.length > 1 ? t.group(prep.name, g + 1) : prep.name}
                parts={ex?.parts}
                onChange={(patch) => p.onChange(row.key, patch)}
                onClear={(field) => p.onClear(row.key, field)}
              />
            ))}
          </li>
        );
      })}
    </ol>
  );
}
