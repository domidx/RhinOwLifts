import { strings } from '../../config/strings';
import { formatSets } from '../../domain/format';
import { addExercise, findTrainingDay, hasKey, mapTrainingDay, moveItem, newEntry, removeAt } from '../../domain/planEdit';
import type { Plan, TrainingDay } from '../../domain/types';
import { IconButton, ReorderButtons } from '../components';
import { TextField } from '../fields';
import { editHref } from '../route';
import { AddExercise } from './AddExercise';
import type { Ctx } from './common';

const t = strings.editor;

export function DayView({ plan, update, weekId, dayId, entryHref }: Ctx & { weekId: string; dayId: string }) {
  const day = findTrainingDay(plan.weeks.find((w) => w.id === weekId), dayId);
  if (!day) return <p role="alert">{t.notFound}</p>;
  const edit = (fn: (d: TrainingDay) => TrainingDay, undo = false) =>
    update((p) => mapTrainingDay(p, weekId, dayId, fn), { undo });
  const addEntry = (p: Plan, key: string) =>
    mapTrainingDay(p, weekId, dayId, (d) => ({
      ...d,
      exercises: [...d.exercises, newEntry(key, hasKey(p.exercises, key) ? p.exercises[key] : undefined)],
    }));

  return (
    <>
      <div class="card fields">
        <TextField label={t.dayLabel} value={day.label} onInput={(label) => edit((d) => ({ ...d, label }))} />
        <TextField label={t.note} multiline value={day.note ?? ''} onInput={(note) => edit(({ note: _n, ...d }) => (note ? { ...d, note } : d))} />
      </div>
      <h2>{t.exercises}</h2>
      {day.exercises.length === 0 && <p class="muted">{t.noExercises}</p>}
      <ol class="list">
        {day.exercises.map((entry, i) => {
          const exercise = hasKey(plan.exercises, entry.exercise) ? plan.exercises[entry.exercise] : undefined;
          const letter = String.fromCharCode(65 + (i % 26));
          return (
            <li key={entry.id} class="card row between">
              <a class="grow item-link" href={entryHref ? entryHref(entry.id) : editHref(plan.id, 'w', weekId, 'd', dayId, 'e', entry.id)}>
                <strong>
                  {letter}. {exercise?.name ?? entry.exercise}
                </strong>
                <span class="muted">{formatSets(entry.sets, exercise)}</span>
              </a>
              <div class="row tight">
                <ReorderButtons drag index={i} total={day.exercises.length} onMove={(to) => edit((d) => ({ ...d, exercises: moveItem(d.exercises, i, to) }))} />
                <IconButton label={`${strings.common.remove} ${exercise?.name ?? entry.exercise}`} danger onClick={() => edit((d) => ({ ...d, exercises: removeAt(d.exercises, i) }), true)}>
                  ✕
                </IconButton>
              </div>
            </li>
          );
        })}
      </ol>
      <AddExercise
        plan={plan}
        onPick={(key) => update((p) => addEntry(p, key))}
        onCreate={(name) =>
          update((p) => {
            const added = addExercise(p, name);
            return addEntry(added.plan, added.key);
          })
        }
      />
    </>
  );
}
