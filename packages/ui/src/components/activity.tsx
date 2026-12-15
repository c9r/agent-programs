import type { ProgramEvent, ProgramState } from "@ap/shared";
import { branchOf } from "@ap/shared";
import { Fragment } from "preact";
import { useContext } from "preact/hooks";
import {
  ClockContext,
  Empty,
  Entry,
  InlineText,
  List,
  ListDay,
  ListFoot,
  ListRow,
  LinkButton,
  Name,
  Time,
  dayLabel,
} from "../design/index.ts";
import { money, nameOf, roleLabel } from "../lib/program.ts";
import { hueOf } from "../lib/hue.ts";
import { AgentLink } from "./bits.tsx";
import { nonEmpty } from "../design/filled.ts";

/**
 * An event as a sentence about a decision, or null for the platform's own
 * bookkeeping (states, deliveries, metering), which the owner doesn't read.
 */
export function describe(s: ProgramState, e: ProgramEvent) {
  const who =
    e.actor === "owner" ? (
      <>The owner</>
    ) : (
      <AgentLink name={nameOf(s, e.actor)} />
    );
  switch (e.type) {
    case "program.created":
      return (
        <>
          The owner created the program with a budget of{" "}
          {money(e.data.settings.budget)}.
        </>
      );
    case "settings.changed":
      return <>The owner changed the program's settings.</>;
    case "agent.spawned": {
      const a = e.data.agent;
      return (
        <>
          {who} started <AgentLink name={a.name} />,{" "}
          {roleLabel(a).toLowerCase()}
          {nonEmpty(a.project) ? ` for ${a.project}` : ""}, on {a.model} with{" "}
          {money(a.budget)}.
        </>
      );
    }
    case "goal.set":
      return (
        <>
          {who} set <AgentLink name={nameOf(s, e.data.id)} />
          's goal:{" "}
          <span class="t-secondary">
            <InlineText text={e.data.condition} />
          </span>
        </>
      );
    case "project.created":
      return (
        <>
          {who} proposed the project{" "}
          <Name hue={hueOf(s, e.data.project.name)}>{e.data.project.name}</Name>{" "}
          with {money(e.data.project.budget)}.
        </>
      );
    case "project.approved":
      return (
        <>
          The owner approved{" "}
          <Name hue={hueOf(s, e.data.name)}>{e.data.name}</Name>
          {e.data.budget ? ` with ${money(e.data.budget)}` : ""}.
        </>
      );
    case "agent.stopped":
      return e.actor === "daemon" ? (
        <>
          The platform stopped <AgentLink name={nameOf(s, e.data.id)} />:{" "}
          {e.data.reason}.
        </>
      ) : (
        <>
          {who} stopped <AgentLink name={nameOf(s, e.data.id)} />.
        </>
      );
    case "agent.retired":
      return (
        <>
          {who} retired <AgentLink name={nameOf(s, e.data.id)} />.
        </>
      );
    case "agent.reassigned":
      return (
        <>
          <AgentLink name={nameOf(s, e.data.id)} /> now reports to{" "}
          <AgentLink name={nameOf(s, e.data.to)} />.
        </>
      );
    case "budget.funded": {
      const b = e.data.budgets;
      const left = b && (
        <>
          , which left it {money(b.agent.headroom)} of headroom
          {b.supervisor ? (
            <>
              {" "}
              and <AgentLink name={b.supervisor.name} />{" "}
              {money(b.supervisor.headroom)}
            </>
          ) : null}
        </>
      );
      return (
        <>
          {e.data.amount < 0 ? (
            <>
              {who} took back {money(-e.data.amount)} from{" "}
              <AgentLink name={nameOf(s, e.data.id)} />
            </>
          ) : (
            <>
              {who} gave <AgentLink name={nameOf(s, e.data.id)} />{" "}
              {money(e.data.amount)} more
            </>
          )}
          {e.data.fromProject === true
            ? ` from ${b?.project?.name ?? "its project"}`
            : ""}
          {left}.
        </>
      );
    }
    case "budget.exhausted":
      return (
        <>
          <AgentLink name={nameOf(s, e.data.id)} /> spent its budget.
        </>
      );
    case "gate.refused":
      return (
        <>
          The platform refused {who}'s request to {e.data.request} (
          {e.data.limit}): {e.data.detail}.
        </>
      );
    case "repo.updated": {
      const b = branchOf(e.data.ref);
      // Proposals are pushed; project branches and main are curated, so a push
      // there lands work.
      const curated = b === "main" || b.startsWith("project/");
      const by = nonEmpty(e.data.pusher) ? (
        <AgentLink name={e.data.pusher} />
      ) : (
        "Someone"
      );
      const tip = (
        <>
          <code>{e.data.after.slice(0, 7)}</code>
          {nonEmpty(e.data.subject) ? (
            <>
              {" "}
              ·{" "}
              <span class="t-secondary">
                <InlineText text={e.data.subject} />
              </span>
            </>
          ) : null}
        </>
      );
      return curated ? (
        <>
          {by} landed {tip} on{" "}
          <code>
            {e.data.repo}:{b}
          </code>
        </>
      ) : (
        <>
          {by} pushed{" "}
          <code>
            {e.data.repo}:{b}
          </code>{" "}
          at {tip}
        </>
      );
    }
    case "disk.reclaimed": {
      const { removed, kept, idle, inUse } = e.data;
      const what = [
        ...removed.filter((r) => r.kind === "build").map((r) => r.path),
        ...(removed.some((r) => r.kind === "tmp")
          ? ["its temporary files"]
          : []),
        ...removed
          .filter((r) => r.kind === "clone")
          .map((r) => `its ${r.path} clone`),
      ];
      const shown =
        what.length > 4
          ? [...what.slice(0, 3), `${what.length - 3} more`]
          : what;
      return (
        <>
          {removed.length ? (
            <>
              {idle
                ? "The disk was nearly full, so the platform"
                : "The platform"}{" "}
              reclaimed {size(removed.reduce((n, r) => n + r.bytes, 0))} from{" "}
              <AgentLink name={nameOf(s, e.data.id)} />
              's folder{idle ? " while it was idle" : ""}:{" "}
              {shown.length > 1
                ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`
                : shown[0]}
              .
            </>
          ) : (
            <>
              The platform left <AgentLink name={nameOf(s, e.data.id)} />
              's folder as it was.
            </>
          )}
          {kept.map((k) => (
            <Fragment key={k.path}>
              {" "}
              It kept <code>{k.path}</code>, which holds {k.reason}.
            </Fragment>
          ))}
          {inUse?.map((u) => (
            <Fragment key={u.path}>
              {" "}
              It left <code>{u.path}</code>, which a running process was using.
            </Fragment>
          ))}
        </>
      );
    }
    case "agent.state":
      return e.data.state === "failed" ? (
        <>
          <AgentLink name={nameOf(s, e.data.id)} /> failed: {e.data.reason}
        </>
      ) : null;
    default:
      return null;
  }
}

/** A size on disk, as du counts it. */
function size(bytes: number): string {
  if (bytes >= 2 ** 30) return `${(bytes / 2 ** 30).toFixed(1)} GB`;
  if (bytes >= 2 ** 20) return `${Math.round(bytes / 2 ** 20)} MB`;
  return `${Math.max(1, Math.round(bytes / 2 ** 10))} KB`;
}

/**
 * The decisions, newest first: the last few, and all of them at `href`, so
 * oversight never has to leave the page.
 */
export function Activity({
  s,
  events,
  limit,
  all,
  href,
}: {
  s: ProgramState;
  events: ProgramEvent[];
  limit: number;
  all: boolean;
  href: string;
}) {
  const clock = useContext(ClockContext);
  const rows = events
    .map((e) => ({ e, text: describe(s, e) }))
    .filter((r) => r.text !== null)
    .reverse();
  if (!rows.length) return <Empty>Nothing has happened yet.</Empty>;
  const shown = all ? rows : rows.slice(0, limit);
  // Times read as the clock alone; a day heading goes over each day's rows
  // whenever any of them isn't on the reference day.
  const today = new Date(clock.now).toDateString();
  const dated = shown.some(({ e }) => new Date(e.ts).toDateString() !== today);
  return (
    <>
      <List density="dense" label="Decisions">
        {shown.map(({ e, text }, i) => {
          const day = new Date(e.ts).toDateString();
          const head =
            dated &&
            (i === 0 || new Date(shown[i - 1]!.e.ts).toDateString() !== day);
          return (
            <Fragment key={e.seq}>
              {head && <ListDay>{dayLabel(e.ts, clock)}</ListDay>}
              <ListRow arrives>
                <Entry sentence time={<Time ts={e.ts} format="time" />}>
                  {text}
                </Entry>
              </ListRow>
            </Fragment>
          );
        })}
      </List>
      {rows.length > limit && (
        <ListFoot>
          <LinkButton variant="text" href={href}>
            {all ? "Show the latest only" : `Show all ${rows.length}`}
          </LinkButton>
        </ListFoot>
      )}
    </>
  );
}
