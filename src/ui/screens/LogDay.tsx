import { useCallback } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDate, todayLocal } from '../../domain/dates';
import { formatSets } from '../../domain/format';
import { hasKey } from '../../domain/planEdit';
import { currentSession, dayStatus, findDay } from '../../domain/schedule';
import { logService } from '../../services';
import { Crumbs } from '../components';
import { DayActions } from '../DayActions';
import { DayTag } from '../DayTag';
import { useLoad } from '../hooks';
import { logHref, sessionHref } from '../route';

const t = strings.log;

export function LogDay({ logId, dayId }: { logId: string; dayId: string }) {
  const load = useCallback(() => logService.get(logId), [logId]);
  const { data: log, failed, reload } = useLoad(load);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (log === undefined) return null;
  const found = findDay(log, dayId);
  const planned = log.schedule.find((i) => i.dayId === dayId)?.date;
  if (!found || !planned) return <p role="alert">{t.dayNotFound}</p>;

  const today = todayLocal();
  const status = dayStatus(log, dayId);
  const session = currentSession(log, dayId);
  const { week, day } = found;
  return (
    <>
      <Crumbs items={[{ label: strings.tabs.history, href: '#/history' }, { label: log.name, href: logHref(log.id) }, { label: day.label }]} />
      <section class="card">
        <h2>
          {week.label} · {day.label}
        </h2>
        <p>
          <DayTag status={status} date={planned} today={today} />{' '}
          <span class="muted">
            {session?.status === 'completed'
              ? t.ranOn(formatDate(session.date))
              : session?.status === 'skipped'
                ? t.skippedOn(formatDate(session.date))
                : session?.status === 'in-progress'
                  ? t.started(formatDate(session.date))
                  : t.planned(formatDate(planned))}
          </span>
        </p>
        {day.note && <p class="muted">{day.note}</p>}
        {session?.note && <p>{session.note}</p>}
        {status === 'planned' && log.status === 'active' && (
          <DayActions logId={log.id} dayId={dayId} planned={planned} today={today} onChanged={reload} />
        )}
        {status === 'in-progress' && session && (
          <a class="button" href={sessionHref(session.id)}>
            {strings.today.resumeButton}
          </a>
        )}
      </section>
      <ol class="list">
        {day.exercises.map((entry, i) => {
          const ex = hasKey(log.plan.exercises, entry.exercise) ? log.plan.exercises[entry.exercise] : undefined;
          return (
            <li key={entry.id} class="card">
              <strong>
                {String.fromCharCode(65 + (i % 26))}. {ex?.name ?? entry.exercise}
              </strong>
              <p class="muted">{formatSets(entry.sets, ex)}</p>
              {entry.note && <p class="muted">{entry.note}</p>}
            </li>
          );
        })}
      </ol>
    </>
  );
}
