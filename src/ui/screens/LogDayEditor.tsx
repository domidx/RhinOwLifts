import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { findTrainingDay } from '../../domain/planEdit';
import { dayStatus, findDay } from '../../domain/schedule';
import type { Plan } from '../../domain/types';
import { validatePlanDraft } from '../../domain/validate';
import { logService } from '../../services';
import { Crumbs, NotFound } from '../components';
import { DayView } from '../editor/DayView';
import { EntryView } from '../editor/EntryView';
import type { SaveState, Update } from '../editor/usePlanDraft';
import { useLoad } from '../hooks';
import { logDayEditHref, logDayHref, logHref } from '../route';

const t = strings.logEdit;
const DELAY_MS = 400;

/** LOG-6: edits one upcoming day of a log's own copy of the plan. Valid changes autosave. */
export function LogDayEditor({ logId, dayId, entryId }: { logId: string; dayId: string; entryId?: string }) {
  const load = useCallback(() => logService.get(logId), [logId]);
  const { data: log, failed, loaded } = useLoad(load);
  const [plan, setPlan] = useState<Plan>();
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const latest = useRef<Plan>();
  const dirty = useRef(false);
  const timer = useRef<number>();

  useEffect(() => {
    if (log && latest.current === undefined) {
      latest.current = log.plan;
      setPlan(log.plan);
    }
  }, [log]);

  const found = log ? findDay(log, dayId) : undefined;
  const weekId = found?.week.id;
  const issues = useMemo(() => (plan ? validatePlanDraft(plan) : []), [plan]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const draft = latest.current;
    if (!draft || !dirty.current || !weekId || validatePlanDraft(draft).length > 0) return;
    const edited = findTrainingDay(draft.weeks.find((w) => w.id === weekId), dayId);
    if (!edited) return;
    dirty.current = false;
    setSaveState('saving');
    try {
      await logService.updateDay(logId, weekId, dayId, edited, draft.exercises);
      setSaveState(dirty.current ? 'saving' : 'saved');
    } catch {
      dirty.current = true;
      setSaveState('error');
    }
  }, [logId, weekId, dayId]);

  useEffect(() => {
    if (!dirty.current) return;
    window.clearTimeout(timer.current);
    if (issues.length > 0) return setSaveState('invalid');
    setSaveState('saving');
    timer.current = window.setTimeout(() => void flush(), DELAY_MS);
  }, [plan, issues, flush]);
  useEffect(() => () => void flush(), [flush]);

  const update: Update = useCallback((fn) => {
    if (!latest.current) return;
    latest.current = fn(latest.current);
    dirty.current = true;
    setSaveState('saving');
    setPlan(latest.current);
  }, []);

  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (!log || !plan) return loaded && !log ? <NotFound message={strings.log.notFound} /> : null;
  if (!found || !weekId) return <p role="alert">{strings.log.dayNotFound}</p>;
  const locked = dayStatus(log, dayId) !== 'planned' || log.status !== 'active';
  const back = logDayHref(logId, dayId);
  const status =
    saveState === 'invalid' ? t.invalid(issues.length) : saveState === 'saving' ? t.saving : saveState === 'error' ? t.saveError : t.saved;
  const ctx = {
    plan,
    update,
    entryHref: (id: string) => logDayEditHref(logId, dayId, id),
    libraryHref: null,
  };
  return (
    <>
      <Crumbs
        items={[
          { label: strings.tabs.history, href: '#/history' },
          { label: log.name, href: logHref(logId) },
          { label: found.day.label, href: entryId ? logDayEditHref(logId, dayId) : back },
          ...(entryId ? [{ label: t.title }] : []),
        ]}
      />
      <h2 class="page-title">{t.title}</h2>
      {locked ? (
        <>
          <p role="alert">{t.locked}</p>
          <a class="button secondary" href={back}>
            {t.back}
          </a>
        </>
      ) : (
        <>
          <p class="muted">{t.intro}</p>
          <div class={`status${saveState === 'invalid' || saveState === 'error' ? ' warn' : ''}`} role="status">
            {status}
          </div>
          {issues.length > 0 && (
            <ul class="issues" aria-label="Problems">
              {issues.map((issue, i) => (
                <li key={i}>{issue.message}</li>
              ))}
            </ul>
          )}
          {entryId ? <EntryView {...ctx} weekId={weekId} dayId={dayId} entryId={entryId} /> : <DayView {...ctx} weekId={weekId} dayId={dayId} />}
          <p>
            <a class="button secondary" href={entryId ? logDayEditHref(logId, dayId) : back}>
              {t.back}
            </a>
          </p>
        </>
      )}
    </>
  );
}
