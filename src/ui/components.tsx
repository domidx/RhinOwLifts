import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { strings } from '../config/strings';

export function IconButton(p: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ComponentChildren;
}) {
  return (
    <button
      type="button"
      class={`icon-btn${p.danger ? ' danger' : ''}`}
      aria-label={p.label}
      title={p.label}
      disabled={p.disabled}
      onClick={p.onClick}
    >
      <span aria-hidden="true">{p.children}</span>
    </button>
  );
}

/**
 * Drag to reorder: hold the handle and move up or down; the row follows the finger and drops at the
 * nearest position. The up and down buttons next to it do the same without dragging.
 */
function DragHandle(p: { index: number; total: number; onMove: (to: number) => void }) {
  const start = useRef<{ y: number; mid: number; row: HTMLElement; rows: HTMLElement[] }>();
  const targetOf = (dy: number) => {
    const s = start.current!;
    const mid = (r: HTMLElement) => r.getBoundingClientRect().top + r.offsetHeight / 2;
    const y = s.mid + dy;
    let to = p.index;
    s.rows.forEach((r, i) => {
      if (r === s.row) return;
      if (i < p.index && y < mid(r)) to = Math.min(to, i);
      if (i > p.index && y > mid(r)) to = Math.max(to, i);
    });
    return to;
  };
  return (
    <button
      type="button"
      class="icon-btn drag-handle"
      aria-label={strings.common.drag}
      title={strings.common.drag}
      onPointerDown={(e) => {
        const row = e.currentTarget.closest('li') as HTMLElement | null;
        if (!row?.parentElement) return;
        const rows = [...row.parentElement.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.tagName === 'LI');
        if (rows.length !== p.total) return; // the list is not a plain list of these rows: leave it to the buttons
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { y: e.clientY, mid: row.getBoundingClientRect().top + row.offsetHeight / 2, row, rows };
        row.classList.add('dragging');
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (s) s.row.style.transform = `translateY(${e.clientY - s.y}px)`;
      }}
      onPointerUp={(e) => {
        const s = start.current;
        if (!s) return;
        const to = targetOf(e.clientY - s.y);
        start.current = undefined;
        s.row.classList.remove('dragging');
        s.row.style.transform = '';
        if (to !== p.index) p.onMove(to);
      }}
      onPointerCancel={() => {
        const s = start.current;
        start.current = undefined;
        s?.row.classList.remove('dragging');
        if (s) s.row.style.transform = '';
      }}
    >
      <span aria-hidden="true">⠿</span>
    </button>
  );
}

export function ReorderButtons(p: {
  index: number;
  total: number;
  onMove: (to: number) => void;
  earlier?: boolean;
  /** Also show a drag handle; the buttons' row must be an `li` in a plain list of `total` items. */
  drag?: boolean;
}) {
  const [up, down] = p.earlier
    ? [strings.common.moveEarlier, strings.common.moveLater]
    : [strings.common.moveUp, strings.common.moveDown];
  return (
    <>
      {p.drag === true && p.total > 1 && <DragHandle index={p.index} total={p.total} onMove={p.onMove} />}
      <IconButton label={up} disabled={p.index <= 0} onClick={() => p.onMove(p.index - 1)}>
        ↑
      </IconButton>
      <IconButton label={down} disabled={p.index >= p.total - 1} onClick={() => p.onMove(p.index + 1)}>
        ↓
      </IconButton>
    </>
  );
}

export function Tag(p: { children: ComponentChildren; tone?: 'deload' | 'test' | 'warm' }) {
  return <span class={`tag${p.tone ? ` ${p.tone}` : ''}`}>{p.children}</span>;
}

export function Dialog(p: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} class="dialog" onClose={p.onClose} aria-label={p.title}>
      <h2>{p.title}</h2>
      {p.children}
    </dialog>
  );
}

export function ConfirmDialog(p: {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog title={p.title} onClose={p.onCancel}>
      <p>{p.message}</p>
      <div class="row end">
        <button type="button" class="button secondary" onClick={p.onCancel}>
          {strings.common.cancel}
        </button>
        <button type="button" class="button danger" onClick={p.onConfirm}>
          {p.confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

/** For a link to something that has been deleted, here or on another device. */
export function NotFound({ message }: { message: string }) {
  return (
    <section class="card">
      <p role="alert">{message}</p>
      <a class="button" href="#/today">
        {strings.session.toToday}
      </a>
    </section>
  );
}

export function Crumbs(p: { items: { label: string; href?: string }[] }) {
  return (
    <nav class="crumbs" aria-label="Breadcrumb">
      {p.items.map((item, i) => (
        <span key={i}>
          {i > 0 && <span aria-hidden="true"> › </span>}
          {item.href ? <a href={item.href}>{item.label}</a> : <span aria-current="page">{item.label}</span>}
        </span>
      ))}
    </nav>
  );
}
