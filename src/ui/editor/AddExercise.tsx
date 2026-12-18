import { useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import type { Plan } from '../../domain/types';

const t = strings.editor;

/** Pick an exercise from the plan's library or create one inline. */
export function AddExercise(p: {
  plan: Plan;
  onPick: (key: string) => void;
  onCreate: (name: string) => void;
}) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const entries = Object.entries(p.plan.exercises);
  return (
    <div class="card">
      <h3>{t.addExercise}</h3>
      {entries.length > 0 && (
        <div class="row">
          <select aria-label={t.pickExercise} value={key} onChange={(e) => setKey(e.currentTarget.value)}>
            <option value="">{t.pickExercise}</option>
            {entries.map(([k, ex]) => (
              <option key={k} value={k}>
                {ex.name}
              </option>
            ))}
          </select>
          <button type="button" class="button" disabled={!key} onClick={() => key && p.onPick(key)}>
            {strings.common.add}
          </button>
        </div>
      )}
      <div class="row">
        <input
          type="text"
          class="grow"
          aria-label={t.newExerciseName}
          placeholder={t.newExercise}
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button
          type="button"
          class="button"
          disabled={!name.trim()}
          onClick={() => {
            p.onCreate(name.trim());
            setName('');
          }}
        >
          {t.createAndAdd}
        </button>
      </div>
    </div>
  );
}
