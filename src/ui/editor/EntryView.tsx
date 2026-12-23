import { strings } from '../../config/strings';
import { formatSets } from '../../domain/format';
import { defaultSetGroup, findTrainingDay, hasKey, mapEntry, moveItem, removeAt, replaceAt, retargetReps } from '../../domain/planEdit';
import type { ExerciseEntry, SetGroup } from '../../domain/types';
import { Select, TextField } from '../fields';
import { editHref } from '../route';
import type { Ctx } from './common';
import { SetGroupEditor } from './SetGroupEditor';

const t = strings.editor;

export function EntryView({ plan, update, weekId, dayId, entryId, libraryHref }: Ctx & { weekId: string; dayId: string; entryId: string }) {
  const entry = findTrainingDay(plan.weeks.find((w) => w.id === weekId), dayId)?.exercises.find((e) => e.id === entryId);
  if (!entry) return <p role="alert">{t.notFound}</p>;
  const exercise = hasKey(plan.exercises, entry.exercise) ? plan.exercises[entry.exercise] : undefined;
  const edit = (fn: (e: ExerciseEntry) => ExerciseEntry, undo = false) =>
    update((p) => mapEntry(p, weekId, dayId, entryId, fn), { undo });
  const setSets = (fn: (sets: SetGroup[]) => SetGroup[], undo = false) => edit((e) => ({ ...e, sets: fn(e.sets) }), undo);
  const options = Object.entries(plan.exercises).map(([value, ex]) => ({ value, label: ex.name }));
  if (!options.some((o) => o.value === entry.exercise)) options.unshift({ value: entry.exercise, label: entry.exercise });

  return (
    <>
      <p class="muted">{formatSets(entry.sets, exercise)}</p>
      <div class="card fields">
        <Select
          label={t.exercise}
          value={entry.exercise}
          options={options}
          onChange={(key) => {
            const next = hasKey(plan.exercises, key) ? plan.exercises[key] : undefined;
            edit((e) => ({ ...e, exercise: key, sets: e.sets.map((s) => retargetReps(s, next)) }));
          }}
        />
        <TextField label={t.note} value={entry.note ?? ''} onInput={(note) => edit(({ note: _n, ...e }) => (note ? { ...e, note } : e))} />
        {libraryHref !== null && (
          <a class="button secondary" href={libraryHref ?? editHref(plan.id, 'library')}>
            {t.exerciseLibrary}
          </a>
        )}
      </div>
      <h2>{t.setGroups}</h2>
      {entry.sets.map((group, i) => (
        <SetGroupEditor
          key={i}
          group={group}
          exercise={exercise}
          index={i}
          total={entry.sets.length}
          onChange={(g) => setSets((sets) => replaceAt(sets, i, g))}
          onMove={(to) => setSets((sets) => moveItem(sets, i, to))}
          onDuplicate={() => setSets((sets) => [...sets.slice(0, i + 1), structuredClone(group), ...sets.slice(i + 1)])}
          onRemove={() => setSets((sets) => removeAt(sets, i), true)}
        />
      ))}
      <button type="button" class="button" onClick={() => setSets((sets) => [...sets, structuredClone(sets.at(-1) ?? defaultSetGroup(exercise))])}>
        {t.addSetGroup}
      </button>
    </>
  );
}
