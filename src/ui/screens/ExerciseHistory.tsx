import { useCallback } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDateYear } from '../../domain/dates';
import { chartPoints, exerciseResults, personalBestSets, setId } from '../../domain/history';
import { logService } from '../../services';
import { Crumbs, Tag } from '../components';
import { useLoad } from '../hooks';
import { ProgressChart } from '../ProgressChart';
import { sessionDetailHref } from '../route';
import { actualText } from '../setText';

const t = strings.exerciseHistory;

export function ExerciseHistory({ exerciseKey }: { exerciseKey: string }) {
  const load = useCallback(async () => {
    const logs = await logService.list();
    return { results: exerciseResults(logs, exerciseKey), pbs: personalBestSets(logs) };
  }, [exerciseKey]);
  const { data, failed } = useLoad(load);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (data === undefined) return null;
  const { results, pbs } = data;
  const name = results[0]?.name ?? exerciseKey;
  const best = Math.max(...results.map((r) => r.heaviestKg ?? -Infinity));
  return (
    <>
      <Crumbs items={[{ label: strings.tabs.history, href: '#/history' }, { label: name }]} />
      <section class="card">
        <h2>{name}</h2>
        {results.length === 0 ? (
          <p class="muted">{t.notFound}</p>
        ) : (
          <>
            <dl class="stats">
              <div>
                <dt>{t.best}</dt>
                <dd>{Number.isFinite(best) ? `${best} kg` : '–'}</dd>
              </div>
              <div>
                <dt>{t.workouts}</dt>
                <dd>{results.length}</dd>
              </div>
            </dl>
            <h3>{t.chartTitle}</h3>
            <ProgressChart points={chartPoints(results)} />
          </>
        )}
      </section>
      {results.length > 0 && (
        <section aria-labelledby="results">
          <h2 id="results">{t.results}</h2>
          <ul class="list grid">
            {results.map((r) => (
              <li key={`${r.sessionId}:${r.entryIndex}`} class="card">
                <h3>
                  <a href={sessionDetailHref(r.sessionId)}>{formatDateYear(r.date)}</a>
                </h3>
                <p class="muted">{r.logName}</p>
                <ol class="sets">
                  {r.sets.map((s, k) => (
                    <li key={k} class="set">
                      <div class="set-row static">
                        <span class="num-col">{k + 1}</span>
                        <span class="grow">
                          {s.done ? actualText(s) || '✓' : s.skipped ? strings.sessionDetail.skipped_set : t.notDone}
                          <small class="muted">
                            {[
                              s.type === 'warmup' ? strings.session.warmup : undefined,
                              s.type === 'attempt' && s.outcome === 'missed' ? t.missed : undefined,
                              r.perSide ? t.eachSide : undefined,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </span>
                        {pbs.has(setId(r.sessionId, r.entryIndex, k)) && <Tag tone="warm">{t.pb}</Tag>}
                      </div>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
