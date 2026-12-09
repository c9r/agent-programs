import type { ComponentChildren } from 'preact';

/** A raised surface. Bodies inside it are divided by hairlines. */
export function Card({ tone, as: As = 'div', label, children }: { tone?: 'accent'; as?: 'div' | 'section' | 'article'; label?: string; children: ComponentChildren }) {
  return <As class={tone ? `card card--${tone}` : 'card'} aria-label={label}>{children}</As>;
}

export function CardBody({ children }: { children: ComponentChildren }) {
  return <div class="card__body">{children}</div>;
}
