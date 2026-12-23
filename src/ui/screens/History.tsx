import { strings } from '../../config/strings';
import { formatDate } from '../../domain/dates';
import { exerciseIndex, sessionsByLog, type SessionRow } from '../../domain/history';
import { formatElapsed } from '../../domain/rest';
import { logService } from '../../services';
import { summariseLog } from '../../services/logService';
import { Tag } from '../components';
import { useLoad } from '../hooks';
import { calendarHref, exerciseHref, logHref, sessionDetailHref } from '../route';

const t = strings.history;

function SessionItem({ row }: { row: SessionRow }) {
  return (
    <li class={`card${row.status === 'superseded' ? ' dim' : ''}`}>
      <a class="item-link" href={sessionDetailHref(row.sessionId)}>
        <span class="row between wrap">
          <strong>
            {formatDate(row.date)} · {row.label}
          </strong>
          {row.status === 'skipped' && <Tag>{t.skippedTag}</Tag>}
          {row.status === 'superseded' && <Tag>{t.replacedTag}</Tag>}
          {row.status === 'in-progress' && <Tag>{t.inProgressTag}</Tag>}
        </span>
        {(row.status === 'completed' || row.status === 'superseded' || row.status === 'in-progress') && (
          <span class="muted">
            {t.sessionRow(row.setsDone, row.setsPlanned)}
            {row.durationSec !== undefined && ` · ${formatElapsed(row.durationSec)}`}
          </span>
        )}
      </a>
    </li>
  );
}

export function History() {
  const { data, failed } = useLoad(logService.list);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!data) return null;
  const logs = data.map(summariseLog).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const active = logs.filter((l) => l.status === 'active');
  const finished = logs.filter((l) => l.status !== 'active');
  const groups = sessionsByLog(data);
  const exercises = exerciseIndex(data);
  const list = (items: typeof logs) => (
    <ul class="list grid">
      {items.map((log) => (
        <li key={log.id} class="card">
          <h3>
            <a href={logHref(log.id)}>{log.name}</a>
          </h3>
          <p>{t.progress(log.done, log.total)}</p>
          <p class="muted">
            {log.planName} · {formatDate(log.startDate)} {log.status !== 'active' && <Tag>{t.status[log.status]}</Tag>}
          </p>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <p>
        <a class="button secondary" href={calendarHref}>
          {strings.calendar.button}
        </a>
      </p>
      <h2>{t.logsTitle}</h2>
      {logs.length === 0 && <p class="muted">{t.empty}</p>}
      {active.length > 0 && list(active)}
      {finished.length > 0 && (
        <>
          <h2>{t.finished}</h2>
          {list(finished)}
        </>
      )}

      <h2>{t.sessionsTitle}</h2>
      {groups.length === 0 && <p class="muted">{t.noSessions}</p>}
      {groups.map(({ log, rows }, i) => (
        <details key={log.id} class="group" open={i === 0}>
          <summary>
            {log.name} <span class="muted">({rows.length})</span>
          </summary>
          <ul class="list grid">
            {rows.map((row) => (
              <SessionItem key={row.sessionId} row={row} />
            ))}
          </ul>
        </details>
      ))}

      {exercises.length > 0 && (
        <>
          <h2>{t.exercisesTitle}</h2>
          <ul class="list grid">
            {exercises.map((e) => (
              <li key={e.key} class="card">
                <a class="item-link" href={exerciseHref(e.key)}>
                  <strong>{e.name}</strong>
                  <span class="muted">{t.exerciseRow(e.sessions, e.bestKg === undefined ? undefined : String(e.bestKg))}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
