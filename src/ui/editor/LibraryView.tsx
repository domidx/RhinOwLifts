import { useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { addExercise, exerciseUsage } from '../../domain/planEdit';
import type { Exercise } from '../../domain/types';
import { Check, RangeField, TextField } from '../fields';
import type { Ctx } from './common';

const t = strings.editor;

function PartsField({ parts, onChange }: { parts: string[] | undefined; onChange: (parts: string[] | undefined) => void }) {
  const [text, setText] = useState((parts ?? []).join('\n'));
  return (
    <TextField
      label={t.libParts}
      hint={t.libPartsHint}
      multiline
      value={text}
      onInput={(value) => {
        setText(value);
        const list = value.split('\n').map((s) => s.trim()).filter(Boolean);
        onChange(list.length ? list : undefined);
      }}
    />
  );
}

export function LibraryView({ plan, update }: Ctx) {
  const entries = Object.entries(plan.exercises);
  const edit = (key: string, fn: (e: Exercise) => Exercise) =>
    update((p) => ({ ...p, exercises: { ...p.exercises, [key]: fn(p.exercises[key] as Exercise) } }));
  /** Sets an optional field, removing it when the value is empty. */
  const set = (key: string, field: Exclude<keyof Exercise, 'name'>, value: unknown) =>
    edit(key, (e) => {
      const next: Record<string, unknown> = { ...e };
      if (value === undefined || value === '' || value === false) delete next[field];
      else next[field] = value;
      return next as unknown as Exercise;
    });

  return (
    <>
      {entries.length === 0 && <p class="muted">{t.noExercises}</p>}
      {entries.map(([key, ex]) => {
        const used = exerciseUsage(plan, key);
        return (
          <section key={key} class="card" aria-label={ex.name}>
            <div class="fields">
              <TextField label={t.libName} value={ex.name} onInput={(name) => edit(key, (e) => ({ ...e, name }))} />
              <TextField label={t.libDescription} multiline value={ex.description ?? ''} onInput={(v) => set(key, 'description', v)} />
              <PartsField parts={ex.parts} onChange={(parts) => set(key, 'parts', parts)} />
              <Check label={t.libPerSide} checked={ex.perSide ?? false} onChange={(v) => set(key, 'perSide', v)} />
              <RangeField label={t.defaultRest} value={ex.defaultRestSec} allowNone defaultValue={90} onChange={(v) => set(key, 'defaultRestSec', v)} />
            </div>
            <div class="row between">
              {used > 0 && <small class="muted">{t.libUsed(used)}</small>}
              <button
                type="button"
                class="button danger"
                disabled={used > 0}
                aria-label={`${strings.common.delete} ${ex.name}`}
                onClick={() =>
                  update(({ exercises: { [key]: _gone, ...left }, ...rest }) => ({ ...rest, exercises: left }), { undo: true })
                }
              >
                {strings.common.delete}
              </button>
            </div>
          </section>
        );
      })}
      <button type="button" class="button" onClick={() => update((p) => addExercise(p, t.newLibraryName).plan)}>
        {t.addToLibrary}
      </button>
    </>
  );
}
