import type { ComponentChildren } from 'preact';

export type BadgeTone = 'neutral' | 'outline' | 'accent' | 'success' | 'danger' | 'opus' | 'sonnet' | 'haiku' | 'fable';

/** A short label on a thing: its state, its model, a count. Never a control. */
export function Badge({ tone = 'neutral', count, title, children }: { tone?: BadgeTone; count?: boolean; title?: string; children: ComponentChildren }) {
  const cls = ['badge', tone !== 'neutral' && `badge--${tone}`, count && 'badge--count'].filter(Boolean).join(' ');
  return <span class={cls} title={title}>{children}</span>;
}
