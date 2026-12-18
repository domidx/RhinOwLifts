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

export function ReorderButtons(p: {
  index: number;
  total: number;
  onMove: (to: number) => void;
  earlier?: boolean;
}) {
  const [up, down] = p.earlier
    ? [strings.common.moveEarlier, strings.common.moveLater]
    : [strings.common.moveUp, strings.common.moveDown];
  return (
    <>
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
