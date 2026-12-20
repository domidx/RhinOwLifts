import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { strings } from '../config/strings';

export interface Action {
  key: string;
  label: string;
  /** A link when given, otherwise a button. */
  href?: string;
  onClick?: () => void;
  tone?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}

const GAP = 8;
const MORE_WIDTH = 48;

const toneClass = (a: Action) => (a.tone === 'primary' ? '' : a.tone === 'danger' ? ' danger' : ' secondary');

/**
 * One row of action buttons. As many fit as the width allows, in the given order; the rest go behind a
 * "⋯" button that opens a menu. Put the most important action first and the destructive one last.
 */
export function ActionBar({ actions }: { actions: Action[] }) {
  const host = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number>(actions.length);
  const [open, setOpen] = useState(false);
  const signature = actions.map((a) => a.label).join('|');

  const recompute = () => {
    const h = host.current;
    const m = measure.current;
    if (!h || !m) return;
    const widths = [...m.children].map((c) => (c as HTMLElement).offsetWidth);
    const total = widths.reduce((s, w) => s + w, 0) + GAP * Math.max(0, widths.length - 1);
    if (total <= h.clientWidth) return setFit(widths.length);
    let room = h.clientWidth - MORE_WIDTH - GAP;
    let n = 0;
    for (const w of widths) {
      if (w > room) break;
      room -= w + GAP;
      n += 1;
    }
    setFit(n);
  };

  useLayoutEffect(recompute, [signature]);
  useEffect(() => {
    const h = host.current;
    if (!h || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(recompute);
    ro.observe(h);
    return () => ro.disconnect();
  }, [signature]);

  useLayoutEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !toggle.current?.contains(t)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[role=menuitem]:not([disabled])')?.focus();
  }, [open]);

  const shown = actions.slice(0, fit);
  const hidden = actions.slice(fit);
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) toggle.current?.focus();
  };
  const onMenuKey = (e: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(at + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(at - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div class="actionbar actions" ref={host}>
      <div class="actionbar-measure" ref={measure} aria-hidden="true">
        {actions.map((a) => (
          <span key={a.key} class={`button${toneClass(a)}`}>
            {a.label}
          </span>
        ))}
      </div>
      <div class="actionbar-row">
        {shown.map((a) =>
          a.href !== undefined && !a.disabled ? (
            <a key={a.key} class={`button${toneClass(a)}`} href={a.href}>
              {a.label}
            </a>
          ) : (
            <button key={a.key} type="button" class={`button${toneClass(a)}`} disabled={a.disabled} onClick={a.onClick}>
              {a.label}
            </button>
          ),
        )}
        {hidden.length > 0 && (
          <div class="actionbar-more">
            <button
              type="button"
              ref={toggle}
              class="icon-btn"
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label={strings.common.moreActions}
              title={strings.common.moreActions}
              onClick={() => setOpen(!open)}
            >
              <span aria-hidden="true">⋯</span>
            </button>
            {open && (
              <div class="menu" role="menu" ref={menu} onKeyDown={onMenuKey}>
                {hidden.map((a) =>
                  a.href !== undefined && !a.disabled ? (
                    <a key={a.key} role="menuitem" class="menu-item" href={a.href} onClick={() => close(false)}>
                      {a.label}
                    </a>
                  ) : (
                    <button
                      key={a.key}
                      type="button"
                      role="menuitem"
                      class={`menu-item${a.tone === 'danger' ? ' danger' : ''}`}
                      disabled={a.disabled}
                      onClick={() => {
                        close(false);
                        a.onClick?.();
                      }}
                    >
                      {a.label}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
