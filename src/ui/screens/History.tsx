import { strings } from '../../config/strings';
import { formatDate } from '../../domain/dates';
import { logService } from '../../services';
import { summariseLog } from '../../services/logService';
import { Tag } from '../components';
import { useLoad } from '../hooks';
import { logHref } from '../route';

const t = strings.history;

export function History() {
  const { data, failed } = useLoad(logService.list);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!data) return null;
  const logs = data.map(summariseLog).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const active = logs.filter((l) => l.status === 'active');
  const finished = logs.filter((l) => l.status !== 'active');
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
      <h2>{t.logsTitle}</h2>
      {logs.length === 0 && <p class="muted">{t.empty}</p>}
      {active.length > 0 && list(active)}
      {finished.length > 0 && (
        <>
          <h2>{t.finished}</h2>
          {list(finished)}
        </>
      )}
      <p class="muted">{t.sessionsLater}</p>
    </>
  );
}
