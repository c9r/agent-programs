import type { ComponentChildren } from "preact";

/**
 * A long message cut to a few lines, ending on a whole line, with a toggle,
 * until the owner opens it. Rendered on the server; the page's script measures
 * whether the text runs past its lines and only then shows the toggle, so
 * short ones render whole with no toggle at all.
 */
export function Expandable({
  lines = 10,
  children,
}: {
  lines?: number;
  children: ComponentChildren;
}) {
  return (
    <div class="expandable">
      <div class="expandable__clip" style={{ "--lines": lines }}>
        {children}
      </div>
      <button
        type="button"
        class="btn btn--text expandable__toggle"
        aria-expanded="false"
      >
        <span class="expandable__more">Show all</span>
        <span class="expandable__less">Show less</span>
      </button>
    </div>
  );
}
