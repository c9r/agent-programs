import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { hueStyle, type Hue } from "./hue.ts";
import { nonEmpty } from "./filled.ts";

/**
 * A contained thing, raised. accent: ringed in clay, the owner's to take up.
 * chrome: raised on the sidebar's layer. sm: a small card of a line or two.
 * panel: a column holding a head, a sticky bar and a scrolling body. With
 * `href` the whole card is a link. `hue` sets its project's hue inside it.
 */
export function Card({
  tone,
  size,
  panel,
  as: As = "div",
  href,
  label,
  hue,
  class: c,
  children,
}: {
  tone?: "accent" | "chrome";
  size?: "sm";
  panel?: boolean;
  as?: "div" | "section" | "article";
  href?: string;
  label?: string;
  hue?: Hue;
  class?: string;
  children: ComponentChildren;
}) {
  const cls = cx(
    "card",
    tone && `card--${tone}`,
    size && `card--${size}`,
    panel === true && "card--panel",
    hue && "hued",
    c,
  );
  const style = hue ? hueStyle(hue) : undefined;
  if (nonEmpty(href))
    return (
      <a class={cls} style={style} href={href} aria-label={label}>
        {children}
      </a>
    );
  return (
    <As class={cls} style={style} aria-label={label}>
      {children}
    </As>
  );
}

/** A card's padded body. Bodies one after another are divided by a hairline. */
export function CardBody({
  as: As = "div",
  children,
}: {
  as?: "div" | "header" | "section";
  children: ComponentChildren;
}) {
  return <As class="card__body">{children}</As>;
}

/** A panel card's bar that stays put over its scrolling body: its tabs. */
export function CardBar({ children }: { children: ComponentChildren }) {
  return <div class="card__bar">{children}</div>;
}

/** A panel card's scrolling body. `end` opens it scrolled to its end. */
export function CardScroll({
  end,
  children,
}: {
  end?: boolean;
  children: ComponentChildren;
}) {
  return (
    <div class="card__scroll" data-scroll-end={end === true ? "" : undefined}>
      {children}
    </div>
  );
}
