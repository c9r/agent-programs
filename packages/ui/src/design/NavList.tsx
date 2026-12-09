import type { ComponentChildren } from 'preact';

export interface NavItem { href: string; label: ComponentChildren; current?: boolean; end?: ComponentChildren }

/** The places in the app or in a view, as links, the current one marked. */
export function NavList({ label, items }: { label: string; items: NavItem[] }) {
  return (
    <nav aria-label={label}>
      <ul class="nav-list" role="list">
        {items.map((n) => (
          <li>
            <a class="nav-list__link" href={n.href} aria-current={n.current ? 'page' : undefined}>
              {n.label}
              {n.end !== undefined && <span class="nav-list__end">{n.end}</span>}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
