import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { hueStyle, type Hue } from "./hue.ts";
import { Icon } from "./Icon.tsx";
import { nonEmpty } from "./filled.ts";

/**
 * A name: an agent's, a stream's, a repository's. Medium, never broken at
 * its hyphens, a link where `href` is given. `hue` names it in its project's
 * hue (ink, chroma 0, leaves it in the text color); `owner` in clay; `quiet`
 * for one no longer at work; `mono` for a name git gives; `truncate` cuts a
 * long one short with an ellipsis where it is a row's item.
 */
export function Name({
  href,
  hue,
  tone,
  mono,
  truncate,
  title,
  children,
}: {
  href?: string | undefined;
  hue?: Hue;
  tone?: "owner" | "quiet";
  mono?: boolean;
  truncate?: boolean;
  title?: string;
  children: ComponentChildren;
}) {
  const projected = hue && hue.chroma > 0;
  const cls = cx(
    "name",
    hue && "hued",
    projected === true && "name--hue",
    tone && `name--${tone}`,
    mono === true && "name--mono",
    truncate === true && "t-truncate",
  );
  const style = hue ? hueStyle(hue) : undefined;
  return nonEmpty(href) ? (
    <a class={cls} style={style} href={href} title={title}>
      {children}
    </a>
  ) : (
    <span class={cls} style={style} title={title}>
      {children}
    </span>
  );
}

/** A SHA as git shows it, seven characters, in its author's hue; the whole of it is the tooltip. */
export function Sha({ sha }: { sha: string }) {
  return (
    <code class="git-ref" title={sha}>
      {sha.slice(0, 7)}
    </code>
  );
}

/** A link, underlined. `external` opens it in a new tab and says so with an icon. */
export function Link({
  href,
  external,
  children,
}: {
  href: string;
  external?: boolean;
  children: ComponentChildren;
}) {
  return external === true ? (
    <a class="link link--icon" href={href} target="_blank" rel="noreferrer">
      {children}
      <Icon name="external" size="sm" />
    </a>
  ) : (
    <a class="link" href={href}>
      {children}
    </a>
  );
}
