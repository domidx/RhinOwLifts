import { useCallback } from 'preact/hooks';
import { strings } from '../../config/strings';
import { logService } from '../../services';
import { useLoad } from '../hooks';

const t = strings.session;

/** Stand-in until the workout runner (next milestone): lets a started day be cancelled. */
export function SessionStub({ sessionId }: { sessionId: string }) {
  const load = useCallback(() => logService.findSession(sessionId), [sessionId]);
  const { data, failed } = useLoad(load);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (data === undefined) return null;
  return (
    <section class="card">
      <h2>{t.title}</h2>
      <p>
        {data.log.name} · {data.session.weekLabel} · {data.session.dayLabel}
      </p>
      <p class="muted">{t.placeholder}</p>
      <div class="row wrap">
        <a class="button" href="#/today">
          {t.toToday}
        </a>
        <button
          type="button"
          class="button danger"
          onClick={() =>
            void logService.discardSession(data.log.id, sessionId).then(() => (window.location.hash = '#/today'))
          }
        >
          {t.cancel}
        </button>
      </div>
    </section>
  );
}
