import { useCallback, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatSets } from '../../domain/format';
import { hasKey, trainingDayCount } from '../../domain/planEdit';
import type { Plan } from '../../domain/types';
import { planService } from '../../services';
import { ActionList } from '../ActionList';
import { PlanHead } from '../DetailHead';
import { Tag, NotFound } from '../components';
import { exportActions, planExport } from '../exportActions';
import { useLoad } from '../hooks';
import { editHref } from '../route';

const t = strings.plansUi;

function WeekRow({ plan, week }: { plan: Plan; week: Plan['weeks'][number] }) {
  const length = plan.weekLengthDays ?? 7;
  const cells = Array.from({ length: Math.max(length, week.days.length) }, (_, i) => week.days[i]);
  return (
    <section class="card" aria-label={week.label}>
      <div class="row between">
        <h2>{week.label}</h2>
        <span>
          {week.kind && week.kind !== 'normal' && <Tag tone={week.kind}>{strings.common.kinds[week.kind]}</Tag>}{' '}
          <span class="muted">{trainingDayCount(week) === 0 ? t.restWeek : t.weekDays(trainingDayCount(week))}</span>
        </span>
      </div>
      {week.note && <p class="muted">{week.note}</p>}
      <div class="days" style={{ '--cols': Math.min(7, Math.max(length, 1)) }} aria-hidden="true">
        {cells.map((d, i) => (
          <div key={i} class={`cell static${d === undefined || d.rest === true ? ' rest' : ''}`}>
            <small>{i + 1}</small>
            <span>{d === undefined || d.rest === true ? strings.common.restDay : d.label}</span>
          </div>
        ))}
      </div>
      {week.days.map((day) =>
        day.rest === true ? null : (
          <details key={day.id}>
            <summary>{day.label}</summary>
            {day.note && <p class="muted">{day.note}</p>}
            <ol class="exercise-list">
              {day.exercises.map((entry) => {
                const ex = hasKey(plan.exercises, entry.exercise) ? plan.exercises[entry.exercise] : undefined;
                return (
                  <li key={entry.id}>
                    <strong>{ex?.name ?? entry.exercise}</strong>: {formatSets(entry.sets, ex)}
                    {entry.note && <span class="muted"> ({entry.note})</span>}
                  </li>
                );
              })}
            </ol>
          </details>
        ),
      )}
    </section>
  );
}

export function PlanDetail({ planId, view }: { planId: string; view: 'weeks' | 'manage' }) {
  const load = useCallback(() => planService.get(planId), [planId]);
  const { data: plan, failed, loaded } = useLoad(load);
  const [error, setError] = useState('');
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!plan) return loaded ? <NotFound message={t.notFound} /> : null;
  return (
    <>
      <PlanHead plan={plan} view={view} />
      {error && <p role="alert">{error}</p>}
      {view === 'manage' ? (
        <div class="manage">
          <ActionList title={strings.views.thisPlan} actions={[{ key: 'edit', label: strings.common.edit, icon: 'edit', href: editHref(plan.id) }]} />
          <ActionList
            title={strings.views.file}
            actions={exportActions(planExport(plan.id), setError).map((x) => ({ ...x, icon: x.key === 'share' ? 'share' : 'download' }))}
          />
        </div>
      ) : (
        <>
          {plan.weeks.length === 0 && <p class="muted">{strings.warnings.noWeeks}</p>}
          {plan.weeks.map((week) => (
            <WeekRow key={week.id} plan={plan} week={week} />
          ))}
        </>
      )}
    </>
  );
}
