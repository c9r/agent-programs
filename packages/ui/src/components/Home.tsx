import type { ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import { LIVE, type Agent, type Project, type RepoView } from "@ap/shared";
import {
  Badge,
  Card,
  CardBody,
  ClockContext,
  Cluster,
  Columns,
  Empty,
  Expandable,
  Figure,
  Figures,
  InlineText,
  List,
  ListRow,
  Name,
  PartHead,
  RichText,
  Section,
  Sha,
  Split,
  Stack,
  StatusDot,
  Swatch,
  Time,
  hueStyle,
} from "../design/index.ts";
import { STATE_WORD, money, nameOf, type View } from "../lib/program.ts";
import type { TranscriptState } from "../lib/doing.ts";
import { hueOf } from "../lib/hue.ts";
import { activityOf, streamsOf } from "../lib/pulse.ts";
import { AgentLink, AgentRow, DoingLine, Names, Provide } from "./bits.tsx";
import { Activity } from "./activity.tsx";
import { Pulse, type Range } from "./Pulse.tsx";
import { nonEmpty } from "../design/filled.ts";

const spentBy = (agents: Agent[]) => agents.reduce((t, a) => t + a.spent, 0);
const liveFirst = (a: Agent, b: Agent) =>
  Number(LIVE.has(b.state)) - Number(LIVE.has(a.state)) ||
  a.createdAt.localeCompare(b.createdAt);

/** A count as people read it at a glance: 2.8M, 605M, 8.1K. */
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const count = (n: number) => compact.format(n);

/** A model as people say it: "Opus 4.5" for claude-opus-4-5. */
export const modelName = (m: string) =>
  m
    .replace(/^claude-/, "")
    .replace(/-(\d+)-(\d+)$/, " $1.$2")
    .replace(/^\w/, (c) => c.toUpperCase());

/**
 * The program at a glance, as figures: the lead's state, who is live, the
 * spend against the budget, what landed in the last day, and the scale of the
 * work.
 */
export function Facts({ v, lead }: { v: View; lead: Agent | undefined }) {
  return (
    <Provide v={v}>
      <FactsBody v={v} lead={lead} />
    </Provide>
  );
}

function FactsBody({ v, lead }: { v: View; lead: Agent | undefined }) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const agents = Object.values(s.agents);
  const live = agents.filter((a) => LIVE.has(a.state));
  const by = (st: Agent["state"]) => live.filter((a) => a.state === st).length;
  const spent = spentBy(agents);
  const budget = s.settings?.budget ?? 0;
  const { totals } = s;
  const started =
    totals.started["program-lead"] +
    totals.started["project-lead"] +
    totals.started.worker;
  const models = Object.values(totals.models);
  const requests = models.reduce((t, m) => t + m.requests, 0);
  const output = models.reduce((t, m) => t + m.outputTokens, 0);
  const landings = activityOf(s, v.events).landings.filter(
    (l) => l.deliverable,
  );
  const today = landings.filter((l) => l.ts > clock.now - 86_400_000).length;
  const lastEnd = [...v.events]
    .reverse()
    .find((e) => e.type === "agent.stopped" || e.type === "agent.retired");
  const states = (["working", "idle", "starting"] as const)
    .map((st) => [st, by(st)] as const)
    .filter(([, n]) => n > 0);
  return (
    <Figures>
      {lead && (
        <Figure
          label="Program lead"
          value={
            <>
              <StatusDot state={lead.state} />
              {STATE_WORD[lead.state]}
            </>
          }
          sub={
            <>
              <AgentLink name={lead.name} /> on {modelName(lead.model)}
            </>
          }
        />
      )}
      <Figure
        label="Live agents"
        value={live.length}
        sub={
          live.length ? (
            states.map(([w, n]) => `${n} ${w}`).join(" · ")
          ) : lastEnd ? (
            <>
              every session ended <Time ts={lastEnd.ts} />
            </>
          ) : (
            "none yet"
          )
        }
      />
      <Figure
        wide
        label="Spent"
        value={money(spent)}
        of={` of ${money(budget)}`}
        meter={{ spent, given: budget, label: "Spent of the budget" }}
      />
      <Figure
        label="Landed in 24 hours"
        value={today}
        sub={
          landings.length
            ? `${landings.length} on deliverables in all`
            : "nothing on a deliverable yet"
        }
      />
      {started > 0 && (
        <Figure
          label="Work"
          value={count(requests)}
          of=" requests"
          sub={`${started} ${started === 1 ? "agent" : "agents"} started · ${count(output)} tokens written`}
        />
      )}
    </Figures>
  );
}

