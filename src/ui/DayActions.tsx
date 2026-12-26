import { useState } from 'preact/hooks';
import { strings } from '../config/strings';
import { diffDays, formatDate } from '../domain/dates';
import { logService } from '../services';
import { readPrepDraft, savePrepDraft } from '../services/prepDraft';
import { Dialog } from './components';
import { TextField } from './fields';
import { sessionHref } from './route';

const t = strings.today;

/** Start and Skip for a planned day. Starting on another date than planned offers to shift the rest. */
export function DayActions(p: {
  logId: string;
  dayId: string;
  planned: string;
  today: string;
  onChanged: () => void;
}) {
  const [ask, setAsk] = useState<'shift' | 'skip'>();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const start = async (shift: boolean) => {
    setAsk(undefined);
    try {
      const session = await logService.startDay(p.logId, p.dayId, p.today, shift, readPrepDraft(p.logId, p.dayId));
      savePrepDraft(p.logId, p.dayId, {});
      window.location.hash = sessionHref(session.id);
    } catch {
      setError(t.startFailed);
      p.onChanged();
    }
  };
  const skip = async () => {
    setAsk(undefined);
    try {
      await logService.skipDay(p.logId, p.dayId, p.today, note);
      savePrepDraft(p.logId, p.dayId, {});
      setNote('');
    } catch {
      setError(strings.status.storageError);
    }
    p.onChanged();
  };
  const days = diffDays(p.today, p.planned);

  return (
    <>
      <div class="row wrap">
        <button type="button" class="button" onClick={() => (days === 0 ? void start(false) : setAsk('shift'))}>
          {t.start}
        </button>
        <button type="button" class="button secondary" onClick={() => setAsk('skip')}>
          {t.skipDay}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {ask === 'shift' && (
        <Dialog title={t.shiftTitle} onClose={() => setAsk(undefined)}>
          <p>{t.shiftQuestion(formatDate(p.planned), days)}</p>
          <div class="row end wrap">
            <button type="button" class="button secondary" onClick={() => setAsk(undefined)}>
              {strings.common.cancel}
            </button>
            <button type="button" class="button secondary" onClick={() => void start(false)}>
              {t.keep}
            </button>
            <button type="button" class="button" onClick={() => void start(true)}>
              {t.shift}
            </button>
          </div>
        </Dialog>
      )}
      {ask === 'skip' && (
        <Dialog title={t.skipTitle} onClose={() => setAsk(undefined)}>
          <p>{t.skipMessage}</p>
          <TextField label={t.skipNote} multiline value={note} onInput={setNote} />
          <div class="row end">
            <button type="button" class="button secondary" onClick={() => setAsk(undefined)}>
              {strings.common.cancel}
            </button>
            <button type="button" class="button" onClick={() => void skip()}>
              {t.skipDay}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
