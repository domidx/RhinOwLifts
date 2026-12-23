import { useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { calendarItems, monthGrid, monthOf, shiftMonth, type CalendarKind } from '../../domain/calendar';
import { formatDateYear, todayLocal } from '../../domain/dates';
import { logService } from '../../services';
import { Crumbs } from '../components';
import { useLoad } from '../hooks';
import { logDayHref, sessionDetailHref } from '../route';

const t = strings.calendar;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SYMBOL: Record<CalendarKind, string> = { completed: '●', skipped: '✕', 'in-progress': '◐', planned: '○' };

export function Calendar({ month: initial }: { month?: string }) {
  const today = todayLocal();
  const [month, setMonth] = useState(initial ?? monthOf(today));
  const [selected, setSelected] = useState<string>();
  const turn = (by: number) => {
    setMonth(shiftMonth(month, by));
    setSelected(undefined);
  };
  const { data, failed } = useLoad(logService.list);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!data) return null;
  const items = calendarItems(data);
  const grid = monthGrid(month);
  const open = selected ?? (monthOf(today) === month ? today : undefined);
  const [y, m] = month.split('-').map(Number) as [number, number];
  const picked = open ? (items.get(open) ?? []) : [];
  return (
    <>
      <Crumbs items={[{ label: strings.tabs.history, href: '#/history' }, { label: t.title }]} />
      <div class="row between">
        <button type="button" class="button secondary" aria-label={t.previous} onClick={() => turn(-1)}>
          ‹
        </button>
        <h2 class="page-title" aria-live="polite">
          {MONTHS[m - 1]} {y}
        </h2>
        <button type="button" class="button secondary" aria-label={t.next} onClick={() => turn(1)}>
          ›
        </button>
      </div>
      <div class="calendar" aria-label={`${MONTHS[m - 1]} ${y}`}>
        <div class="calendar-row head">
          {t.weekdays.map((d) => (
            <span key={d}>
              {d}
            </span>
          ))}
        </div>
        {Array.from({ length: grid.length / 7 }, (_, w) => (
          <div key={w} class="calendar-row">
            {grid.slice(w * 7, w * 7 + 7).map((date) => {
              const list = items.get(date) ?? [];
              const inMonth = monthOf(date) === month;
              return (
                <button
                  key={date}
                  type="button"
                  class={`calendar-cell${inMonth ? '' : ' out'}${date === today ? ' today' : ''}${date === open ? ' selected' : ''}`}
                  aria-label={`${formatDateYear(date)}${list.length ? `, ${t.count(list.length)}` : ''}`}
                  aria-pressed={date === open}
                  onClick={() => setSelected(date)}
                >
                  <span>{Number(date.slice(8))}</span>
                  <span class="calendar-marks" aria-hidden="true">
                    {list.slice(0, 3).map((i, k) => (
                      <span key={k} class={`mark ${i.kind}`}>
                        {SYMBOL[i.kind]}
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p class="muted">{t.legend}</p>
      {open && (
        <section aria-labelledby="cal-day">
          <h2 id="cal-day">{formatDateYear(open)}</h2>
          {picked.length === 0 && <p class="muted">{t.nothing}</p>}
          <ul class="list">
            {picked.map((i) => (
              <li key={`${i.logId}:${i.dayId}:${i.sessionId ?? 'p'}`} class="card">
                <a class="item-link" href={i.sessionId ? sessionDetailHref(i.sessionId) : logDayHref(i.logId, i.dayId)}>
                  <strong>{i.label || t.workout}</strong>
                  <span class="muted">
                    {i.logName} · {t.kind[i.kind]}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
