import { useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { planService, type PlanSummary } from '../../services';
import { ActionBar } from '../ActionBar';
import { ConfirmDialog } from '../components';
import { exportActions, planExport } from '../exportActions';
import { useLoad } from '../hooks';
import { ImportPanel } from '../ImportPanel';
import { editHref, planHref, scheduleHref } from '../route';

const t = strings.plansUi;
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });

export function Plans() {
  const { data, failed, reload } = useLoad(planService.list);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<PlanSummary>();
  const [error, setError] = useState('');

  const guard = (action: () => Promise<unknown>) => async () => {
    try {
      await action();
      setError('');
      reload();
    } catch {
      setError(strings.status.storageError);
    }
  };

  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  return (
    <>
      <div class="row wrap">
        <button
          type="button"
          class="button"
          onClick={guard(async () => {
            const plan = await planService.createBlank();
            window.location.hash = editHref(plan.id);
          })}
        >
          {t.new}
        </button>
        <button type="button" class="button secondary" aria-expanded={importing} onClick={() => setImporting(!importing)}>
          {t.import}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {importing && <ImportPanel onDone={() => reload()} />}
      {data?.length === 0 && <p class="muted">{strings.plans.empty}</p>}
      <ul class="list grid">
        {data?.map((plan) => (
          <li key={plan.id} class="card">
            <h2>
              <a href={planHref(plan.id)}>{plan.name}</a>
            </h2>
            <p>{strings.plans.summary(plan.weeks, plan.trainingDays)}</p>
            <p class="muted">
              {t.activeLogs(plan.activeLogs)} · {strings.plans.updated(date.format(new Date(plan.updatedAt)))}
            </p>
            <ActionBar
              actions={[
                { key: 'schedule', label: t.schedule, href: scheduleHref(plan.id), tone: 'primary' },
                { key: 'open', label: strings.common.open, href: planHref(plan.id) },
                { key: 'edit', label: strings.common.edit, href: editHref(plan.id) },
                { key: 'duplicate', label: strings.common.duplicate, onClick: guard(() => planService.duplicate(plan.id)) },
                ...exportActions(planExport(plan.id), setError),
                { key: 'delete', label: strings.common.delete, tone: 'danger', onClick: () => setDeleting(plan) },
              ]}
            />
          </li>
        ))}
      </ul>
      {deleting && (
        <ConfirmDialog
          title={t.deleteTitle}
          message={t.deleteMessage(deleting.name)}
          confirmLabel={strings.common.delete}
          onCancel={() => setDeleting(undefined)}
          onConfirm={() => {
            const id = deleting.id;
            setDeleting(undefined);
            void guard(() => planService.remove(id))();
          }}
        />
      )}
    </>
  );
}
