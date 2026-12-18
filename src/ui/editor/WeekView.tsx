import { useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { cloneDay, insertDay, mapWeek, moveDay, newRestDay, newTrainingDay, placeDay, trainingDayCount } from '../../domain/planEdit';
import type { Day, Week, WeekKind } from '../../domain/types';
import { ReorderButtons } from '../components';
import { Select, TextField } from '../fields';
import { editHref } from '../route';
import type { Ctx } from './common';

const t = strings.editor;
const KINDS = (Object.keys(strings.common.kinds) as WeekKind[]).map((value) => ({ value, label: strings.common.kinds[value] }));

export function WeekView({ plan, update, weekId }: Ctx & { weekId: string }) {
  const week = plan.weeks.find((w) => w.id === weekId);
  const [selected, setSelected] = useState<number>();
  if (!week) return <p role="alert">{t.notFound}</p>;
  const length = plan.weekLengthDays ?? 7;
  const edit = (fn: (w: Week) => Week) => update((p) => mapWeek(p, weekId, fn));
  const cells = Array.from({ length: Math.max(length, week.days.length) }, (_, i) => week.days[i]);
  const what = (d: Day | undefined) => (d === undefined ? t.emptyDay : d.rest === true ? strings.common.restDay : d.label);
  const day = selected === undefined ? undefined : week.days[selected];
  const addTraining = (i: number) => {
    const created = newTrainingDay(t.newDayLabel(trainingDayCount(week) + 1));
    edit((w) => placeDay(w, i, created));
    setSelected(i);
  };

  return (
    <>
      <div class="card fields">
        <TextField label={t.weekLabel} value={week.label} onInput={(label) => edit((w) => ({ ...w, label }))} />
        <Select label={t.weekKind} value={week.kind ?? 'normal'} options={KINDS} onChange={(kind) => edit((w) => ({ ...w, kind }))} />
        <TextField label={t.note} multiline value={week.note ?? ''} onInput={(note) => edit(({ note: _n, ...w }) => (note ? { ...w, note } : w))} />
      </div>
      <h2>{t.calendarDays}</h2>
      <p class="muted">{t.calendarHint}</p>
      <div class="days" style={{ '--cols': Math.min(7, Math.max(length, 1)) }}>
        {cells.map((d, i) => (
          <button
            key={i}
            type="button"
            class={`cell${d === undefined || d.rest === true ? ' rest' : ''}${selected === i ? ' selected' : ''}`}
            aria-pressed={selected === i}
            aria-label={t.cellLabel(i + 1, what(d))}
            onClick={() => setSelected(i)}
          >
            <small>{i + 1}</small>
            <span>{what(d)}</span>
          </button>
        ))}
      </div>
      {selected !== undefined && (
        <section class="card" aria-label={t.cellLabel(selected + 1, what(day))}>
          <h3>{t.cellLabel(selected + 1, what(day))}</h3>
          <div class="row wrap">
            {day !== undefined && day.rest !== true && (
              <a class="button" href={editHref(plan.id, 'w', weekId, 'd', day.id)}>
                {t.openDay}
              </a>
            )}
            {(day === undefined || day.rest === true) && (
              <button type="button" class="button" onClick={() => addTraining(selected)}>
                {t.addTraining}
              </button>
            )}
            {(day === undefined || (day.rest !== true)) && (
              <button
                type="button"
                class="button secondary"
                onClick={() => edit((w) => placeDay(w, selected, newRestDay()))}
              >
                {t.markRest}
              </button>
            )}
            {day !== undefined && day.rest !== true && (
              <button
                type="button"
                class="button secondary"
                onClick={() => edit((w) => insertDay(w, selected + 1, cloneDay(day)))}
              >
                {t.duplicateDay}
              </button>
            )}
            {day !== undefined && (
              <ReorderButtons
                earlier
                index={selected}
                total={week.days.length}
                onMove={(to) => {
                  edit((w) => moveDay(w, selected, to));
                  setSelected(to);
                }}
              />
            )}
          </div>
        </section>
      )}
    </>
  );
}
