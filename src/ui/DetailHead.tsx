import { strings } from '../config/strings';
import { progress } from '../domain/schedule';
import type { Plan, TrainingLog } from '../domain/types';
import { Crumbs, Tag } from './components';
import {
  logHref,
  logLoadHref,
  logManageHref,
  logProgressionHref,
  planHref,
  planLoadHref,
  planManageHref,
  planProgressionHref,
  scheduleHref,
} from './route';

export type View = 'weeks' | 'progression' | 'load' | 'manage';
const t = strings.views;

/** The views of one log or plan. Switching replaces the history entry, so Back leaves the log or plan. */
function ViewTabs({ current, hrefs }: { current: View; hrefs: Record<View, string> }) {
  return (
    <nav class="view-tabs" aria-label={t.label}>
      {(Object.keys(hrefs) as View[]).map((view) => (
        <a
          key={view}
          href={hrefs[view]}
          aria-current={view === current ? 'page' : undefined}
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey) return;
            e.preventDefault();
            window.location.replace(hrefs[view]);
          }}
        >
          {t[view]}
        </a>
      ))}
    </nav>
  );
}

export function LogHead({ log, view }: { log: TrainingLog; view: View }) {
  const { done, total } = progress(log);
  return (
    <>
      <Crumbs items={[{ label: strings.tabs.history, href: '#/history' }, { label: log.name }]} />
      <div class="row between">
        <h2 class="page-title">{log.name}</h2>
        <Tag>{strings.history.status[log.status]}</Tag>
      </div>
      <p class="muted head-line">
        {strings.history.progress(done, total)} · {log.planName}
      </p>
      <ViewTabs
        current={view}
        hrefs={{
          weeks: logHref(log.id),
          progression: logProgressionHref(log.id),
          load: logLoadHref(log.id),
          manage: logManageHref(log.id),
        }}
      />
    </>
  );
}

export function PlanHead({ plan, view }: { plan: Plan; view: View }) {
  return (
    <>
      <Crumbs items={[{ label: strings.tabs.plans, href: '#/plans' }, { label: plan.name }]} />
      <h2 class="page-title">{plan.name}</h2>
      {plan.description && <p class="muted head-line">{plan.description}</p>}
      <a class="button wide" href={scheduleHref(plan.id)}>
        {strings.plansUi.schedule}
      </a>
      <ViewTabs
        current={view}
        hrefs={{
          weeks: planHref(plan.id),
          progression: planProgressionHref(plan.id),
          load: planLoadHref(plan.id),
          manage: planManageHref(plan.id),
        }}
      />
    </>
  );
}
