import type { ComponentChildren } from "preact";

/** What isn't there yet, said plainly where it would be. */
export function Empty({
  title,
  children,
}: {
  title?: string;
  children?: ComponentChildren;
}) {
  return (
    <div class="empty">
      {title && <div class="empty__title">{title}</div>}
      {children}
    </div>
  );
}
