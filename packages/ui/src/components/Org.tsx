import type { ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import {
  LIVE,
  agentByName,
  programLead,
  reportsOf,
  type Agent,
  type ProgramState,
  type TranscriptEntry,
} from "@ap/shared";
import {
  AgentRow,
  Card,
  CardBar,
  CardBody,
  CardScroll,
  ClockContext,
  Cluster,
  Columns,
  Conversation,
  Empty,
  Expandable,
  InlineText,
  Link,
  LinkButton,
  List,
  ListRow,
  Meter,
  Name,
  Page,
  RichText,
  Stack,
  StatusDot,
  Swatch,
  Tabs,
  Time,
  TurnBubble,
  TurnMore,
  TurnText,
  TurnTime,
  TurnTool,
  ViewBar,
  formatTime,
  hueStyle,
} from "../design/index.ts";
import {
  STATE_WORD,
  given,
  money,
  nameOf,
  roleLabel,
  type View,
} from "../lib/program.ts";
import { toolCall, type TranscriptState } from "../lib/doing.ts";
import { hueOf } from "../lib/hue.ts";
import { activityOf, type Activity } from "../lib/pulse.ts";
import {
  AgentLink,
  DoingLine,
  ModelBadge,
  Names,
  Provide,
  orgHref,
} from "./bits.tsx";
import { AgentLane, laneWindow } from "./Pulse.tsx";
import { nonEmpty } from "../design/filled.ts";

const ENDED = new Set<Agent["state"]>(["stopped", "retired", "failed"]);

function roleWord(a: Agent): string | undefined {
  return a.role === "program-lead"
    ? "program lead"
    : a.role === "project-lead"
      ? `leads ${a.project}`
      : undefined;
}

interface TreeCtx {
  s: ProgramState;
  selected?: string | undefined;
  dim: boolean;
  act: Activity;
  from: number;
  to: number;
}

/** An agent's row in the tree, and the agents it started under it on a spine in its hue. */
function Node({ c, a }: { c: TreeCtx; a: Agent }) {
  const kids = reportsOf(c.s, a.id).sort((x, y) =>
    x.createdAt.localeCompare(y.createdAt),
  );
  const hue = hueOf(c.s, a.project);
  return (
    <li class="org-tree__item hued" style={hueStyle(hue)}>
      <AgentRow
        state={a.state}
        name={a.name}
        hue={hue}
        role={roleWord(a)}
        badge={<ModelBadge model={a.model} />}
        lane={<AgentLane a={c.act} id={a.id} from={c.from} to={c.to} />}
        spend={money(a.spent)}
        href={orgHref(a.name)}
        current={c.selected === a.name}
        dim={c.dim && ENDED.has(a.state)}
      />
      {kids.length > 0 && (
        <ul class="org-tree__group" role="list">
          {kids.map((k) => (
            <Node c={c} a={k} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** The newest entries a transcript shows; the rest are a link away. */
const SHOWN = 60;
/** A pause long enough that the conversation marks the time it resumed. */
const GAP_MS = 20 * 60_000;

/**
 * Who handed the agent a turn, as its transcript records it: the brief that
 * opened the session, a message the program delivered (from whom), a goal, or
 * the system.
 */
function incoming(
  e: Extract<TranscriptEntry, { kind: "user" }>,
  first: boolean,
  supervisor: string,
): { from: string | null; label: string; text: string } {
  let text = e.text
    .replace(/^The program-mod plugin sent a message:\s*/, "")
    .replace(/\n\nThis is how Claude Code surfaces[\s\S]*$/, "");
  if (first) return { from: supervisor, label: "Brief", text };
  const sent = text.match(/^Message from ([^\s:]+):\s*/);
  if (sent) {
    text = text.slice(sent[0].length);
    return { from: sent[1]!, label: "", text };
  }
  if (e.from === "goal") return { from: null, label: "Goal", text };
  if (e.from === "plugin")
    return { from: null, label: "From the program", text };
  if (e.from === "system") return { from: null, label: "System", text };
  // Only a person types into a session: the owner, here or over Remote Control.
  return { from: "owner", label: "", text };
}

/**
 * Claude Code's own record of the session, read as a conversation, as chat
 * apps set one: oldest at the top, the newest at the bottom, where the panel
 * opens. The agent's own turns are plain text, unnamed, since they are all its
 * own; what came in (its brief, messages, goals) is the other side, in
 * bubbles, marked by who sent it. Tool calls are one compact line each,
 * folded, a call still running shimmering. Times stay quiet: one where the
 * conversation resumed after a pause, and every turn's own on hover.
 */
function Transcript({
  a,
  t,
  all,
  allHref,
  supervisor,
}: {
  a: Agent;
  t: TranscriptState | undefined;
  all: boolean;
  allHref: string;
  supervisor: string;
}) {
  const clock = useContext(ClockContext);
  if (a.backend === "cloud") {
    return (
      <Empty>
        A cloud agent's transcript lives in its session at claude.ai, not on
        this machine.
        {nonEmpty(a.url) && (
          <>
            {" "}
            <a class="link" href={a.url} target="_blank" rel="noreferrer">
              Open it
            </a>
            .
          </>
        )}
      </Empty>
    );
  }
  if (!t || t.status === "absent")
    return <Empty>No transcript for {a.name} on this machine.</Empty>;
  const entries = t.entries;
  const firstUser = entries.findIndex((x) => x.kind === "user");
  const start = all ? 0 : Math.max(0, entries.length - SHOWN);
  const shown = entries.slice(start);
  const live = LIVE.has(a.state);
  const full = (ts: string) =>
    new Date(ts).toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "medium",
    });
  return (
    <Conversation variant="panel" label="Transcript, oldest first">
      {start > 0 && (
        <TurnMore>
          <LinkButton variant="text" href={allHref}>
            Show {start} earlier
          </LinkButton>
        </TurnMore>
      )}
      {shown.map((e, i) => {
        const prev =
          i > 0 ? shown[i - 1] : start > 0 ? entries[start - 1] : undefined;
        const gap =
          Boolean(e.ts) &&
          (!prev ||
            !prev.ts ||
            Date.parse(e.ts) - Date.parse(prev.ts) > GAP_MS ||
            new Date(prev.ts).toDateString() !== new Date(e.ts).toDateString());
        const mark = gap ? (
          <TurnTime>{formatTime(e.ts, clock, "clock")}</TurnTime>
        ) : null;
        const at = { id: `t-${start + i}`, title: full(e.ts) };
        if (e.kind === "tool") {
          const call = toolCall(e.name, e.input);
          const running =
            live && start + i === entries.length - 1 && e.result === null;
          return (
            <>
              {mark}
              <TurnTool
                {...at}
                tool={call.tool}
                args={call.what || e.input.slice(0, 200)}
                running={running}
                error={e.isError}
                input={e.input}
                output={e.result}
              />
            </>
          );
        }
        if (e.kind === "user") {
          const got = incoming(e, start + i === firstUser, supervisor);
          return (
            <>
              {mark}
              <TurnBubble
                {...at}
                from={
                  nonEmpty(got.from) ? (
                    <>
                      {got.label ? `${got.label} from ` : ""}
                      <AgentLink name={got.from} />
                    </>
                  ) : (
                    got.label
                  )
                }
              >
                <Expandable lines={6}>
                  <RichText class="t-small t-secondary" text={got.text} />
                </Expandable>
              </TurnBubble>
            </>
          );
        }
        return (
          <>
            {mark}
            <TurnText {...at}>
              <Expandable lines={12}>
                <RichText class="t-talk" text={e.text} />
              </Expandable>
            </TurnText>
          </>
        );
      })}
    </Conversation>
  );
}

type Tab = "transcript" | "messages" | "goal";

/** A part of the agent's goal and brief, under its small-capitals head. */
function PanelPart({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ComponentChildren;
}) {
  return (
    <Stack as="section" gap="2" aria-labelledby={id}>
      <h3 class="t-label" id={id}>
        {title}
      </h3>
      {children}
    </Stack>
  );
}

function Panel({
  v,
  a,
  tab: asked,
  t,
  all,
}: {
  v: View;
  a: Agent;
  tab?: string | undefined;
  t: TranscriptState | undefined;
  all: boolean;
}) {
  const s = v.state;
  const goals = v.events.filter(
    (e): e is Extract<(typeof v.events)[number], { type: "goal.set" }> =>
      e.type === "goal.set" && e.data.id === a.id,
  );
  const current = goals[goals.length - 1];
  const earlier = goals.slice(0, -1).reverse();
  const msgs = s.messages.filter(
    (m) => m.from === a.name || m.to.includes(a.name),
  );
  const sup = a.supervisor === "owner" ? "owner" : nameOf(s, a.supervisor);
  const reports = reportsOf(s, a.id);
  const hue = hueOf(s, a.project);
  // The tab is part of the address, so any tab can be linked to. With none
  // asked for, a local agent opens on its transcript and a cloud agent, whose
  // transcript isn't here, on its messages.
  const tab: Tab =
    asked === "transcript" || asked === "messages" || asked === "goal"
      ? asked
      : a.backend === "cloud"
        ? "messages"
        : "transcript";
  const href = (k: Tab) => `/org/${encodeURIComponent(a.name)}/${k}`;
  return (
    <Card as="section" panel hue={hue} label={a.name}>
      <CardBody as="header">
        <Stack gap="2">
          <Stack gap="3">
            <Stack gap="2">
              <Cluster as="p" gap="1-5" class="t-meta">
                <Swatch />
                <span>
                  {roleLabel(a)}
                  {nonEmpty(a.project) ? (
                    <>
                      {" "}
                      of <Name hue={hue}>{a.project}</Name>
                    </>
                  ) : (
                    ""
                  )}
                </span>
              </Cluster>
              <Cluster gap="3" wrap>
                <h2 class="t-title agent-panel__name">{a.name}</h2>
                <Cluster inline gap="1-5" class="t-small t-secondary">
                  <StatusDot state={a.state} />
                  {STATE_WORD[a.state]}
                </Cluster>
                <ModelBadge model={a.model} always />
              </Cluster>
              <p class="t-small t-secondary">
                Reports to <AgentLink name={sup} />
                {reports.length > 0 && (
                  <>
                    {" "}
                    · leads <Names names={reports.map((r) => r.name)} />
                  </>
                )}
              </p>
            </Stack>
            <Stack gap="1">
              <h3 class="t-label">{LIVE.has(a.state) ? "Now" : "Last"}</h3>
              <DoingLine v={v} agent={a} t={t} standalone />
            </Stack>
            <Meter
              label="Spend"
              value={
                <>
                  {money(a.spent)}{" "}
                  <span class="t-meta">of {money(given(v, a.id))}</span>
                </>
              }
              spent={a.spent}
              given={given(v, a.id)}
              reserve={ENDED.has(a.state) ? 0 : a.delegated}
              legend={{
                spent: `Spent ${money(a.spent)}`,
                reserve: `With its reports ${money(a.delegated)}`,
              }}
            />
          </Stack>
          <Cluster
            as="p"
            gap="4"
            rowGap="1"
            justify="between"
            wrap
            class="t-meta"
          >
            <span>
              Started <Time ts={a.createdAt} /> by{" "}
              {a.supervisor === "owner" ? (
                "the owner"
              ) : (
                <AgentLink name={sup} />
              )}
              {a.backend === "cloud" ? ", in a cloud session" : ""}
              {" · "}
              {nonEmpty(a.lastActed) ? (
                <>
                  last acted <Time ts={a.lastActed} />
                </>
              ) : (
                "has not acted yet"
              )}
            </span>
            {nonEmpty(a.url) && (
              <Link external href={a.url}>
                {a.role === "program-lead"
                  ? "Open in Remote Control"
                  : "Open its session"}
              </Link>
            )}
          </Cluster>
        </Stack>
      </CardBody>

      <CardScroll end={tab === "transcript"}>
        <CardBar>
          <Tabs
            label="Record"
            current={tab}
            href={href}
            items={[
              { key: "transcript", label: "Transcript" },
              { key: "messages", label: "Messages", count: msgs.length },
              { key: "goal", label: "Goal and brief" },
            ]}
          />
        </CardBar>
        {tab === "transcript" && (
          <Transcript
            a={a}
            t={t}
            all={all}
            allHref={`${href("transcript")}?all`}
            supervisor={sup}
          />
        )}
        {tab === "messages" &&
          (msgs.length ? (
            <List inset ordered label="Messages, newest first">
              {[...msgs]
                .reverse()
                .slice(0, 200)
                .map((m) => (
                  <ListRow>
                    <Stack gap="2">
                      <Cluster as="p" gap="3" justify="between" class="t-meta">
                        <span>
                          {m.from === a.name ? (
                            <>
                              To <Names names={m.to} />
                            </>
                          ) : (
                            <>
                              From <AgentLink name={m.from} />
                            </>
                          )}
                        </span>
                        <Time ts={m.ts} format="clock-seconds" />
                      </Cluster>
                      <Expandable lines={8}>
                        <RichText class="t-talk" text={m.text} />
                      </Expandable>
                    </Stack>
                  </ListRow>
                ))}
            </List>
          ) : (
            <Empty>No messages.</Empty>
          ))}
        {tab === "goal" && (
          <CardBody>
            <Stack gap="4">
              <PanelPart id="panel-goal" title="Goal">
                {current ? (
                  <>
                    <p class="t-prose">
                      <InlineText text={current.data.condition} />
                    </p>
                    <p class="t-meta">
                      Set by <AgentLink name={nameOf(s, current.actor)} /> ·{" "}
                      <Time ts={current.ts} format="clock" />
                    </p>
                  </>
                ) : (
                  <p class="t-meta">None.</p>
                )}
              </PanelPart>
              {earlier.length > 0 && (
                <PanelPart
                  id="panel-earlier"
                  title={
                    earlier.length === 1
                      ? "The goal it replaced"
                      : "Goals it replaced"
                  }
                >
                  <Stack as="ol" gap="3" role="list">
                    {earlier.map((g) => (
                      <li>
                        <p class="t-talk t-secondary">
                          <InlineText text={g.data.condition} />
                        </p>
                        <p class="t-meta">
                          Set by <AgentLink name={nameOf(s, g.actor)} /> ·{" "}
                          <Time ts={g.ts} format="clock" />
                        </p>
                      </li>
                    ))}
                  </Stack>
                </PanelPart>
              )}
              <PanelPart id="panel-brief" title="Brief">
                <RichText class="t-prose" text={a.brief} />
              </PanelPart>
            </Stack>
          </CardBody>
        )}
      </CardScroll>
    </Card>
  );
}

/** The agent the org chart shows: the one asked for, or the program lead. */
export function chosenAgent(
  s: ProgramState,
  selected?: string,
): Agent | undefined {
  return (
    (nonEmpty(selected) ? agentByName(s, selected) : undefined) ??
    programLead(s)
  );
}

export function Org({
  v,
  selected,
  tab,
  t,
  all,
}: {
  v: View;
  selected?: string | undefined;
  tab?: string | undefined;
  t: TranscriptState | undefined;
  all: boolean;
}) {
  return (
    <Provide v={v}>
      <OrgBody v={v} selected={selected} tab={tab} t={t} all={all} />
    </Provide>
  );
}

function OrgBody({
  v,
  selected,
  tab,
  t,
  all,
}: {
  v: View;
  selected?: string | undefined;
  tab?: string | undefined;
  t: TranscriptState | undefined;
  all: boolean;
}) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const roots = Object.values(s.agents).filter((a) => a.supervisor === "owner");
  // Dim ended agents only while others run; a finished program reads whole.
  const dim = Object.values(s.agents).some((a) => !ENDED.has(a.state));
  // With nothing chosen, the program lead is: the panel is never empty.
  const chosen = chosenAgent(s, selected);
  const act = activityOf(s, v.events);
  const { from, to } = laneWindow(act, clock.now);
  const c: TreeCtx = { s, selected: chosen?.name, dim, act, from, to };
  const live = Object.values(s.agents).filter((a) => LIVE.has(a.state)).length;
  const total = Object.keys(s.agents).length;
  return (
    <>
      <ViewBar
        title="Org chart"
        width="wide"
        context={
          total > 0 && (
            <span class="t-num">
              {live > 0
                ? `${live} live of ${total}`
                : `${total} ${total === 1 ? "agent" : "agents"}`}
            </span>
          )
        }
      />
      <Page wide>
        {roots.length ? (
          <Columns
            split="detail"
            class={nonEmpty(selected) ? "org org--chosen" : "org"}
          >
            <section class="org-tree" aria-label="Org chart">
              <div class="org-tree__head t-meta">
                <Cluster inline gap="2-5">
                  <StatusDot state="owner" />
                  <Name tone="owner">owner</Name>
                </Cluster>
                <span class="org-tree__axis">
                  <span>{to - from >= 86_400_000 ? "−24h" : "start"}</span>
                  <span>now</span>
                </span>
                <span class="org-tree__spend">spent</span>
              </div>
              <ul class="org-tree__group org-tree__group--root" role="list">
                {roots.map((r) => (
                  <Node c={c} a={r} />
                ))}
              </ul>
            </section>
            {chosen && (
              <div class="org__panel" id="agent">
                <Panel v={v} a={chosen} tab={tab} t={t} all={all} />
              </div>
            )}
          </Columns>
        ) : (
          <Empty>
            No agents yet. The program lead appears here once the owner starts
            it.
          </Empty>
        )}
      </Page>
    </>
  );
}
