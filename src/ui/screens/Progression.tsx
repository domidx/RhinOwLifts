import { useCallback } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDate } from '../../domain/dates';
import { logProgression, planProgression } from '../../domain/progression';
import { logService, planService } from '../../services';
import { Crumbs, Tag, NotFound } from '../components';
import { useLoad } from '../hooks';
import { logDayHref, logHref, planHref } from '../route';
import { actualText } from '../setText';

const t = strings.progression;

type Props = { planId: string; logId?: undefined } | { logId: string; planId?: undefined };

export function Progression(props: Props) {
  const load = useCallback(async () => {
    if (props.logId !== undefined) {
      const log = await logService.get(props.logId);
      return log ? { name: log.name, back: logHref(log.id), exercises: logProgression(log, actualText), logId: log.id } : undefined;
    }
    const plan = await planService.get(props.planId);
    return plan ? { name: plan.name, back: planHref(plan.id), exercises: planProgression(plan), logId: undefined } : undefined;
  }, [props.logId, props.planId]);
  const { data, failed, loaded } = useLoad(load);
  const isLogRoute = props.logId !== undefined;
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!data) return loaded ? <NotFound message={isLogRoute ? strings.log.notFound : strings.plansUi.notFound} /> : null;
  const isLog = data.logId !== undefined;
  return (
    <>
      <Crumbs items={[{ label: isLog ? strings.tabs.history : strings.tabs.plans, href: isLog ? '#/history' : '#/plans' }, { label: data.name, href: data.back }, { label: t.title }]} />
      <h2 class="page-title">{t.title}</h2>
      <p class="muted">{isLog ? t.logIntro : t.planIntro}</p>
      {data.exercises.length === 0 && <p class="muted">{t.none}</p>}
      <ul class="list grid">
        {data.exercises.map((ex) => (
          <li key={ex.id} class="card">
            <details>
              <summary>
                <strong>{ex.name}</strong> <span class="muted">{t.sessions(new Set(ex.rows.map((r) => r.dayId)).size)}</span>
              </summary>
              <table class="progression">
                <thead>
                  <tr>
                    <th scope="col">{t.day}</th>
                    <th scope="col">{t.prescribed}</th>
                    {isLog && <th scope="col">{t.done}</th>}
                  </tr>
                </thead>
                <tbody>
                  {ex.rows.map((r, i) => (
                    <tr key={`${r.dayId}:${i}`}>
                      <td>
                        {data.logId ? <a href={logDayHref(data.logId, r.dayId)}>{r.weekLabel} · {r.dayLabel}</a> : `${r.weekLabel} · ${r.dayLabel}`}
                        {r.date && <div class="muted">{formatDate(r.date)}</div>}
                        {isLog && <Tag>{t.status[r.status] ?? r.status}</Tag>}
                        {r.doneDate && <div class="muted">{t.doneOn(formatDate(r.doneDate))}</div>}
                      </td>
                      <td>{r.prescribed || '–'}</td>
                      {isLog && <td>{r.done ?? '–'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
