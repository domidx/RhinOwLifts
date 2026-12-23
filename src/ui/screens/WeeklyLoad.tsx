import { useCallback, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { loadExercises, logLoad, planLoad, type Load, type WeekLoad } from '../../domain/load';
import { logService, planService } from '../../services';
import { Crumbs, NotFound } from '../components';
import { Select } from '../fields';
import { useLoad } from '../hooks';
import { logHref, planHref } from '../route';
import { WeekChart, type ChartWeek } from '../WeekChart';

const t = strings.load;

type Props = { planId: string; logId?: undefined } | { logId: string; planId?: undefined };

const kg = (n: number | undefined) => (n === undefined ? '–' : `${(Math.round(n * 10) / 10).toLocaleString('en')} kg`);
const volume = (load: Load) => kg(Math.round(load.volumeKg));
const average = (load: Load) => kg(load.avgKg);

export function WeeklyLoad(props: Props) {
  const source = useCallback(async () => {
    if (props.logId !== undefined) {
      const log = await logService.get(props.logId);
      return log && { name: log.name, back: logHref(log.id), plan: log.plan, log };
    }
    const plan = await planService.get(props.planId);
    return plan && { name: plan.name, back: planHref(plan.id), plan, log: undefined };
  }, [props.logId, props.planId]);
  const { data, failed, loaded } = useLoad(source);
  const [only, setOnly] = useState('');
  const [picked, setPicked] = useState<number>();
  const isLog = props.logId !== undefined;
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!data) return loaded ? <NotFound message={isLog ? strings.log.notFound : strings.plansUi.notFound} /> : null;

  const weeks = data.log ? logLoad(data.log, only || undefined) : planLoad(data.plan, only || undefined);
  // Opens on the latest week with something done.
  const latest = Math.max(0, weeks.map((w) => w.done !== undefined).lastIndexOf(true));
  const selected = Math.min(picked ?? latest, weeks.length - 1);

  // A label like "Week 2 (deload)" already says what kind of week it is.
  const heading = (w: WeekLoad) => {
    if (w.kind === 'normal') return w.label;
    const kind = strings.common.kinds[w.kind];
    return w.label.toLowerCase().includes(kind.toLowerCase()) ? w.label : `${w.label} (${kind})`;
  };
  const series = (value: (load: Load) => number | undefined, show: (load: Load) => string): ChartWeek[] =>
    weeks.map((w) => ({
      kind: w.kind,
      planned: value(w.planned),
      done: w.done && value(w.done),
      text: !data.log
        ? `${heading(w)}: ${show(w.planned)}`
        : `${heading(w)}: ${t.planned.toLowerCase()} ${show(w.planned)}, ${w.done ? `${t.done.toLowerCase()} ${show(w.done)}${w.complete ? '' : ` ${t.soFar}`}` : t.nothingYet}`,
    }));

  return (
    <>
      <Crumbs items={[{ label: isLog ? strings.tabs.history : strings.tabs.plans, href: isLog ? '#/history' : '#/plans' }, { label: data.name, href: data.back }, { label: t.title }]} />
      <h2 class="page-title">{t.title}</h2>
      <p class="muted">{isLog ? t.logIntro : t.planIntro}</p>
      {weeks.length === 0 ? (
        <p class="muted">{strings.warnings.noWeeks}</p>
      ) : (
        <>
          <Select
            label={t.exercise}
            value={only}
            options={[{ value: '', label: t.allExercises }, ...loadExercises(data.plan).map((e) => ({ value: e.key, label: e.name }))]}
            onChange={setOnly}
          />
          {isLog && (
            <p class="chart-legend">
              <span>
                <i class="key planned" aria-hidden="true" />
                {t.planned}
              </span>
              <span>
                <i class="key done" aria-hidden="true" />
                {t.done}
              </span>
            </p>
          )}
          <section class="card" aria-labelledby="load-volume">
            <h3 id="load-volume">{t.volume}</h3>
            <p class="muted small">{t.volumeHint}</p>
            <WeekChart title={t.volume} kind="bars" compare={isLog} weeks={series((l) => l.volumeKg, volume)} selected={selected} onSelect={setPicked} />
          </section>
          <section class="card" aria-labelledby="load-average">
            <h3 id="load-average">{t.average}</h3>
            <p class="muted small">{only ? t.averageHintOne : t.averageHintAll}</p>
            <WeekChart title={t.average} kind="line" compare={isLog} weeks={series((l) => l.avgKg, average)} selected={selected} onSelect={setPicked} />
          </section>
          <p class="muted small">{t.legendKinds}</p>
          <details>
            <summary>{t.table}</summary>
            <div class="scroll">
              <table class="progression">
                <thead>
                  <tr>
                    <th scope="col">{t.week}</th>
                    <th scope="col">{t.sets}</th>
                    <th scope="col">{t.reps}</th>
                    <th scope="col">{t.volume}</th>
                    <th scope="col">{t.average}</th>
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((w, i) => {
                    const cell = (show: (load: Load) => string) => (
                      <td>
                        {show(w.planned)}
                        {isLog && <div class="muted">{w.done ? show(w.done) : '–'}</div>}
                      </td>
                    );
                    return (
                      <tr key={i}>
                        <th scope="row">{heading(w)}</th>
                        {cell((l) => String(l.sets))}
                        {cell((l) => String(l.reps))}
                        {cell(volume)}
                        {cell(average)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {isLog && <p class="muted small">{t.tableHint}</p>}
          </details>
        </>
      )}
    </>
  );
}
