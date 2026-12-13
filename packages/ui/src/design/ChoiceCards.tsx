import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import { Icon, type IconName } from "./Icon.tsx";

export interface ChoiceCard<K extends string> {
  key: K;
  label: string;
  icon?: IconName;
  preview: ComponentChildren;
}

/**
 * One choice among a few, each shown as what it gives: a radio group of cards
 * with a preview over each label. The arrow keys move the choice, as in any
 * radio group; the chosen card carries the strong outline.
 */
export function ChoiceCards<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: Array<ChoiceCard<K>>;
  value: K;
  onChange: (key: K) => void;
  label: string;
}) {
  const group = useRef<HTMLDivElement>(null);
  const move = (e: KeyboardEvent) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const i = items.findIndex((c) => c.key === value);
    onChange(items[(i + step + items.length) % items.length]!.key);
    requestAnimationFrame(() =>
      group.current
        ?.querySelector<HTMLElement>('[aria-checked="true"]')
        ?.focus(),
    );
  };
  return (
    <div
      class="choice-cards"
      role="radiogroup"
      aria-label={label}
      ref={group}
      onKeyDown={move}
    >
      {items.map((c) => (
        <button
          type="button"
          role="radio"
          class="choice-card"
          aria-checked={c.key === value}
          tabIndex={c.key === value ? 0 : -1}
          onClick={() => onChange(c.key)}
        >
          <span class="choice-card__frame" aria-hidden="true">
            {c.preview}
          </span>
          <span class="choice-card__label">
            {c.icon && <Icon name={c.icon} size="sm" />}
            {c.label}
          </span>
        </button>
      ))}
    </div>
  );
}
