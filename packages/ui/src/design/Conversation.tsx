import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { CodeBlock, Disclosure } from "./Disclosure.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { filled } from "./filled.ts";

/**
 * Turns set as chat apps set them, oldest first. `page`: the owner's own
 * conversation, on the page, at chat size. `panel`: an agent's, in a card,
 * at the size of a list.
 */
export function Conversation({
  variant,
  label,
  class: c,
  children,
}: {
  variant: "page" | "panel";
  label: string;
  class?: string;
  children: ComponentChildren;
}) {
  return (
    <ol
      class={cx("conversation", `conversation--${variant}`, c)}
      role="list"
      aria-label={label}
    >
      {children}
    </ol>
  );
}

interface At {
  id?: string;
  title?: string;
}

/** A turn of the side whose conversation it is: text on the ground it sits on. */
export function TurnText({
  id,
  title,
  children,
}: At & { children: ComponentChildren }) {
  return (
    <li class="turn turn--text" id={id} title={title}>
      {children}
    </li>
  );
}

/**
 * A turn from the other side, in a bubble on the right: `from` over it (who
 * sent it), `note` under it (how it came).
 */
export function TurnBubble({
  id,
  title,
  from,
  note,
  children,
}: At & {
  from?: ComponentChildren;
  note?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <li class="turn turn--bubble" id={id} title={title}>
      {filled(from) && <p class="turn__from t-meta">{from}</p>}
      <div class="bubble">{children}</div>
      {filled(note) && <p class="turn__note t-meta">{note}</p>}
    </li>
  );
}

/** An event between turns, centered: its marker in clay, and what was set. */
export function TurnEvent({
  id,
  title,
  icon,
  marker,
  children,
}: At & {
  icon: IconName;
  marker: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <li class="turn turn--event" id={id} title={title}>
      <p class="turn__marker">
        <Icon name={icon} size="sm" />
        {marker}
      </p>
      <p class="turn__event-text t-chat">{children}</p>
    </li>
  );
}

/** Where the conversation resumed after a pause: its time, quiet and centered. */
export function TurnTime({ children }: { children: ComponentChildren }) {
  return (
    <li class="turn turn--time t-meta" aria-hidden="true">
      {children}
    </li>
  );
}

/** Work under way on the other side, as one line: its mark and what it is doing. */
export function TurnStatus({ children }: { children: ComponentChildren }) {
  return <li class="turn turn--status">{children}</li>;
}

/** The way to earlier turns, at the top. */
export function TurnMore({ children }: { children: ComponentChildren }) {
  return <li class="turn--more">{children}</li>;
}

/**
 * A tool call as one compact line, folded: the tool in the agent's hue and
 * what it did; opened, what it was given and what it returned. A call still
 * running shimmers; one that failed names its tool in red.
 */
export function TurnTool({
  id,
  title,
  tool,
  args,
  running,
  error,
  input,
  output,
}: At & {
  tool: string;
  args: string;
  running?: boolean;
  error?: boolean;
  input: string;
  output: string | null;
}) {
  return (
    <li
      class="turn--tool"
      data-error={error === true || undefined}
      id={id}
      title={title}
    >
      <Disclosure
        bodyClass="turn__io"
        summary={
          <>
            <code class="turn__tool">{tool}</code>
            <span
              class={cx("turn__args t-truncate", running === true && "shimmer")}
            >
              {args}
            </span>
            {running === true && <span class="u-sr-only">running</span>}
          </>
        }
      >
        <CodeBlock>{input}</CodeBlock>
        {output !== null && <CodeBlock output>{output}</CodeBlock>}
      </Disclosure>
    </li>
  );
}
