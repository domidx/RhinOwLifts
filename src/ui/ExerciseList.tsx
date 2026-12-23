import { formatSets } from '../domain/format';
import { hasKey } from '../domain/planEdit';
import type { Plan, TrainingDay } from '../domain/types';

/** A day's exercises with sets, reps and weight, in the order they are done. */
export function ExerciseList({ plan, day }: { plan: Plan; day: TrainingDay }) {
  return (
    <ol class="day-exercises">
      {day.exercises.map((entry, i) => {
        const ex = hasKey(plan.exercises, entry.exercise) ? plan.exercises[entry.exercise] : undefined;
        return (
          <li key={entry.id}>
            <strong>
              {String.fromCharCode(65 + (i % 26))}. {ex?.name ?? entry.exercise}
            </strong>
            <span class="sets-text">{formatSets(entry.sets, ex)}</span>
            {entry.note && <span class="muted">{entry.note}</span>}
          </li>
        );
      })}
    </ol>
  );
}
