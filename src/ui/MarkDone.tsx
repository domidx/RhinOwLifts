import { useState } from 'preact/hooks';
import { strings } from '../config/strings';
import { isDateString } from '../domain/dates';
import { Dialog } from './components';

const t = strings.markDone;

/** A labelled date input that reports valid dates only. */
export function DateInput(p: { id: string; label: string; value: string; onInput: (value: string) => void }) {
  const bad = !isDateString(p.value);
  return (
    <div class="field">
      <label for={p.id}>{p.label}</label>
      <input id={p.id} type="date" value={p.value} aria-invalid={bad ? 'true' : undefined} onInput={(e) => p.onInput(e.currentTarget.value)} />
      {bad && <small class="error">{t.invalidDate}</small>}
    </div>
  );
}

/** Asks for the date a day was done, then confirms. */
export function MarkDoneDialog(p: { defaultDate: string; onCancel: () => void; onConfirm: (date: string) => void }) {
  const [date, setDate] = useState(p.defaultDate);
  return (
    <Dialog title={t.title} onClose={p.onCancel}>
      <p>{t.text}</p>
      <DateInput id="done-date" label={t.dateLabel} value={date} onInput={setDate} />
      <div class="row end">
        <button type="button" class="button secondary" onClick={p.onCancel}>
          {strings.common.cancel}
        </button>
        <button type="button" class="button" disabled={!isDateString(date)} onClick={() => p.onConfirm(date)}>
          {t.confirm}
        </button>
      </div>
    </Dialog>
  );
}

/** Catch-up for a log: everything planned up to a date becomes done. */
export function CatchUpDialog(p: { defaultDate: string; count: (date: string) => number; onCancel: () => void; onConfirm: (date: string) => void }) {
  const [date, setDate] = useState(p.defaultDate);
  const n = isDateString(date) ? p.count(date) : 0;
  return (
    <Dialog title={t.catchUpTitle} onClose={p.onCancel}>
      <DateInput id="catchup-date" label={t.dateLabel} value={date} onInput={setDate} />
      <p role="status">{t.catchUpText(n)}</p>
      <div class="row end">
        <button type="button" class="button secondary" onClick={p.onCancel}>
          {strings.common.cancel}
        </button>
        <button type="button" class="button" disabled={n === 0} onClick={() => p.onConfirm(date)}>
          {t.confirm}
        </button>
      </div>
    </Dialog>
  );
}
