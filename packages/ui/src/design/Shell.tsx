import type { ComponentChildren } from "preact";
import { Icon } from "./Icon.tsx";
import { nonEmpty } from "./filled.ts";

/**
 * The sidebar: the chrome beside every view. Its brand (the program's name, a
 * wordmark, and a status line under it) leads; the rest (`children`: the
 * places, what is ready for the owner, the foot) is its panel. Narrower than
 * a desk the brand is a bar over the page, and the panel a drawer its menu
 * button opens, a native popover, so it opens, closes on Escape or a tap
 * outside, and goes with the page without a script. `alert` puts a clay dot
 * on the menu button: something in the drawer is ready for the owner.
 */
export function Sidebar({
  name,
  status,
  alert,
  children,
}: {
  name: string;
  status: ComponentChildren;
  alert?: boolean;
  children: ComponentChildren;
}) {
  return (
    <aside class="sidebar">
      <div class="sidebar__bar">
        <header class="sidebar__brand">
          <a class="sidebar__name t-wordmark" href="/">
            {name}
          </a>
          <div class="sidebar__status">{status}</div>
        </header>
        <button
          type="button"
          class="sidebar__menu btn btn--ghost btn--icon"
          popovertarget="sidebar-panel"
          aria-label="Menu"
          title="Menu"
        >
          <Icon name="menu" />
          {alert === true && (
            <span class="sidebar__menu-dot" aria-hidden="true" />
          )}
        </button>
      </div>
      <div class="sidebar__panel" id="sidebar-panel" popover="auto">
        <div class="sidebar__panel-head">
          <span class="sidebar__panel-name t-wordmark">{name}</span>
          <button
            type="button"
            class="btn btn--ghost btn--icon"
            popovertarget="sidebar-panel"
            popovertargetaction="hide"
            aria-label="Close"
            title="Close"
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </aside>
  );
}

/** A part of the sidebar under a small-capitals head: what is ready for the owner. */
export function SidebarSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ComponentChildren;
}) {
  return (
    <section class="sidebar__section" aria-labelledby={id}>
      <h2 class="t-label" id={id}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A quiet line in the sidebar, in line with its links' text; a link if given one. */
export function SidebarNote({
  href,
  children,
}: {
  href?: string;
  children: ComponentChildren;
}) {
  return nonEmpty(href) ? (
    <a class="sidebar__note" href={href}>
      {children}
    </a>
  ) : (
    <p class="sidebar__note">{children}</p>
  );
}

/** The sidebar's foot: the spend, then the owner's own control (`account`). */
export function SidebarFoot({
  account,
  children,
}: {
  account?: ComponentChildren;
  children?: ComponentChildren;
}) {
  return (
    <footer class="sidebar__foot">
      {children}
      <div class="sidebar__account">{account}</div>
    </footer>
  );
}
