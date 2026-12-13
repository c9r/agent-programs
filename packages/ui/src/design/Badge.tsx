import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";

export type BadgeTone = "neutral" | "accent" | "success" | "danger" | "model";

/**
 * A short label on a thing: its kind, its model, a count. Never a control.
 * accent: the owner's (a project proposed). model: a model's name, outlined.
 * `count` makes it a round count.
 */
export function Badge({
  tone = "neutral",
  count,
  title,
  children,
}: {
  tone?: BadgeTone;
  count?: boolean;
  title?: string | undefined;
  children: ComponentChildren;
}) {
  return (
    <span
      class={cx(
        "badge",
        tone !== "neutral" && `badge--${tone}`,
        count === true && "badge--count",
      )}
      title={title}
    >
      {children}
    </span>
  );
}
