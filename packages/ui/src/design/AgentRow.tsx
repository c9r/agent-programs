import type { AgentState } from "@ap/shared";
import type { ComponentChildren } from "preact";
import { cx } from "./cx.ts";
import { hueStyle, type Hue } from "./hue.ts";
import { StatusDot } from "./Mark.tsx";
import { Name } from "./Name.tsx";
import { InlineText } from "./RichText.tsx";

/**
 * An agent as one line, the same wherever agents are listed: its state in
 * its project's hue, its name (`nameHref` links it), its `role` where the
 * role isn't obvious, a `badge` (its model, where it isn't the usual one),
 * its activity `lane` where the list shows time, and its `spend`. With
 * `href` the whole row is a link, `current` when chosen; `dim` fades an agent
 * no longer at work while others are.
 */
export function AgentRow({
  state,
  name,
  nameHref,
  hue,
  role,
  badge,
  lane,
  spend,
  href,
  current,
  dim,
  demo,
}: {
  state: AgentState;
  name: string;
  nameHref?: string;
  hue: Hue;
  role?: string;
  badge?: ComponentChildren;
  lane?: ComponentChildren;
  spend: string;
  href?: string;
  current?: boolean;
  dim?: boolean;
  /** For the library: show the row as hovered. */
  demo?: "hover";
}) {
  const body = (
    <>
      <StatusDot state={state} />
      <span class="agent-row__name">
        <Name href={href ? undefined : nameHref} hue={hue}>
          {name}
        </Name>
        {role && <span class="agent-row__role t-meta t-truncate">{role}</span>}
        {badge}
      </span>
      {lane}
      <span class="agent-row__spend">{spend}</span>
    </>
  );
  const cls = cx("agent-row hued", lane !== undefined && "agent-row--lane");
  const style = hueStyle(hue);
  return href ? (
    <a
      class={cls}
      style={style}
      href={href}
      aria-current={current ? "true" : undefined}
      data-dim={dim ? "" : undefined}
      data-demo={demo}
    >
      {body}
    </a>
  ) : (
    <div class={cls} style={style} data-dim={dim ? "" : undefined}>
      {body}
    </div>
  );
}

/**
 * What an agent is doing now, or last did, and when: under its row (`hang`
 * sets it past the row's mark) or `standalone` at the head of its panel. A
 * call still `running` names its verb in the hue and shimmers; `quiet` says
 * in clay that a working agent has gone quiet. `title` says where the line
 * came from.
 */
export function Doing({
  verb,
  tool,
  text,
  when,
  running,
  quiet,
  standalone,
  title,
}: {
  verb: string;
  tool?: string;
  text: string;
  when: ComponentChildren;
  running?: boolean;
  quiet?: boolean;
  standalone?: boolean;
  title?: string;
}) {
  return (
    <p
      class={cx("doing", standalone ? "doing--standalone" : "hang")}
      title={title}
      data-running={running ? "" : undefined}
    >
      <span class="doing__verb">{verb}</span>
      {tool && <code class="doing__tool">{tool}</code>}
      <span class={running ? "doing__text shimmer" : "doing__text"}>
        <InlineText text={text} />
      </span>
      <span class="doing__when" data-quiet={quiet ? "" : undefined}>
        {when}
      </span>
    </p>
  );
}

/**
 * An agent's activity as a strip: its working spans (from and to, as shares
 * of the window, 0 to 100) in its project's hue on a faint track. `label`
 * says how busy it was.
 */
export function Lane({
  spans,
  label,
  title,
}: {
  spans: Array<{ from: number; to: number }>;
  label: string;
  title?: string;
}) {
  return (
    <span class="lane" role="img" aria-label={label} title={title ?? label}>
      {spans.map((sp) => (
        <span class="lane__span" style={{ "--from": sp.from, "--to": sp.to }} />
      ))}
    </span>
  );
}
