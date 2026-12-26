import { useEffect, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDate, todayLocal } from '../../domain/dates';
import { findDay, nextDate, nextState, type NextState } from '../../domain/schedule';
import type { TrainingDay, TrainingLog } from '../../domain/types';
import { logService, planService } from '../../services';
import { Tag } from '../components';
import { BackupReminder } from '../BackupReminder';
import { DayActions } from '../DayActions';
import { PrepDay } from '../PrepDay';
import { prepareDay, type PrepDraft } from '../../domain/prep';
import { lastWeights } from '../../domain/summary';
import { readPrepDraft, savePrepDraft } from '../../services/prepDraft';
import { useLoad } from '../hooks';
import { logDayHref, logHref, sessionHref } from '../route';

const NOTICE_KEY = 'rhinowlifts.storageNotice';
const t = strings.today;

function noticeSeen() {
  try {
    return localStorage.getItem(NOTICE_KEY) === 'seen';
  } catch {
    return false;
  }
}

function useToday() {
  const [today, setToday] = useState(() => todayLocal());
  useEffect(() => {
    // An installed app can stay open past midnight.
    const refresh = () => setToday(todayLocal());
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, []);
  return today;
}

/** The day about to be trained, with its numbers open to change. */
function Prepare({ logs, log, day }: { logs: TrainingLog[]; log: TrainingLog; day: TrainingDay }) {
  const [draft, setDraft] = useState(() => readPrepDraft(log.id, day.id));
  const update = (next: PrepDraft) => {
    savePrepDraft(log.id, day.id, next);
    setDraft(next);
  };
  const prepared = prepareDay(logs, log, day, lastWeights(logs), draft);
  return (
    <>
      <p class="muted">{strings.prep.intro}</p>
      <PrepDay
        plan={log.plan}
        day={day}
        prepared={prepared}
        onChange={(key, patch) => update({ ...draft, [key]: { ...draft[key], ...patch } })}
        onClear={(key, field) => {
          const { [field]: _gone, ...rest } = draft[key] ?? {};
          const { [key]: _row, ...others } = draft;
          update(Object.keys(rest).length ? { ...others, [key]: rest } : others);
        }}
      />
      {Object.keys(draft).length > 0 && (
        <button type="button" class="link" onClick={() => update({})}>
          {strings.prep.reset}
        </button>
      )}
    </>
  );
}

function LogCard({ logs, log, state, today, reload }: { logs: TrainingLog[]; log: TrainingLog; state: NextState; today: string; reload: () => void }) {
  const day = state.kind === 'done' ? undefined : findDay(log, state.item.dayId);
  return (
    <section class="card" aria-label={log.name}>
      <h2>
        <a href={logHref(log.id)}>{log.name}</a>
      </h2>
      {state.kind === 'done' && (
        <>
          <p>{t.allDone}</p>
          <button
            type="button"
            class="button"
            onClick={() => void logService.setStatus(log.id, 'completed').then(reload)}
          >
            {t.markCompleted}
          </button>
        </>
      )}
      {state.kind === 'rest' && (
        <>
          <p>
            <strong>{t.restDay}</strong>
          </p>
          <p class="muted">{t.nextWorkout(day?.day.label ?? '', formatDate(state.item.date))}</p>
        </>
      )}
      {state.kind === 'due' && day && (
        <>
          <p>
            <a class="item-link" href={logDayHref(log.id, day.day.id)}>
              <strong>
                {day.week.label} · {day.day.label}
              </strong>
            </a>
          </p>
          <p>
            <Tag tone={state.timing === 'overdue' ? 'warm' : undefined}>
              {state.timing === 'today' ? t.today : state.timing === 'overdue' ? t.overdue(state.daysLate) : t.upcoming}
            </Tag>{' '}
            <span class="muted">{t.plannedFor(formatDate(state.item.date))}</span>
          </p>
          {day.day.note && <p class="muted">{day.day.note}</p>}
          <Prepare key={day.day.id} logs={logs} log={log} day={day.day} />
          <DayActions logId={log.id} dayId={day.day.id} planned={state.item.date} today={today} onChanged={reload} />
        </>
      )}
    </section>
  );
}

export function Today() {
  const today = useToday();
  const { data: logs, failed, reload } = useLoad(logService.list);
  const [message, setMessage] = useState<string>();
  const [showNotice, setShowNotice] = useState(() => !noticeSeen());

  const dismiss = () => {
    try {
      localStorage.setItem(NOTICE_KEY, 'seen');
    } catch {
      // The notice simply shows again next time.
    }
    setShowNotice(false);
    void navigator.storage?.persist?.();
  };

  const loadSample = () =>
    planService.loadSample().then(
      () => setMessage(strings.today.sampleLoaded),
      () => setMessage(strings.status.storageError),
    );

  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!logs) return null;

  const active = logs.filter((l) => l.status === 'active');
  const cards = active
    .map((log) => ({ log, state: nextState(log, today) }))
    .sort((a, b) => nextDate(a.state).localeCompare(nextDate(b.state)) || a.log.name.localeCompare(b.log.name));
  const running = active.flatMap((log) =>
    log.sessions.filter((s) => s.status === 'in-progress').map((session) => ({ log, session })),
  );

  return (
    <>
      {showNotice && (
        <section class="card">
          <p>{strings.today.storageNotice}</p>
          <button type="button" class="button secondary" onClick={dismiss}>
            {strings.today.dismiss}
          </button>
        </section>
      )}
      {running.map(({ log, session }) => (
        <section key={session.id} class="card resume" aria-label={t.resume}>
          <h2>{t.resume}</h2>
          <p>
            {log.name} · {session.weekLabel} · {session.dayLabel}
          </p>
          <a class="button" href={sessionHref(session.id)}>
            {t.resumeButton}
          </a>
        </section>
      ))}
      {cards.map(({ log, state }) => (
        <LogCard key={log.id} logs={logs} log={log} state={state} today={today} reload={reload} />
      ))}
      <BackupReminder logs={logs} />
      {active.length === 0 && (
        <section class="card">
          <p>{t.noLog}</p>
          <p class="muted">{t.hint}</p>
          <div class="row wrap">
            <a class="button" href="#/plans">
              {t.choosePlan}
            </a>
            <button type="button" class="button secondary" onClick={() => void loadSample()}>
              {t.loadSample}
            </button>
          </div>
          <p role="status">{message}</p>
        </section>
      )}
    </>
  );
}