/**
 * A project the program lead proposed, ready for the owner to approve whenever
 * they choose: a card ringed in clay. The approval itself is an island, set
 * where `children` goes.
 */
export function ApprovalCard({
  v,
  p,
  children,
}: {
  v: View;
  p: Project;
  children?: ComponentChildren;
}) {
  const s = v.state;
  return (
    <Provide v={v}>
      <Card
        as="article"
        tone="accent"
        hue={hueOf(s, p.name)}
        label={`Approve ${p.name}`}
      >
        <CardBody>
          <Split end={children}>
            <Stack gap="1-5">
              <Stack gap="1">
                <Cluster gap="2" align="center" wrap>
                  <Badge tone="accent">Project proposed</Badge>
                  <span class="t-meta">
                    by <AgentLink name={nameOf(s, p.createdBy)} /> ·{" "}
                    <Time ts={p.createdAt} /> · {money(p.budget)}
                  </span>
                </Cluster>
                <h3 class="t-title">{p.name}</h3>
              </Stack>
              <RichText class="t-prose" text={p.purpose} />
            </Stack>
          </Split>
        </CardBody>
      </Card>
    </Provide>
  );
}

/**
 * The lead's STATUS.md, split into the part it keeps on top (the state, before
 * the first section) and its newest section. A file without sections reads
 * whole, after its title.
 */
