import { useCallback, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDate, todayLocal } from '../../domain/dates';
import { currentSession, dayStatus, findDay, replacedBy } from '../../domain/schedule';
import { logService } from '../../services';
import { ConfirmDialog, Crumbs, NotFound } from '../components';
import { DayActions } from '../DayActions';
import { DayTag } from '../DayTag';
import { ExerciseList } from '../ExerciseList';
import { MarkDoneDialog } from '../MarkDone';
import { useLoad } from '../hooks';
import { logHref, sessionDetailHref, sessionHref, logDayEditHref } from '../route';

const t = strings.log;

export function LogDay({ logId, dayId }: { logId: string; dayId: string }) {
  const load = useCallback(() => logService.get(logId), [logId]);
  const { data: log, failed, loaded, reload } = useLoad(load);
  const [confirm, setConfirm] = useState<'redo' | 'discard' | 'done'>();
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (log === undefined) return loaded ? <NotFound message={t.notFound} /> : null;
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
          <>
            <DayActions logId={log.id} dayId={dayId} planned={planned} today={today} onChanged={reload} />
            <p>
              <button type="button" class="button secondary" onClick={() => setConfirm('done')}>
                {strings.markDone.button}
              </button>{' '}
              <a class="button secondary" href={logDayEditHref(log.id, dayId)}>
                {strings.logEdit.button}
              </a>
            </p>
          </>
        )}
        {status === 'in-progress' && session && (
          <div class="row wrap">
            <a class="button" href={sessionHref(session.id)}>
              {strings.today.resumeButton}
            </a>
            <button type="button" class="button secondary" onClick={() => setConfirm('done')}>
              {strings.markDone.button}
            </button>
            <button type="button" class="button danger" onClick={() => setConfirm('discard')}>
              {t.discard}
            </button>
          </div>
        )}
        {(status === 'completed' || status === 'skipped') && session && (
          <p>
            <a href={sessionDetailHref(session.id)}>{strings.sessionDetail.viewSession}</a>
          </p>
        )}
        {(status === 'completed' || status === 'skipped') && session && log.status === 'active' && (
          <div class="row wrap">
            <button type="button" class="button secondary" onClick={() => setConfirm('redo')}>
              {t.redo}
            </button>
            {status === 'skipped' && (
              <button type="button" class="button secondary" onClick={() => void logService.unskipDay(log.id, dayId).then(reload)}>
                {t.unskip}
              </button>
            )}
          </div>
        )}
        {confirm === 'done' && (
          <MarkDoneDialog
            defaultDate={session?.status === 'in-progress' ? session.date : planned < today ? planned : today}
            onCancel={() => setConfirm(undefined)}
            onConfirm={(date) =>
              void logService.markDone(log.id, dayId, date).then(() => {
                setConfirm(undefined);
                reload();
              })
            }
          />
        )}
        {confirm === 'redo' && (
          <ConfirmDialog
            title={t.redoTitle}
            message={t.redoMessage}
            confirmLabel={t.redo}
            onCancel={() => setConfirm(undefined)}
            onConfirm={() =>
              void logService.redoDay(log.id, dayId, today).then((s) => (window.location.hash = sessionHref(s.id)))
            }
          />
        )}
        {confirm === 'discard' && session && (
          <ConfirmDialog
            title={strings.session.discardTitle}
            message={replacedBy(log, session.id) ? strings.session.discardRedoMessage : strings.session.discardMessage}
            confirmLabel={t.discard}
            onCancel={() => setConfirm(undefined)}
            onConfirm={() => void logService.discardSession(log.id, session.id).then(() => { setConfirm(undefined); reload(); })}
          />
        )}
      </section>
      <section class="card">
        <ExerciseList plan={log.plan} day={day} />
      </section>
    </>
  );
}
