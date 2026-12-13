import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { filled } from "./filled.ts";

/** A step of the space scale, as the tokens name it. */
export type Space =
  | "0-5"
  | "1"
  | "1-5"
  | "2"
  | "2-5"
  | "3"
  | "4"
  | "5"
  | "6"
  | "8"
  | "10";

type Tag =
  | "div"
  | "section"
  | "article"
  | "header"
  | "footer"
  | "ul"
  | "ol"
  | "li"
  | "p"
  | "span"
  | "nav"
  | "dl"
  | "form";

interface Box {
  as?: Tag;
  gap?: Space;
  class?: string;
  id?: string;
  role?: string;
  title?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  style?: Record<string, string | number>;
  children?: ComponentChildren;
}

function el(
  as: Tag,
  cls: string,
  {
    id,
    role,
    title,
    style,
    children,
    ...aria
  }: Omit<Box, "as" | "gap" | "class">,
) {
  // One element type stands for all of them: they take the same attributes here.
  const As = as as "div";
  return (
    <As
      class={cls}
      id={id}
      role={role as "group"}
      title={title}
      style={style}
      aria-label={aria["aria-label"]}
      aria-labelledby={aria["aria-labelledby"]}
    >
      {children}
    </As>
  );
}

/** Things one under another, a step of the space scale apart. */
export function Stack({
  as = "div",
  gap,
  align,
  class: c,
  ...rest
}: Box & { align?: "start" | "end" | "center" }) {
  return el(
    as,
    cx("stack", gap && `gap-${gap}`, align && `stack--${align}`, c),
    rest,
  );
}

/**
 * Things side by side, a step apart, aligned by their baselines unless told
 * otherwise: text and the marks beside it line up as type does.
 */
export function Cluster({
  as,
  gap,
  rowGap,
  align,
  justify,
  wrap,
  inline,
  class: c,
  ...rest
}: Box & {
  rowGap?: "0" | "1" | "2";
  align?: "center" | "start" | "end";
  justify?: "between" | "end";
  wrap?: boolean;
  inline?: boolean;
}) {
  // Inline, it is a span, so it can sit in a line of text (a paragraph can't hold a div).
  return el(
    as ?? (inline === true ? "span" : "div"),
    cx(
      "cluster",
      inline === true && "cluster--inline",
      gap && `gap-${gap}`,
      rowGap && `row-gap-${rowGap}`,
      align && `cluster--${align}`,
      justify === "between" && "cluster--between",
      justify === "end" && "cluster--justify-end",
      wrap === true && "cluster--wrap",
      c,
    ),
    rest,
  );
}

/** A view's content column, under its view bar: `wide` for views of many columns. */
export function Page({
  wide,
  children,
}: {
  wide?: boolean;
  children: ComponentChildren;
}) {
  return (
    <div class={wide === true ? "page page--wide" : "page"}>{children}</div>
  );
}

/**
 * A section's head: its name, a line on what it shows, and its controls at
 * the end, over the strong hairline its rows continue from.
 */
export function SectionHead({
  id,
  title,
  aside,
  end,
}: {
  id?: string;
  title: ComponentChildren;
  aside?: ComponentChildren;
  end?: ComponentChildren;
}) {
  return (
    <div class="section-head">
      <h2 id={id}>{title}</h2>
      {filled(aside) && <span class="section-head__aside">{aside}</span>}
      {filled(end) && <span class="section-head__end">{end}</span>}
    </div>
  );
}

/** A part of a page under its head, named by it for assistive technology. */
export function Section({
  id,
  title,
  aside,
  end,
  class: c,
  children,
}: {
  id: string;
  title: ComponentChildren;
  aside?: ComponentChildren;
  end?: ComponentChildren;
  class?: string;
  children?: ComponentChildren;
}) {
  return (
    <section class={c} aria-labelledby={id}>
      <SectionHead id={id} title={title} aside={aside} end={end} />
      {children}
    </section>
  );
}

/**
 * Two columns, one under the other when the page is too narrow for both.
 * even: equal. main: a main column and a narrower one. detail: a list and
 * what is chosen in it, side by side longest. nav: places and their body.
 */
export function Columns({
  split,
  class: c,
  ...rest
}: Omit<Box, "as" | "gap"> & { split: "even" | "main" | "detail" | "nav" }) {
  return el("div", cx("columns", `columns--${split}`, c), rest);
}

/** Content and its act at the end; on a phone the act goes under it. */
export function Split({
  end,
  children,
}: {
  end: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <div class="split">
      <div class="split__main">{children}</div>
      <div class="split__end">{end}</div>
    </div>
  );
}

/**
 * A form's acts, at its end, with what became of the last one (`status`) at
 * the start of the row.
 */
export function Actions({
  status,
  children,
}: {
  status?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <div class="actions">
      {filled(status) && <div class="actions__status">{status}</div>}
      {children}
    </div>
  );
}
