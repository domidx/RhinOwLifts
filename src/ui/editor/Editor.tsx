import { strings } from '../../config/strings';
import { findTrainingDay, hasKey } from '../../domain/planEdit';
import { locationLabel } from '../../domain/validate';
import { Crumbs } from '../components';
import { editHref, planHref, type EditView } from '../route';
import { DayView } from './DayView';
import { EntryView } from './EntryView';
import { LibraryView } from './LibraryView';
import { OverviewView } from './OverviewView';
import { usePlanDraft } from './usePlanDraft';
import { WeekView } from './WeekView';

const t = strings.editor;

export function Editor({ planId, edit }: { planId: string; edit: EditView }) {
  const draft = usePlanDraft(planId);
  const { plan } = draft;
  if (draft.status === 'loading') return null;
  if (draft.status === 'failed') return <p role="alert">{strings.status.storageError}</p>;
  if (!plan) return <p role="alert">{strings.plansUi.notFound}</p>;
  const ctx = { plan, update: draft.update };

  const week = 'weekId' in edit ? plan.weeks.find((w) => w.id === edit.weekId) : undefined;
  const day = 'dayId' in edit ? findTrainingDay(week, edit.dayId) : undefined;
  const entry = 'entryId' in edit ? day?.exercises.find((e) => e.id === edit.entryId) : undefined;
  const entryName = entry && hasKey(plan.exercises, entry.exercise) ? plan.exercises[entry.exercise]?.name : undefined;

  const crumbs = [
    { label: strings.tabs.plans, href: '#/plans' },
    { label: plan.name || t.plan, href: edit.view === 'overview' ? undefined : editHref(plan.id) },
  ];
  if (edit.view === 'library') crumbs.push({ label: t.exerciseLibrary, href: undefined });
  if (week) crumbs.push({ label: week.label, href: edit.view === 'week' ? undefined : editHref(plan.id, 'w', week.id) });
  if (week && day) crumbs.push({ label: day.label, href: edit.view === 'day' ? undefined : editHref(plan.id, 'w', week.id, 'd', day.id) });
  if (entry) crumbs.push({ label: entryName ?? entry.exercise, href: undefined });

  const status =
    draft.saveState === 'invalid'
      ? t.invalid(draft.issues.length)
      : draft.saveState === 'saving'
        ? t.saving
        : draft.saveState === 'error'
          ? t.saveError
          : t.saved;

  return (
    <>
      <div class="editor-bar">
        <Crumbs items={crumbs} />
        <a class="button secondary" href={planHref(plan.id)}>
          {strings.common.back}
        </a>
      </div>
      <div class={`status${draft.saveState === 'invalid' || draft.saveState === 'error' ? ' warn' : ''}`} role="status">
        {status}
        {draft.canUndo && (
          <>
            {' '}
            <span>{t.deleted}</span>{' '}
            <button type="button" class="link" onClick={draft.undo}>
              {strings.common.undo}
            </button>
          </>
        )}
      </div>
      {draft.issues.length > 0 && (
        <ul class="issues" aria-label="Problems">
          {draft.issues.map((issue, i) => (
            <li key={i}>
              <strong>{locationLabel(plan, issue.path) || t.plan}</strong>: {issue.message}
            </li>
          ))}
        </ul>
      )}
      {edit.view === 'overview' && <OverviewView {...ctx} logCount={draft.logCount} />}
      {edit.view === 'library' && <LibraryView {...ctx} />}
      {edit.view === 'week' && <WeekView {...ctx} weekId={edit.weekId} />}
      {edit.view === 'day' && <DayView {...ctx} weekId={edit.weekId} dayId={edit.dayId} />}
      {edit.view === 'entry' && <EntryView {...ctx} weekId={edit.weekId} dayId={edit.dayId} entryId={edit.entryId} />}
    </>
  );
}
