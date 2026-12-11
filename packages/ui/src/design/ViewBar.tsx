import type { ComponentChildren } from 'preact';

/**
 * The bar at the top of every view: what the view is, at the size of the
 * interface rather than a headline, a line of context beside it, and the
 * view's own controls at its end. It stays put over the scrolling content, on
 * the sheet's material. `width` matches the column the view's content sits in,
 * so the title starts where the content does.
 */
export function ViewBar({ title, context, width = 'page', children }: {
  title: ComponentChildren;
  context?: ComponentChildren;
  width?: 'page' | 'wide' | 'chat';
  children?: ComponentChildren;
}) {
  return (
    <header class="viewbar">
      <div class={`viewbar__inner viewbar__inner--${width}`}>
        <div class="viewbar__head">
          <h1 class="viewbar__title">{title}</h1>
          {context && <span class="viewbar__context">{context}</span>}
        </div>
        {children && <div class="viewbar__end">{children}</div>}
      </div>
    </header>
  );
}
