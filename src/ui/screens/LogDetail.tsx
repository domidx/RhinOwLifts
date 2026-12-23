import { useCallback, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDate, todayLocal } from '../../domain/dates';
import { exportFileName, serialize } from '../../domain/exportFile';
import { currentMaxes } from '../../domain/history';
import { dayStatus, plannedDaysUpTo, progress, weekComplete } from '../../domain/schedule';
import { logService } from '../../services';
import { ActionBar } from '../ActionBar';
import { CatchUpDialog } from '../MarkDone';
import { ConfirmDialog, Crumbs, Dialog, Tag, NotFound } from '../components';
import { DayTag } from '../DayTag';
import { exportActions } from '../exportActions';
import { NumberInput, TextField } from '../fields';
import { useLoad } from '../hooks';
import { logDayHref, logLoadHref, logProgressionHref } from '../route';

const t = strings.log;

export function LogDetail({ logId }: { logId: string }) {
  const load = useCallback(() => logService.get(logId), [logId]);
  const { data: log, failed, loaded, reload } = useLoad(load);
  const [name, setName] = useState<string>();
  const [dialog, setDialog] = useState<'shift' | 'delete' | 'refresh' | 'catchup'>();
  const [days, setDays] = useState(1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (log === undefined) return loaded ? <NotFound message={t.notFound} /> : null;
  const today = todayLocal();
  const { done, total } = progress(log);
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

  return (
    <>
      <Crumbs items={[{ label: strings.tabs.history, href: '#/history' }, { label: log.name }]} />
      <section class="card">
        <div class="row between wrap">
          <h2>{log.name}</h2>
          <Tag>{strings.history.status[log.status]}</Tag>
        </div>
        <p>
          {strings.history.progress(done, total)} · {log.planName}
        </p>
        <div class="fields">
          <TextField label={t.name} value={name ?? log.name} onInput={setName} />
        </div>
        <ActionBar
          actions={[
            {
              key: 'rename',
              label: t.rename,
              disabled: !(name ?? log.name).trim() || (name ?? log.name) === log.name,
              onClick: guard(() => logService.rename(log.id, (name ?? log.name).trim())),
            },
            { key: 'progression', label: strings.progression.button, href: logProgressionHref(log.id) },
            { key: 'load', label: strings.load.title, href: logLoadHref(log.id) },
            { key: 'shift', label: t.shiftRemaining, disabled: remaining === 0, onClick: () => setDialog('shift') },
            { key: 'catchup', label: strings.markDone.catchUp, disabled: remaining === 0, onClick: () => setDialog('catchup') },
            { key: 'refresh', label: t.refresh, disabled: remaining === 0, onClick: () => setDialog('refresh') },
            ...(log.status === 'active'
              ? [
                  { key: 'complete', label: t.markCompleted, onClick: guard(() => logService.setStatus(log.id, 'completed')) },
                  { key: 'abandon', label: t.markAbandoned, onClick: guard(() => logService.setStatus(log.id, 'abandoned')) },
                ]
              : [{ key: 'reactivate', label: t.reactivate, onClick: guard(() => logService.setStatus(log.id, 'active')) }]),
            ...exportActions(async () => {
              const stored = await logService.get(log.id);
              return stored && { name: exportFileName(stored.name, 'log'), text: serialize(stored) };
            }, setError),
            { key: 'delete', label: strings.common.delete, tone: 'danger', onClick: () => setDialog('delete') },
          ]}
        />
        {error && <p role="alert">{error}</p>}
        <p role="status">{notice}</p>
      </section>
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
                void guard(() => logService.shift(log.id, days))();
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
