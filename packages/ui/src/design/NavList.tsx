import type { ComponentChildren } from "preact";
import { Icon, type IconName } from "./Icon.tsx";

export interface NavItem {
  href: string;
  label: ComponentChildren;
  icon?: IconName;
  current?: boolean;
  end?: ComponentChildren;
}

/**
 * The places in the app or in a view, as links, the current one marked by a
 * pressed wash on whatever layer the list sits on.
 */
export function NavList({ label, items }: { label: string; items: NavItem[] }) {
  return (
    <nav aria-label={label}>
      <ul class="nav-list" role="list">
        {items.map((n) => (
          <li>
            <a
              class="nav-list__link"
              href={n.href}
              aria-current={n.current === true ? "page" : undefined}
            >
              {n.icon && <Icon name={n.icon} />}
              {n.label}
              {n.end !== undefined && (
                <span class="nav-list__end">{n.end}</span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
