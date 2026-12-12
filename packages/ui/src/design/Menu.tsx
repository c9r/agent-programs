import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Icon, type IconName } from './Icon.tsx';

export type MenuEntry =
  | { kind: 'link'; label: string; href: string; icon?: IconName; external?: boolean }
  | { kind: 'separator' };

/**
 * A button that opens a short menu of places to go, in the menu button pattern.
 * Enter, Space or an arrow opens it on its first item; the arrows, Home and End
 * move; Enter follows an item; Escape and Tab close it, Escape returning focus
 * to the button; a click outside or a change of page closes it. A head, such as who is signed in,
 * can sit above the items without being one of them.
 */
export function MenuButton({ trigger, triggerClass, label, head, entries, placement = 'up' }: {
  trigger: ComponentChildren;
  triggerClass: string;
  label: string;
  head?: ComponentChildren;
  entries: MenuEntry[];
  placement?: 'up' | 'down';
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  const focusAt = (i: number) => { const all = items(); all[(i + all.length) % all.length]?.focus(); };
  const close = (refocus: boolean) => { setOpen(false); if (refocus) button.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    focusAt(0);
    const outside = (e: PointerEvent) => { if (!anchor.current?.contains(e.target as Node)) close(false); };
    const away = () => close(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('astro:before-swap', away);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('astro:before-swap', away); };
  }, [open]);

  const onMenuKey = (e: KeyboardEvent) => {
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(all.length - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'Tab') close(false);
    else if (e.key === ' ' && document.activeElement instanceof HTMLAnchorElement) { e.preventDefault(); document.activeElement.click(); }
  };
  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); }
  };

  return (
    <div class="menu-anchor" ref={anchor}>
      <button ref={button} type="button" class={triggerClass} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)} onKeyDown={onButtonKey}>
        {trigger}
      </button>
      {open && (
        <div class={`menu menu--${placement}`} role="menu" id={id} aria-label={label} ref={menu} onKeyDown={onMenuKey}>
          {head && <div class="menu__head" role="none">{head}</div>}
          {head && <div class="menu__separator" role="separator" />}
          {entries.map((e) => e.kind === 'separator'
            ? <div class="menu__separator" role="separator" />
            : (
              <a role="menuitem" class="menu__item" href={e.href} tabIndex={-1}
                target={e.external ? '_blank' : undefined} rel={e.external ? 'noreferrer' : undefined}
                onClick={() => close(!e.external ? false : true)}>
                {e.icon && <Icon name={e.icon} />}
                {e.label}
                {e.external && <span class="menu__end"><Icon name="external" size="sm" /></span>}
              </a>
            ))}
        </div>
      )}
    </div>
  );
}
