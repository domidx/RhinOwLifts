import { useCallback, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDate, isDateString, todayLocal, weekdayLong } from '../../domain/dates';
import type { TrainingDay } from '../../domain/types';
import { buildSchedule } from '../../domain/schedule';
import { logService, planService } from '../../services';
import { Crumbs, NotFound } from '../components';
import { TextField } from '../fields';
import { useLoad } from '../hooks';
import { logHref, planHref } from '../route';

const t = strings.scheduler;

export function Scheduler({ planId }: { planId: string }) {
  const load = useCallback(() => planService.get(planId), [planId]);
  const { data: plan, failed, loaded } = useLoad(load);
  const [name, setName] = useState<string>();
  const [start, setStart] = useState(() => todayLocal());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!plan) return loaded ? <NotFound message={strings.plansUi.notFound} /> : null;
  const valid = isDateString(start);
  const items = valid ? buildSchedule(plan, start) : [];
  const dateOf = new Map(items.map((i) => [i.dayId, i.date]));
  const length = plan.weekLengthDays ?? 7;

  const schedule = async () => {
    setBusy(true);
    try {
      const log = await logService.create(plan.id, name ?? plan.name, start);
      window.location.hash = logHref(log.id);
    } catch {
      setError(t.failed);
      setBusy(false);
    }
  };

  return (
    <>
      <Crumbs items={[{ label: strings.tabs.plans, href: '#/plans' }, { label: plan.name, href: planHref(plan.id) }, { label: t.title }]} />
      {items.length === 0 && valid && <p role="alert">{t.noTraining}</p>}
      <div class="card fields">
        <TextField label={t.logName} value={name ?? plan.name} onInput={setName} />
        <div class="field">
          <label for="start-date">{t.startDate}</label>
          <input
            id="start-date"
            type="date"
            value={start}
            aria-invalid={valid ? undefined : 'true'}
            onInput={(e) => setStart(e.currentTarget.value)}
          />
          <small class="muted">{valid ? t.startsOn(weekdayLong(start)) : t.invalidDate}</small>
        </div>
      </div>
      <h2>{t.review}</h2>
      {length !== 7 && <p class="notice">{t.drift}</p>}
      {valid &&
        plan.weeks.map((week) => {
          const days = week.days.filter((d): d is TrainingDay => d.rest !== true);
          return (
            <section key={week.id} class="card" aria-label={week.label}>
              <h3>{week.label}</h3>
              {days.length === 0 && <p class="muted">{t.restWeek}</p>}
              <ul class="schedule">
                {days.map((day) => (
                  <li key={day.id} class="row between">
                    <span>{day.label}</span>
                    <strong>{formatDate(dateOf.get(day.id) ?? start)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      {error && <p role="alert">{error}</p>}
      <button type="button" class="button" disabled={busy || !valid || items.length === 0} onClick={() => void schedule()}>
        {t.schedule}
      </button>
    </>
  );
}
