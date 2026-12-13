import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";

export interface TabItem<K extends string> {
  key: K;
  label: ComponentChildren;
  count?: number;
}

/**
 * Views of one thing. As links (`href`) they are navigation and mark the
 * current one; as buttons they are a tablist that arrow keys move along.
 */
export function Tabs<K extends string>({
  items,
  current,
  label,
  href,
  onSelect,
  controls,
  bar,
}: {
  items: Array<TabItem<K>>;
  current: K;
  label: string;
  href?: (key: K) => string;
  onSelect?: (key: K) => void;
  controls?: string;
  /** Set in a view bar: the current tab's mark sits on the bar's lower edge. */
  bar?: boolean;
}) {
  const cls = bar === true ? "tabs tabs--bar" : "tabs";
  const list = useRef<HTMLDivElement>(null);
  if (href) {
    return (
      <nav class={cls} aria-label={label}>
        {items.map((t) => (
          <a
            class="tab"
            href={href(t.key)}
            aria-current={t.key === current ? "page" : undefined}
          >
            {t.label}
            {t.count !== undefined && <span class="t-num">{t.count}</span>}
          </a>
        ))}
      </nav>
    );
  }
  const move = (e: KeyboardEvent) => {
    const i = items.findIndex((t) => t.key === current);
    const next =
      e.key === "ArrowRight"
        ? i + 1
        : e.key === "ArrowLeft"
          ? i - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? items.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    const k = items[(next + items.length) % items.length]!.key;
    onSelect?.(k);
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>('[aria-selected="true"]')
        ?.focus(),
    );
  };
  return (
    <div
      class={cls}
      role="tablist"
      aria-label={label}
      ref={list}
      onKeyDown={move}
    >
      {items.map((t) => (
        <button
          type="button"
          role="tab"
          class="tab"
          aria-selected={t.key === current}
          aria-controls={controls}
          tabIndex={t.key === current ? 0 : -1}
          onClick={() => onSelect?.(t.key)}
        >
          {t.label}
          {t.count !== undefined && <span class="t-num">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
