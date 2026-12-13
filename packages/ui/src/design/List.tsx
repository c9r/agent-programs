import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { hueStyle, type Hue } from "./hue.ts";
import { filled } from "./filled.ts";

export type Density =
  | "tight"
  | "dense"
  | "compact"
  | "normal"
  | "loose"
  | "roomy";

/**
 * Rows divided by hairlines. `density` is the room each row has: tight,
 * dense (a log), compact (rows of a few short lines), normal, loose (messages), roomy (parts read whole). `inset`
 * pads rows to a card's edge. `ordered` for a sequence, such as a history.
 * `found` is what a search looked for: the page marks it in place wherever it
 * occurs in the list, without rewriting the text.
 */
export function List({
  density = "normal",
  inset,
  ordered,
  found,
  label,
  class: c,
  children,
}: {
  density?: Density;
  inset?: boolean;
  ordered?: boolean;
  found?: string | undefined;
  label?: string;
  class?: string;
  children: ComponentChildren;
}) {
  const cls = cx(
    "list",
    density !== "normal" && `list--${density}`,
    inset === true && "list--inset",
    c,
  );
  return ordered === true ? (
    <ol class={cls} aria-label={label} role="list" data-q={found}>
      {children}
    </ol>
  ) : (
    <ul class={cls} aria-label={label} role="list" data-q={found}>
      {children}
    </ul>
  );
}

/**
 * A row. `owner` marks what passed between the owner and the program with a
 * clay rule at its edge; `arrives` lets a row new to a live list settle in;
 * `hue` sets its project's hue inside it.
 */
export function ListRow({
  owner,
  arrives,
  hue,
  id,
  class: c,
  children,
}: {
  owner?: boolean;
  arrives?: boolean;
  hue?: Hue;
  id?: string;
  class?: string;
  children: ComponentChildren;
}) {
  return (
    <li
      id={id}
      class={cx(
        "list__row",
        owner === true && "list__row--owner",
        arrives === true && "arrives",
        hue && "hued",
        c,
      )}
      style={hue ? hueStyle(hue) : undefined}
    >
      {children}
    </li>
  );
}

/** A day over the rows under it, as a head. */
export function ListDay({ children }: { children: ComponentChildren }) {
  return <li class="list__row list__day t-label">{children}</li>;
}

/** The last line of a list, for its one action (show all, show older). */
export function ListFoot({ children }: { children: ComponentChildren }) {
  return <div class="list__foot">{children}</div>;
}

/**
 * Something that happened at a time: the time in a column of its own, so a
 * log's times line up, and the head beside it; a body, if any, under the
 * head. A head that is a whole sentence (a decision) is set close.
 */
export function Entry({
  time,
  sentence,
  body,
  children,
}: {
  time: ComponentChildren;
  sentence?: boolean;
  body?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <div class={sentence === true ? "entry entry--sentence" : "entry"}>
      <div class="entry__head">
        <span class="t-meta">{time}</span>
        <div class="entry__text">{children}</div>
      </div>
      {filled(body) && <div class="entry__body">{body}</div>}
    </div>
  );
}

/**
 * The head of a part within a section: its name, and what it is (its source,
 * its time) at the end, or `below` it.
 */
export function PartHead({
  id,
  title,
  aside,
  below,
}: {
  id?: string;
  title: ComponentChildren;
  aside?: ComponentChildren;
  below?: boolean;
}) {
  return (
    <h3
      id={id}
      class={below === true ? "part-head part-head--below" : "part-head"}
    >
      <span>{title}</span>
      {filled(aside) && <span class="part-head__aside">{aside}</span>}
    </h3>
  );
}
