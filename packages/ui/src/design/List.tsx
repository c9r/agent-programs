import type { ComponentChildren } from 'preact';

/** Rows divided by hairlines. Dense for logs the owner scans. */
export function List({ dense, label, children }: { dense?: boolean; label?: string; children: ComponentChildren }) {
  return <ul class={dense ? 'list list--dense' : 'list'} aria-label={label} role="list">{children}</ul>;
}

export function ListRow({ class: cls, children }: { class?: string; children: ComponentChildren }) {
  return <li class={cls ? `list__row ${cls}` : 'list__row'}>{children}</li>;
}

/** The last line of a list, for its one action (show all, load more). */
export function ListFoot({ children }: { children: ComponentChildren }) {
  return <div class="list__foot">{children}</div>;
}
