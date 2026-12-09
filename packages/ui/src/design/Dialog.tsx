import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/**
 * A decision that stops everything else until it's made: a native modal dialog,
 * so focus stays inside it, Escape cancels it, and the page behind is inert. It
 * opens focused on its safe choice, never on the act it confirms.
 */
export function Dialog({ open, title, onClose, children, actions }: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ComponentChildren;
  actions: ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} class="dialog" aria-labelledby="dialog-title" onClose={onClose} onCancel={onClose}>
      <div class="dialog__body">
        <h2 id="dialog-title">{title}</h2>
        {children}
      </div>
      <div class="dialog__bar">{actions}</div>
    </dialog>
  );
}
