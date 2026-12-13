import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { Avatar } from "./Avatar.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { filled } from "./filled.ts";

export type MenuEntry =
  | {
      kind: "link";
      label: string;
      href: string;
      icon?: IconName;
      external?: boolean;
    }
  | { kind: "separator" };

/**
 * A button that opens a short menu of places to go, in the menu button pattern.
 * Enter, Space or an arrow opens it on its first item; the arrows, Home and End
 * move; Enter follows an item; Escape and Tab close it, Escape returning focus
 * to the button; a click outside or a change of page closes it. A head, such as who is signed in,
 * can sit above the items without being one of them.
 */
export function MenuButton({
  trigger,
  triggerClass,
  label,
  head,
  entries,
  placement = "up",
}: {
  trigger: ComponentChildren;
  triggerClass: string;
  label: string;
  head?: ComponentChildren;
  entries: MenuEntry[];
  placement?: "up" | "down";
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const items = () => [
    ...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
  ];
  const focusAt = (i: number) => {
    const all = items();
    all[(i + all.length) % all.length]?.focus();
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    focusAt(0);
    const outside = (e: PointerEvent) => {
      const target = e.target instanceof Node ? e.target : null;
      if (anchor.current?.contains(target) !== true) close(false);
    };
    const away = () => close(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("astro:before-swap", away);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("astro:before-swap", away);
    };
  }, [open]);

  const onMenuKey = (e: KeyboardEvent) => {
    const all = items();
    const active = document.activeElement;
    const i = active instanceof HTMLElement ? all.indexOf(active) : -1;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusAt(i + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusAt(i - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusAt(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusAt(all.length - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "Tab") close(false);
    else if (
      e.key === " " &&
      document.activeElement instanceof HTMLAnchorElement
    ) {
      e.preventDefault();
      document.activeElement.click();
    }
  };
  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
    }
  };

  return (
    <div class="menu-anchor" ref={anchor}>
      <button
        ref={button}
        type="button"
        class={triggerClass}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={onButtonKey}
      >
        {trigger}
      </button>
      {open && (
        <div
          class={`menu menu--${placement}`}
          role="menu"
          id={id}
          aria-label={label}
          ref={menu}
          onKeyDown={onMenuKey}
        >
          <MenuItems
            head={head}
            entries={entries}
            onPick={(e) => close(Boolean(e.external))}
          />
        </div>
      )}
    </div>
  );
}

function MenuItems({
  head,
  entries,
  onPick,
  demo,
}: {
  head?: ComponentChildren;
  entries: MenuEntry[];
  onPick?: (e: Extract<MenuEntry, { kind: "link" }>) => void;
  demo?: number | undefined;
}) {
  return (
    <>
      {filled(head) && (
        <div class="menu__head" role="none">
          {head}
        </div>
      )}
      {filled(head) && <div class="menu__separator" role="separator" />}
      {entries.map((e, i) =>
        e.kind === "separator" ? (
          <div class="menu__separator" role="separator" />
        ) : (
          <a
            role="menuitem"
            class="menu__item"
            href={e.href}
            tabIndex={-1}
            data-demo={demo === i ? "hover" : undefined}
            target={e.external === true ? "_blank" : undefined}
            rel={e.external === true ? "noreferrer" : undefined}
            onClick={() => onPick?.(e)}
          >
            {e.icon && <Icon name={e.icon} />}
            {e.label}
            {e.external === true && (
              <span class="menu__end">
                <Icon name="external" size="sm" />
              </span>
            )}
          </a>
        ),
      )}
    </>
  );
}

/**
 * A menu's panel set in place, open, as the library shows it; `hovered`
 * marks the entry under the pointer.
 */
export function MenuPanel({
  label,
  head,
  entries,
  hovered,
}: {
  label: string;
  head?: ComponentChildren;
  entries: MenuEntry[];
  hovered?: number;
}) {
  return (
    <div class="menu menu--static" role="menu" aria-label={label}>
      <MenuItems head={head} entries={entries} demo={hovered} />
    </div>
  );
}

/**
 * What the account control shows: the owner's mark, who they are and how
 * they are signed in, and the chevron that says it opens a menu. Set as a
 * MenuButton's trigger, with the trigger class `account`.
 */
export function AccountLabel({ name, sub }: { name: string; sub: string }) {
  return (
    <>
      <Avatar />
      <span class="account__who">
        <span class="account__name">{name}</span>
        <span class="account__sub">{sub}</span>
      </span>
      <Icon name="chevronUpDown" size="sm" />
    </>
  );
}
