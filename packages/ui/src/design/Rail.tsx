import type { ComponentChildren } from "preact";
import { hueStyle, type Hue } from "./hue.ts";

/** A history as a line of nodes, newest first. */
export function Rail({
  label,
  children,
}: {
  label: string;
  children: ComponentChildren;
}) {
  return (
    <ol class="rail" role="list" aria-label={label}>
      {children}
    </ol>
  );
}

/**
 * One item on the rail: its node in `hue` (a ring where it is a `merge`),
 * set in the head's first line; what follows the head goes under it.
 */
export function RailItem({
  hue,
  merge,
  head,
  children,
}: {
  hue: Hue;
  merge?: boolean;
  head: ComponentChildren;
  children?: ComponentChildren;
}) {
  return (
    <li class="rail__item hued" style={hueStyle(hue)}>
      <span class="rail__line" aria-hidden="true" />
      <div class="rail__body">
        <p class="rail__head" data-merge={merge === true || undefined}>
          <span
            class="rail__node"
            aria-hidden="true"
            data-merge={merge === true || undefined}
          />
          {head}
        </p>
        {children}
      </div>
    </li>
  );
}
