import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { filled } from "./filled.ts";

/**
 * The bar at the top of every view: what the view is, at the size of the
 * interface rather than a headline, a line of context beside it, and the
 * view's own controls at its end. It stays put over the scrolling content, on
 * the page's material. `width` matches the column the view's content sits in,
 * so the title starts where the content does. `fill` lets the controls take
 * the rest of the bar (a search and its filters).
 */
export function ViewBar({
  title,
  context,
  width = "page",
  fill,
  children,
}: {
  title: ComponentChildren;
  context?: ComponentChildren;
  width?: "page" | "wide" | "chat";
  fill?: boolean;
  children?: ComponentChildren;
}) {
  return (
    <header class="viewbar">
      <div class={`viewbar__inner viewbar__inner--${width}`}>
        <div class="viewbar__head">
          <h1 class="viewbar__title">{title}</h1>
          {filled(context) && <span class="viewbar__context">{context}</span>}
        </div>
        {filled(children) && (
          <div
            class={cx("viewbar__end", fill === true && "viewbar__end--fill")}
          >
            {children}
          </div>
        )}
      </div>
    </header>
  );
}
