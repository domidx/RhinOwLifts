import { Fragment } from 'preact';
import { strings } from '../config/strings';
import { formatDate } from '../domain/dates';
import { formatSets } from '../domain/format';
import { hasKey } from '../domain/planEdit';
import type { PrepEntry, PrepRow, PrepValues } from '../domain/prep';
import type { Exercise, Plan, TrainingDay } from '../domain/types';
import { settingsService } from '../services';
import { useSettings } from '../services/settingsService';
import { PlateGuide } from './runner/PlateGuide';
import { Stepper } from './runner/SetFields';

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

function Row(p: {
  row: PrepRow;
  label: string;
  parts?: string[];
  stepKg: number;
  onChange: (patch: Partial<PrepValues>) => void;
  onClear: (field: keyof PrepValues) => void;
}) {
  const { group, values } = p.row;
  const number = (field: 'sets' | 'weightKg', v: number | undefined) => {
    if (v === undefined) p.onClear(field);
    else if (field === 'weightKg' && v <= 1000) p.onChange({ weightKg: v });
    else if (field === 'sets' && v <= 30) p.onChange({ sets: v });
  };
  const rep = (v: number | undefined, i?: number) => {
    if (v === undefined) return p.onClear('reps');
    if (v > 1000) return;
    p.onChange({ reps: i === undefined || !Array.isArray(values.reps) ? v : values.reps.map((x, k) => (k === i ? v : x)) });
  };
  const stepper = (text: string, value: number | undefined, step: number, min: number, integer: boolean, onChange: (v: number | undefined) => void) => (
    <Stepper key={text} label={`${p.label}: ${text}`} text={text} value={value} step={step} min={min} integer={integer} optional onChange={onChange} />
  );
  const type = group.type && group.type !== 'work' ? t.types[group.type] : group.optional ? t.types.optional : undefined;
  return (
    <div class="prep-row" role="group" aria-label={p.label}>
      {type && <span class="prep-type">{type}</span>}
      {stepper(t.sets, values.sets, 1, 1, true, (v) => number('sets', v))}
      {Array.isArray(values.reps)
        ? values.reps.map((n, i) => stepper(p.parts?.[i] ?? t.part(i + 1), n, 1, 0, true, (v) => rep(v, i)))
        : stepper(t.reps, values.reps, 1, 0, true, (v) => rep(v))}
      {stepper(t.weight, values.weightKg, p.stepKg, 0, false, (v) => number('weightKg', v))}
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
  const settings = useSettings(settingsService);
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
              <Fragment key={row.key}>
                <Row
                  row={row}
                  label={prep.rows.length > 1 ? t.group(prep.name, g + 1) : prep.name}
                  parts={ex?.parts}
                  stepKg={settings.weightStepKg}
                  onChange={(patch) => p.onChange(row.key, patch)}
                  onClear={(field) => p.onClear(row.key, field)}
                />
                <PlateGuide
                  brief
                  name={prep.name}
                  weightKg={row.values.weightKg}
                  previousKg={prep.rows[g - 1]?.values.weightKg}
                  settings={settings}
                />
              </Fragment>
            ))}
          </li>
        );
      })}
    </ol>
  );
}
