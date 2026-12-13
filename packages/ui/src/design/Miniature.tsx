/**
 * A miniature of this UI in one scheme: the sidebar with its current item, a
 * title, a card with lines of text, and the accent. It is drawn with the real
 * tokens under a fixed color-scheme, so it shows exactly what a color mode
 * gives. `system` is the light one with the dark one over it, cut on a
 * diagonal: the device decides.
 */
export function Miniature({ scheme }: { scheme: "light" | "dark" | "system" }) {
  if (scheme === "system")
    return (
      <span class="mini-split">
        <Miniature scheme="light" />
        <Miniature scheme="dark" />
      </span>
    );
  return (
    <span class={`mini mini--${scheme}`}>
      <span class="mini__side">
        <span class="mini__brand" />
        <span class="mini__nav mini__nav--on" />
        <span class="mini__nav" />
        <span class="mini__nav" />
      </span>
      <span class="mini__main">
        <span class="mini__title" />
        <span class="mini__card">
          <span class="mini__line" />
          <span class="mini__line mini__line--short" />
          <span class="mini__dot" />
        </span>
      </span>
    </span>
  );
}
