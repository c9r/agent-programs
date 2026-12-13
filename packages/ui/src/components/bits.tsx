import { createContext, type ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import {
  LIVE,
  agentByName,
  emptyState,
  type Agent,
  type ProgramState,
} from "@ap/shared";
import {
  AgentRow as Row,
  Badge,
  ClockContext,
  Doing,
  Name,
  Time,
} from "../design/index.ts";
import { family, money, type View } from "../lib/program.ts";
import { hueOf } from "../lib/hue.ts";
import { QUIET_MS, doingOf, type TranscriptState } from "../lib/doing.ts";

/**
 * The program as the views share it: its state, for the compositions here
 * that color a name by its project, and the model family most of its agents
 * run on, which goes without saying.
 */
export const ProgramContext = createContext<{ s: ProgramState; usual: string }>(
  { s: emptyState(), usual: "" },
);

/**
 * What every server-rendered part of a page reads from: the program, and the
 * moment the page was rendered. Each part an Astro page places gets its own,
 * since a context doesn't cross from one part to the next.
 */
export function Provide({
  v,
  children,
}: {
  v: View;
  children: ComponentChildren;
}) {
  return (
    <ClockContext.Provider value={{ now: v.now }}>
      <ProgramContext.Provider
        value={{ s: v.state, usual: usualFamily(v.state) }}
      >
        {children}
      </ProgramContext.Provider>
    </ClockContext.Provider>
  );
}

/** The model family most agents run on. */
export function usualFamily(s: ProgramState): string {
  const n = new Map<string, number>();
  for (const a of Object.values(s.agents))
    n.set(family(a.model), (n.get(family(a.model)) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/**
 * An agent's model as a badge. Where most agents run on one family, only the
 * exceptions are marked, unless `always` (an agent's own panel).
 */
export function ModelBadge({
  model,
  always,
}: {
  model: string;
  always?: boolean;
}) {
  const { usual } = useContext(ProgramContext);
  const f = family(model);
  if (always !== true && f === usual) return null;
  const label = f === "other" ? model : f[0]!.toUpperCase() + f.slice(1);
  return (
    <Badge tone={f === "other" ? "neutral" : "model"} title={model}>
      {label}
    </Badge>
  );
}

/** The address of an agent's place in the org chart. */
export const orgHref = (name: string) => `/org/${encodeURIComponent(name)}`;

/**
 * An agent's name, linking to its place in the org chart, in its project's
 * hue. The owner and the platform aren't agents, so they don't link.
 */
export function AgentLink({ name }: { name: string }) {
  const { s } = useContext(ProgramContext);
  if (name === "owner") return <Name tone="owner">owner</Name>;
  if (name === "platform" || name === "daemon") return <Name>platform</Name>;
  return (
    <Name href={orgHref(name)} hue={hueOf(s, agentByName(s, name)?.project)}>
      {name}
    </Name>
  );
}

/** A list of names: "a, b and c". */
export function Names({ names, quiet }: { names: string[]; quiet?: boolean }) {
  const { s } = useContext(ProgramContext);
  return (
    <>
      {names.map((n, i) => (
        <>
          {i === 0 ? "" : i === names.length - 1 ? " and " : ", "}
          {quiet === true ? (
            <Name
              href={orgHref(n)}
              tone="quiet"
              hue={hueOf(s, agentByName(s, n)?.project)}
            >
              {n}
            </Name>
          ) : (
            <AgentLink name={n} />
          )}
        </>
      ))}
    </>
  );
}

/** An agent as one line in a list: its state, name, role where asked, model where unusual, spend. */
export function AgentRow({
  agent,
  role,
}: {
  agent: Agent;
  role?: string | undefined;
}) {
  const { s } = useContext(ProgramContext);
  return (
    <Row
      state={agent.state}
      name={agent.name}
      nameHref={orgHref(agent.name)}
      hue={hueOf(s, agent.project)}
      role={role}
      badge={<ModelBadge model={agent.model} />}
      spend={money(agent.spent)}
    />
  );
}

/**
 * What an agent is doing now, or last did, and how long ago, under its row. A
 * tool call still running says "running"; a live agent whose newest activity is
 * old says it has been quiet. Where the line came from is its tooltip, and an
 * agent whose transcript should be here but isn't says so.
 */
export function DoingLine({
  v,
  agent,
  t,
  standalone,
}: {
  v: View;
  agent: Agent;
  t: TranscriptState | undefined;
  standalone?: boolean;
}) {
  const clock = useContext(ClockContext);
  const live = LIVE.has(agent.state);
  const d = doingOf(v, agent, t);
  const local = agent.backend !== "cloud" && agent.backend !== "scripted";
  if (!d)
    return (
      <p
        class={
          standalone === true
            ? "doing doing--standalone t-meta"
            : "doing hang t-meta"
        }
      >
        Nothing yet.
      </p>
    );
  const verb = d.running && !live ? "ran" : d.verb;
  const quiet =
    live &&
    agent.state === "working" &&
    clock.now - Date.parse(d.ts) > QUIET_MS;
  const source =
    d.source === "transcript"
      ? "From its transcript"
      : local && t?.status === "absent"
        ? "From the event log: its transcript isn’t on this machine"
        : "From the event log";
  return (
    <Doing
      verb={verb[0]!.toUpperCase() + verb.slice(1)}
      tool={d.tool}
      text={d.text}
      running={d.running && live}
      quiet={quiet}
      standalone={standalone}
      title={source}
      when={
        quiet ? (
          <>
            quiet since <Time ts={d.ts} />
          </>
        ) : (
          <Time ts={d.ts} />
        )
      }
    />
  );
}
