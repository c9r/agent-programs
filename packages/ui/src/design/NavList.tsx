import type { ComponentChildren } from 'preact';
import { Icon, type IconName } from './Icon.tsx';

export interface NavItem { href: string; label: ComponentChildren; icon?: IconName; current?: boolean; end?: ComponentChildren }

/** The places in the app or in a view, as links, the current one marked. */
/**
 * `on` says what it sits on: the canvas (the sidebar), where the current place
 * takes the sheet's color, or the sheet itself, where it is a pressed wash.
 */
export function NavList({ label, items, on = 'canvas' }: { label: string; items: NavItem[]; on?: 'canvas' | 'sheet' }) {
  return (
    <nav aria-label={label}>
      <ul class={on === 'sheet' ? 'nav-list nav-list--sheet' : 'nav-list'} role="list">
        {items.map((n) => (
          <li>
            <a class="nav-list__link" href={n.href} aria-current={n.current ? 'page' : undefined}>
              {n.icon && <Icon name={n.icon} />}
              {n.label}
              {n.end !== undefined && <span class="nav-list__end">{n.end}</span>}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