function statusParts(file: string | null): {
  lede: string | null;
  section: string | null;
} {
  if (!nonEmpty(file)) return { lede: null, section: null };
  const body = file.replace(/^# .*\n/, "").trim();
  const [head = "", ...sections] = body.split(/^## /m);
  const lede = head.trim() || null;
  const section = sections.length
    ? `## ${sections[0]!.trim()}`.replace(/^## (.*)\n/, "**$1**\n")
    : null;
  return { lede, section };
}

const LANDED_SHOWN = 4;

/** One repository's main: its newest commits, each with who landed it. */
function LandedRepo({
  v,
  name,
  view,
}: {
  v: View;
  name: string;
  view: RepoView | null;
}) {
  const s = v.state;
  const commits = (view?.main ?? []).slice(0, LANDED_SHOWN);
  return (
    <ListRow>
      <Stack gap="2">
        <Cluster gap="2-5">
          <Name mono href={`/repo/${encodeURIComponent(name)}`}>
            {name}
          </Name>
          <span class="t-meta">
            {name === "program" ? "the program repository" : "a deliverable"}
          </span>
        </Cluster>
        {!view ? (
          <p class="t-meta">No history to read.</p>
        ) : (
          <Stack as="ol" gap="1-5" role="list">
            {commits.map((c) => {
              const by =
                s.agents[
                  Object.keys(s.agents).find(
                    (id) => s.agents[id]!.name === c.author,
                  ) ?? ""
                ];
              return (
                <Cluster
                  as="li"
                  gap="3"
                  class="hued"
                  style={hueStyle(hueOf(s, by?.project))}
                >
                  <Sha sha={c.sha} />
                  <span class="u-grow t-truncate" title={c.subject}>
                    <InlineText text={c.subject} />
                  </span>
                  <span class="u-none t-meta">
                    <span class="t-hue">{c.author}</span> · <Time ts={c.date} />
                  </span>
                </Cluster>
              );
            })}
          </Stack>
        )}
      </Stack>
    </ListRow>
  );
}

/** A part of Standing: its head, with where it came from, over what it says. */
function StandingPart({
  title,
  source,
  children,
}: {
  title: string;
  source: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <ListRow>
      <Stack as="article" gap="2">
        <PartHead title={title} aside={source} />
        {children}
      </Stack>
    </ListRow>
  );
}

/**
 * Where the program stands, from the people who know: the lead's own status,
 * its last report to the owner, and the owner's last message to it, which in a
 * program like the capstone carries the owner's verification.
 */
function Standing({
  v,
  lead,
  statusFile,
}: {
  v: View;
  lead: Agent;
  statusFile: string | null;
}) {
  const s = v.state;
  const status = statusParts(statusFile);
  const report = [...s.messages]
    .reverse()
    .find((m) => m.from === lead.name && m.to.includes("owner"));
  // What the owner wrote, not what a tool sent for them.
  const told = [...s.messages]
    .reverse()
    .find(
      (m) => m.from === "owner" && !nonEmpty(m.via) && m.to.includes(lead.name),
    );
  const goalSet = [...v.events]
    .reverse()
    .find((e) => e.type === "goal.set" && e.data.id === lead.id);
  const goalBy = goalSet ? nameOf(s, goalSet.actor) : null;
  const nothing =
    !nonEmpty(lead.goal) &&
    !nonEmpty(status.lede) &&
    !nonEmpty(status.section) &&
    !report &&
    !told;
  return (
    <Section
      id="standing"
      title="Standing"
      aside="its goal, the lead's status, and its messages with you"
    >
      {nothing ? (
        <Empty>The program lead hasn't reported anything yet.</Empty>
      ) : (
        <List density="roomy">
          {nonEmpty(lead.goal) && (
            <StandingPart
              title="Goal"
              source={
                nonEmpty(goalBy) ? (
                  <>
                    set by <AgentLink name={goalBy} /> ·{" "}
                    <Time ts={goalSet!.ts} />
                  </>
                ) : (
                  "from its brief"
                )
              }
            >
              <Expandable lines={4}>
                <RichText class="t-prose" text={lead.goal} />
              </Expandable>
            </StandingPart>
          )}
          {(nonEmpty(status.lede) || nonEmpty(status.section)) && (
            <StandingPart
              title="Status"
              source={
                <>
                  kept by <AgentLink name={lead.name} /> in{" "}
                  <a class="link" href="/repo/program">
                    <code>STATUS.md</code>
                  </a>
                </>
              }
            >
              <Expandable lines={9}>
                {nonEmpty(status.lede) && (
                  <RichText class="t-prose" text={status.lede} />
                )}
                {nonEmpty(status.section) && (
                  <RichText class="t-prose t-secondary" text={status.section} />
                )}
              </Expandable>
            </StandingPart>
          )}
          {report && (
            <StandingPart
              title="Its last report to you"
              source={
                <>
                  <Time ts={report.ts} /> ·{" "}
                  <a class="link" href="/lead">
                    reply
                  </a>
                </>
              }
            >
              <Expandable lines={6}>
                <RichText class="t-prose" text={report.text} />
              </Expandable>
            </StandingPart>
          )}
          {told && (
            <StandingPart
              title="Your last message"
              source={<Time ts={told.ts} />}
            >
              <Expandable lines={4}>
                <RichText class="t-talk t-secondary" text={told.text} />
              </Expandable>
            </StandingPart>
          )}
        </List>
      )}
    </Section>
  );
}

/**
 * The agents, by stream as the program is organized: the lead and the workers
 * it runs itself, then each project in its hue. Live agents each get a line on
 * what they are doing; those that finished are named on one line, so a long
 * run reads as who is at work rather than everyone who ever was.
 */
function Now({ v, t }: { v: View; t: Map<string, TranscriptState> }) {
  const s = v.state;
  const agents = Object.values(s.agents);
  const anyLive = agents.some((a) => LIVE.has(a.state));
  const proposed = Object.values(s.projects);
  return (
    <Section
      id="now"
      title={anyLive ? "Now" : "Agents"}
      aside={anyLive ? "what each live agent is doing" : "what each did last"}
    >
      <List>
        {streamsOf(s).map((st) => {
          const p = proposed.find((x) => x.name === st.project);
          const members = [...st.agents].sort(
            (a, b) =>
              Number(b.role !== "worker") - Number(a.role !== "worker") ||
              liveFirst(a, b),
          );
          const live = members.filter((a) => LIVE.has(a.state));
          const ended = members.filter((a) => !LIVE.has(a.state));
          const shown = anyLive ? live : members;
          return (
            <ListRow hue={hueOf(s, st.project)}>
              <Stack gap="1-5">
                <Cluster gap="2">
                  <Swatch />
                  <h3>
                    <Name hue={hueOf(s, st.project)}>
                      {st.project ?? "The lead and its own workers"}
                    </Name>
                  </h3>
                  <span class="u-grow t-meta t-truncate" title={p?.purpose}>
                    {p?.purpose.split("\n")[0]}
                  </span>
                  <span class="u-none t-meta t-num">
                    {money(spentBy(st.agents))}
                    {p ? ` of ${money(p.budget)}` : ""}
                  </span>
                </Cluster>
                {shown.length > 0 && (
                  <Stack as="ul" gap="2-5" role="list">
                    {shown.map((a) => (
                      <Stack as="li" gap="0-5">
                        <AgentRow
                          agent={a}
                          role={
                            a.role === "program-lead"
                              ? "program lead"
                              : a.role === "project-lead"
                                ? "lead"
                                : undefined
                          }
                        />
                        <DoingLine v={v} agent={a} t={t.get(a.name)} />
                      </Stack>
                    ))}
                  </Stack>
                )}
                {anyLive && ended.length > 0 && (
                  <p class="hang t-meta">
                    {live.length ? "Also finished" : "All finished"}:{" "}
                    <Names quiet names={ended.map((a) => a.name)} />
                  </p>
                )}
              </Stack>
            </ListRow>
          );
        })}
      </List>
    </Section>
  );
}

/**
 * Home under its figures and proposals: the pulse, then two columns for the
 * owner's two questions: on the left, is it getting where it should; on the
 * right, what is happening now. In one column the two questions still come
 * first.
 */
export function HomeBody({
  v,
  lead,
  repos,
  statusFile,
  transcripts,
  range,
  rangeHref,
  decisions,
  decisionsHref,
}: {
  v: View;
  lead: Agent;
  repos: Array<{ name: string; view: RepoView | null }>;
  statusFile: string | null;
  transcripts: Map<string, TranscriptState>;
  range: string | null;
  rangeHref: (r: Range) => string;
  decisions: boolean;
  decisionsHref: string;
}) {
  // Deliverables first; the program repository's main is the lead's record.
  const ordered = [...repos].sort(
    (a, b) => Number(a.name === "program") - Number(b.name === "program"),
  );
  return (
    <Provide v={v}>
      <Pulse v={v} range={range} href={rangeHref} />
      <Columns split="even" class="home">
        <Stack gap="10" class="home__col">
          <div class="home__standing">
            <Standing v={v} lead={lead} statusFile={statusFile} />
          </div>
          <Section
            id="landed"
            class="home__landed"
            title="Landed"
            aside="newest on each main"
          >
            {!repos.length ? (
              <Empty>No repositories on this machine.</Empty>
            ) : (
              <List>
                {ordered.map((r) => (
                  <LandedRepo v={v} name={r.name} view={r.view} />
                ))}
              </List>
            )}
          </Section>
        </Stack>
        <Stack gap="10" class="home__col">
          <div class="home__now">
            <Now v={v} t={transcripts} />
          </div>
          <Section
            id="decisions"
            class="home__decisions"
            title="Decisions"
            aside="what each level decided, newest first"
          >
            <Activity
              s={v.state}
              events={v.events}
              limit={12}
              all={decisions}
              href={decisionsHref}
            />
          </Section>
        </Stack>
      </Columns>
    </Provide>
  );
}
