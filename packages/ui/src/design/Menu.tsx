import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Icon, type IconName } from './Icon.tsx';

export interface MenuChoice<K extends string> { key: K; label: string; icon?: IconName }

/**
 * A button that opens a short menu of choices, one of them checked. It follows
 * the menu button pattern: Enter, Space or an arrow opens it on the checked
 * choice; the arrows, Home and End move; Enter or Space chooses; Escape and Tab
 * close it, and focus returns to the button.
 */
export function ChoiceMenu<K extends string>({ trigger, title, choices, value, onChange, placement = 'up' }: {
  trigger: ComponentChildren;
  title: string;
  choices: Array<MenuChoice<K>>;
  value: K;
  onChange: (key: K) => void;
  placement?: 'up' | 'down';
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
  const focusAt = (i: number) => { const all = items(); all[(i + all.length) % all.length]?.focus(); };
  const close = (refocus: boolean) => { setOpen(false); if (refocus) button.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    focusAt(Math.max(0, choices.findIndex((c) => c.key === value)));
    const outside = (e: PointerEvent) => { if (!anchor.current?.contains(e.target as Node)) close(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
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
  };
  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); }
  };

  return (
    <div class="menu-anchor" ref={anchor}>
      <button ref={button} type="button" class="btn btn--ghost btn--block btn--row" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)} onKeyDown={onButtonKey}>
        {trigger}
      </button>
      {open && (
        <div class={`menu menu--${placement}`} role="menu" id={id} aria-label={title} ref={menu} onKeyDown={onMenuKey}>
          <div class="menu__label t-label" aria-hidden="true">{title}</div>
          {choices.map((c) => (
            <button type="button" role="menuitemradio" class="menu__item" aria-checked={c.key === value} tabIndex={-1}
              onClick={() => { onChange(c.key); close(true); }}>
              {c.icon && <Icon name={c.icon} />}
              {c.label}
              <span class="menu__check"><Icon name="check" /></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
