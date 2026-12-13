import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { Icon } from "./Icon.tsx";

/**
 * Something the owner opens when they want it: a native details element, its
 * chevron turning as it opens. The summary is set as given; wrap it in
 * `t-truncate` where it should keep to one line.
 */
export function Disclosure({
  summary,
  open,
  class: c,
  bodyClass,
  children,
}: {
  summary: ComponentChildren;
  open?: boolean;
  class?: string;
  bodyClass?: string;
  children: ComponentChildren;
}) {
  return (
    <details class={cx("disclosure", c)} open={open}>
      <summary>
        <Icon name="chevronRight" size="sm" />
        {summary}
      </summary>
      <div class={cx("disclosure__body", bodyClass)}>{children}</div>
    </details>
  );
}

/** A block of what a tool was given or returned: a well, scrolled when long. */
export function CodeBlock({
  output,
  children,
}: {
  output?: boolean;
  children: ComponentChildren;
}) {
  return (
    <pre
      class={output === true ? "code-block code-block--output" : "code-block"}
    >
      {children}
    </pre>
  );
}
