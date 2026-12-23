import { useCallback, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatElapsed } from '../../domain/rest';
import { finishSession } from '../../domain/runner';
import { anyPending } from '../../domain/runner';
import { personalBests, totals } from '../../domain/summary';
import { logService } from '../../services';
import { TextField } from '../fields';
import { useLoad } from '../hooks';
import { logDayHref, sessionHref } from '../route';
import { NotFound } from '../components';

const t = strings.summary;

export function Summary({ sessionId }: { sessionId: string }) {
  const load = useCallback(async () => {
    const found = await logService.findSession(sessionId);
    return found && { ...found, logs: await logService.list() };
  }, [sessionId]);
  const { data, failed, loaded } = useLoad(load);
  const [note, setNote] = useState<string>();
  const [rpe, setRpe] = useState<number>();
  const [error, setError] = useState(false);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (data === undefined) return loaded ? <NotFound message={strings.session.notFound} /> : null;
  const { log, session, logs } = data;
  const open = session.status === 'in-progress';
  // The duration of a session still open runs to now.
  const shown = open ? { ...session, finishedAt: new Date().toISOString() } : session;
  const sum = totals(shown, log.plan);
  const bests = personalBests(session, logs);
  const noteValue = note ?? session.note ?? '';
  const rpeValue = rpe ?? session.sessionRpe;

  const save = () => {
    logService
      .saveSession(log.id, finishSession(session, { nowMs: Date.now(), nowIso: new Date().toISOString() }, { note: noteValue, sessionRpe: rpeValue }))
      .then(
        () => (window.location.hash = logDayHref(log.id, session.dayId)),
        () => setError(true),
      );
  };

  return (
    <>
      <section class="card">
        <h2>{t.title}</h2>
        <p class="muted">
          {session.weekLabel} · {session.dayLabel}
        </p>
        <dl class="stats">
          <div>
            <dt>{t.setsLabel}</dt>
            <dd>{t.sets(sum.setsDone, sum.setsPlanned)}</dd>
          </div>
          <div>
            <dt>{t.volume}</dt>
            <dd>{t.kg(sum.volumeKg)}</dd>
          </div>
          {sum.durationSec !== undefined && (
            <div>
              <dt>{t.duration}</dt>
              <dd>{formatElapsed(sum.durationSec)}</dd>
            </div>
          )}
        </dl>
        {open && anyPending(session) && <p class="status">{t.unfinished}</p>}
      </section>
      {bests.length > 0 && (
        <section class="card" aria-labelledby="pb">
          <h2 id="pb">{t.pbTitle}</h2>
          <ul>
            {bests.map((b) => (
              <li key={b.name}>{t.pb(b.name, String(b.weightKg))}</li>
            ))}
          </ul>
        </section>
      )}
      {open && (
        <section class="card">
          <TextField label={t.note} value={noteValue} multiline onInput={setNote} />
          <div class="field" role="group" aria-label={t.sessionRpe}>
            <span class="lbl">{t.sessionRpe}</span>
            <div class="row wrap tight">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  class={`button ${rpeValue === n ? '' : 'secondary'}`}
                  aria-pressed={rpeValue === n}
                  onClick={() => setRpe(rpeValue === n ? undefined : n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          {error && <p role="alert">{strings.session.saveFailed}</p>}
          <div class="row wrap">
            <a class="button secondary" href={sessionHref(session.id)}>
              {t.back}
            </a>
            <button type="button" class="button" onClick={save}>
              {t.save}
            </button>
          </div>
        </section>
      )}
      {!open && (
        <a class="button secondary" href={logDayHref(log.id, session.dayId)}>
          {strings.session.toToday}
        </a>
      )}
    </>
  );
}
