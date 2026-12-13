import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";

export interface Segment<K extends string> {
  key: K;
  label: ComponentChildren;
  count?: number;
  disabled?: boolean;
}

/**
 * One choice among a few, made in place: a radio group the arrow keys move
 * through.
 */
export function Segmented<K extends string>({
  items,
  value,
  onChange,
  label,
  size = "md",
}: {
  items: Array<Segment<K>>;
  value: K;
  onChange: (key: K) => void;
  label: string;
  size?: "sm" | "md";
}) {
  const group = useRef<HTMLDivElement>(null);
  const enabled = items.filter((s) => s.disabled !== true);
  const move = (e: KeyboardEvent) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const i = enabled.findIndex((s) => s.key === value);
    onChange(enabled[(i + step + enabled.length) % enabled.length]!.key);
    requestAnimationFrame(() =>
      group.current
        ?.querySelector<HTMLElement>('[aria-checked="true"]')
        ?.focus(),
    );
  };
  return (
    <div
      class={size === "sm" ? "segmented segmented--sm" : "segmented"}
      role="radiogroup"
      aria-label={label}
      ref={group}
      onKeyDown={move}
    >
      {items.map((s) => (
        <button
          type="button"
          role="radio"
          class="segmented__item"
          aria-checked={s.key === value}
          disabled={s.disabled}
          tabIndex={s.key === value ? 0 : -1}
          onClick={() => onChange(s.key)}
        >
          {s.label}
          {s.count !== undefined && <span class="t-num">{s.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * The same control where each choice is an address (a range, a filter), so
 * choosing one loads the page for it: links, the current one marked.
 */
export function SegmentedLinks<K extends string>({
  items,
  value,
  href,
  label,
  size = "md",
}: {
  items: Array<Segment<K>>;
  value: K;
  href: (key: K) => string;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <nav
      class={size === "sm" ? "segmented segmented--sm" : "segmented"}
      aria-label={label}
    >
      {items.map((s) =>
        s.disabled === true ? (
          <span class="segmented__item" aria-disabled="true">
            {s.label}
            {s.count !== undefined && <span class="t-num">{s.count}</span>}
          </span>
        ) : (
          <a
            class="segmented__item"
            href={href(s.key)}
            aria-current={s.key === value ? "true" : undefined}
          >
            {s.label}
            {s.count !== undefined && <span class="t-num">{s.count}</span>}
          </a>
        ),
      )}
    </nav>
  );
}
