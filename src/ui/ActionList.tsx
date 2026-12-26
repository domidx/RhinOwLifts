import type { Action } from './ActionBar';

export type IconName = 'edit' | 'check' | 'stop' | 'arrow' | 'refresh' | 'download' | 'share' | 'trash';
export type ListAction = Action & { icon: IconName };

const PATHS: Record<IconName, string> = {
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  check: 'M4 12.5l5 5L20 6.5',
  stop: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM5.7 5.7l12.6 12.6',
  arrow: 'M4 12h16M14 6l6 6l-6 6',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5',
  download: 'M12 3v12M7 10l5 5l5-5M5 21h14',
  share: 'M12 15V3M7 8l5-5l5 5M5 12v9h14v-9',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
};

const Icon = ({ name }: { name: IconName }) => (
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

/** A titled group of full-width action rows, every one of them in sight. */
export function ActionList({ title, actions }: { title?: string; actions: ListAction[] }) {
  return (
    <section class="action-group" aria-label={title}>
      {title && <h3>{title}</h3>}
      <ul>
        {actions.map((a) => {
          const body = (
            <>
              <Icon name={a.icon} />
              <span class="grow">{a.label}</span>
              <span class="chevron" aria-hidden="true">
                ›
              </span>
            </>
          );
          const cls = `action-row${a.tone === 'danger' ? ' danger' : ''}`;
          return (
            <li key={a.key}>
              {a.href ? (
                <a class={cls} href={a.href}>
                  {body}
                </a>
              ) : (
                <button type="button" class={cls} disabled={a.disabled} onClick={a.onClick}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
