import { useCallback, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDate, todayLocal } from '../../domain/dates';
import { exportFileName, serialize } from '../../domain/exportFile';
import { currentMaxes } from '../../domain/history';
import { dayStatus, plannedDaysUpTo, weekComplete } from '../../domain/schedule';
import { logService } from '../../services';
import { ActionList, type ListAction } from '../ActionList';
import { LogHead } from '../DetailHead';
import { CatchUpDialog } from '../MarkDone';
import { ConfirmDialog, Dialog, Tag, NotFound } from '../components';
import { DayTag } from '../DayTag';
import { exportActions } from '../exportActions';
import { NumberInput, TextField } from '../fields';
import { useLoad } from '../hooks';
import { logDayHref } from '../route';

const t = strings.log;

export function LogDetail({ logId, view }: { logId: string; view: 'weeks' | 'manage' }) {
  const load = useCallback(() => logService.get(logId), [logId]);
  const { data: log, failed, loaded, reload } = useLoad(load);
  const [name, setName] = useState('');
  const [dialog, setDialog] = useState<'rename' | 'shift' | 'delete' | 'refresh' | 'catchup'>();
  const [days, setDays] = useState(1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (log === undefined) return loaded ? <NotFound message={t.notFound} /> : null;
  const today = todayLocal();
  const remaining = log.schedule.filter((i) => dayStatus(log, i.dayId) === 'planned').length;
  const guard = (action: () => Promise<unknown>) => async () => {
    try {
      await action();
      setError('');
      reload();
    } catch {
      setError(strings.status.storageError);
    }
  };
  const maxes = currentMaxes(log);
  const dateOf = new Map(log.schedule.map((i) => [i.dayId, i.date]));

  const exports: ListAction[] = exportActions(async () => {
    const stored = await logService.get(log.id);
    return stored && { name: exportFileName(stored.name, 'log'), text: serialize(stored) };
  }, setError).map((x) => ({ ...x, icon: x.key === 'share' ? 'share' : 'download' }));
  const thisLog: ListAction[] = [
    {
      key: 'rename',
      label: t.rename,
      icon: 'edit',
      onClick: () => {
        setName(log.name);
        setDialog('rename');
      },
    },
    ...(log.status === 'active'
      ? ([
          { key: 'complete', label: t.markCompleted, icon: 'check', onClick: guard(() => logService.setStatus(log.id, 'completed')) },
          { key: 'abandon', label: t.markAbandoned, icon: 'stop', onClick: guard(() => logService.setStatus(log.id, 'abandoned')) },
        ] satisfies ListAction[])
      : ([{ key: 'reactivate', label: t.reactivate, icon: 'refresh', onClick: guard(() => logService.setStatus(log.id, 'active')) }] satisfies ListAction[])),
  ];
  const schedule: ListAction[] = [
    { key: 'shift', label: t.shiftRemaining, icon: 'arrow', disabled: remaining === 0, onClick: () => setDialog('shift') },
    { key: 'catchup', label: strings.markDone.catchUp, icon: 'check', disabled: remaining === 0, onClick: () => setDialog('catchup') },
    { key: 'refresh', label: t.refresh, icon: 'refresh', disabled: remaining === 0, onClick: () => setDialog('refresh') },
  ];

  return (
    <>
      <LogHead log={log} view={view} />
      {error && <p role="alert">{error}</p>}
      {view === 'manage' && (
        <div class="manage">
          <p role="status">{notice}</p>
          <ActionList title={strings.views.thisLog} actions={thisLog} />
          <ActionList title={strings.views.schedule} actions={schedule} />
          <ActionList title={strings.views.file} actions={exports} />
          <ActionList actions={[{ key: 'delete', label: strings.common.delete, icon: 'trash', tone: 'danger', onClick: () => setDialog('delete') }]} />
        </div>
      )}
      {view === 'weeks' && (
        <>
      {maxes.length > 0 && (
        <section class="card" aria-labelledby="maxes">
          <h3 id="maxes">{strings.sessionDetail.maxesTitle}</h3>
          <p class="muted">{strings.sessionDetail.maxesHint}</p>
          <ul>
            {maxes.map((m) => (
              <li key={m.name}>
                {m.name}: <strong>{m.weightKg} kg</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      {log.plan.weeks.map((week) => {
        const trainingDays = week.days.filter((d) => d.rest !== true);
        return (
          <section key={week.id} class="card" aria-label={week.label}>
            <div class="row between wrap">
              <h3>{week.label}</h3>
              <span>
                {week.kind && week.kind !== 'normal' && <Tag tone={week.kind}>{strings.common.kinds[week.kind]}</Tag>}
                {weekComplete(log, week) && <Tag>{t.weekComplete}</Tag>}
              </span>
            </div>
            {trainingDays.length === 0 && <p class="muted">{strings.plansUi.restWeek}</p>}
            <ul class="schedule">
              {trainingDays.map((day) => {
                const date = dateOf.get(day.id) ?? log.startDate;
                return (
                  <li key={day.id} class="row between">
                    <a href={logDayHref(log.id, day.id)}>
                      {day.label} · {formatDate(date)}
                    </a>
                    <DayTag status={dayStatus(log, day.id)} date={date} today={today} />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
        </>
      )}
      {dialog === 'rename' && (
        <Dialog title={t.renameTitle} onClose={() => setDialog(undefined)}>
          <TextField label={t.name} value={name} onInput={setName} />
          <div class="row end">
            <button type="button" class="button secondary" onClick={() => setDialog(undefined)}>
              {strings.common.cancel}
            </button>
            <button
              type="button"
              class="button"
              disabled={!name.trim() || name.trim() === log.name}
              onClick={() => {
                setDialog(undefined);
                void guard(() => logService.rename(log.id, name.trim()))();
              }}
            >
              {t.rename}
            </button>
          </div>
        </Dialog>
      )}
      {dialog === 'shift' && (
        <Dialog title={t.shiftTitle} onClose={() => setDialog(undefined)}>
          <div class="field">
            <span class="lbl">{t.shiftBy}</span>
            <NumberInput label={t.shiftBy} value={days} integer onChange={setDays} />
            <small class="muted">{t.shiftHint(remaining)}</small>
          </div>
          <div class="row end">
            <button type="button" class="button secondary" onClick={() => setDialog(undefined)}>
              {strings.common.cancel}
            </button>
            <button
              type="button"
              class="button"
              disabled={!Number.isInteger(days) || days === 0}
              onClick={() => {
                setDialog(undefined);
                void guard(async () => {
                  await logService.shift(log.id, days);
                  setNotice(t.shifted(remaining));
                })();
              }}
            >
              {strings.common.apply}
            </button>
          </div>
        </Dialog>
      )}
      {dialog === 'catchup' && (
        <CatchUpDialog
          defaultDate={todayLocal()}
          count={(date) => plannedDaysUpTo(log, date).length}
          onCancel={() => setDialog(undefined)}
          onConfirm={(date) => {
            setDialog(undefined);
            void logService.markDoneUpTo(log.id, date).then(
              (n) => {
                setNotice(strings.markDone.catchUpDone(n));
                reload();
              },
              () => setError(strings.status.storageError),
            );
          }}
        />
      )}
      {dialog === 'refresh' && (
        <Dialog title={t.refreshTitle} onClose={() => setDialog(undefined)}>
          <p>{t.refreshMessage}</p>
          <div class="row end">
            <button type="button" class="button secondary" onClick={() => setDialog(undefined)}>
              {strings.common.cancel}
            </button>
            <button
              type="button"
              class="button"
              onClick={() => {
                setDialog(undefined);
                void logService.refreshFromPlan(log.id).then(
                  (n) => {
                    setNotice(n === undefined ? t.refreshNoPlan : t.refreshDone(n));
                    reload();
                  },
                  () => setError(strings.status.storageError),
                );
              }}
            >
              {t.refresh}
            </button>
          </div>
        </Dialog>
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t.deleteTitle}
          message={t.deleteMessage(log.name, log.sessions.length)}
          confirmLabel={strings.common.delete}
          onCancel={() => setDialog(undefined)}
          onConfirm={() => {
            void logService.remove(log.id).then(
              () => (window.location.hash = '#/history'),
              () => setError(strings.status.storageError),
            );
            setDialog(undefined);
          }}
        />
      )}
    </>
  );
}
