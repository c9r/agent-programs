import {
  branchOf,
  type Agent,
  type AgentId,
  type ProgramEvent,
  type ProgramState,
} from "@ap/shared";
import { nonEmpty } from "../design/filled.ts";

/**
 * The program's activity over time, from the event log alone: when each agent
 * was working, what landed on a main and when, and when the owner and the
 * program lead spoke. Home draws it as the pulse, a lane per stream; the org
 * chart draws each agent's own.
 */

/** A span an agent spent working: from a turn's start to its end, or to now. */
export interface Span {
  start: number;
  end: number;
}

export interface Landing {
  ts: number;
  repo: string;
  sha: string;
  subject: string | null;
  pusher: string | null;
  deliverable: boolean;
}

export interface Word {
  ts: number;
  from: "owner" | "lead";
  text: string;
}

export interface Activity {
  /** Each agent's finished working spans, oldest first. */
  working: Map<AgentId, Span[]>;
  /** When each agent still working started its turn. */
  open: Map<AgentId, number>;
  landings: Landing[];
  /** What the owner and the program lead said to each other. */
  words: Word[];
  first: number;
  last: number;
}

let memo: { length: number; last: number; activity: Activity } | null = null;

/**
 * Folds the log into spans and marks, memoized on the log's length and newest
 * event, since the log only grows and every page renders it again.
 */
export function activityOf(s: ProgramState, events: ProgramEvent[]): Activity {
  const lastSeq = events[events.length - 1]?.seq ?? 0;
  if (memo && memo.length === events.length && memo.last === lastSeq)
    return memo.activity;
  const working = new Map<AgentId, Span[]>();
  const open = new Map<AgentId, number>();
  const landings: Landing[] = [];
  const words: Word[] = [];
  const leadNames = new Set(
    Object.values(s.agents)
      .filter((a) => a.role === "program-lead")
      .map((a) => a.name),
  );
  const close = (id: AgentId, t: number) => {
    const from = open.get(id);
    if (from === undefined) return;
    open.delete(id);
    const spans = working.get(id) ?? [];
    spans.push({ start: from, end: t });
    working.set(id, spans);
  };
  for (const e of events) {
    const t = Date.parse(e.ts);
    if (e.type === "agent.state") {
      if (e.data.state === "working") {
        if (!open.has(e.data.id)) open.set(e.data.id, t);
      } else close(e.data.id, t);
    } else if (e.type === "agent.stopped" || e.type === "agent.retired") {
      close(e.data.id, t);
    } else if (
      e.type === "repo.updated" &&
      branchOf(e.data.ref) === "main" &&
      !/^0+$/.test(e.data.after)
    ) {
      landings.push({
        ts: t,
        repo: e.data.repo,
        sha: e.data.after,
        subject: e.data.subject,
        pusher: e.data.pusher,
        deliverable: e.data.repo !== "program",
      });
    } else if (e.type === "message.sent") {
      const from = e.actor === "owner" ? "owner" : s.agents[e.actor]?.name;
      const sent = nonEmpty(e.data.sentAt) ? Date.parse(e.data.sentAt) : t;
      if (
        e.actor === "owner" &&
        !nonEmpty(e.data.via) &&
        e.data.to.some((n) => leadNames.has(n))
      )
        words.push({ ts: sent, from: "owner", text: e.data.text });
      else if (
        nonEmpty(from) &&
        leadNames.has(from) &&
        e.data.to.includes("owner")
      )
        words.push({ ts: sent, from: "lead", text: e.data.text });
    }
  }
  const first = events.length ? Date.parse(events[0]!.ts) : 0;
  const last = events.length ? Date.parse(events[events.length - 1]!.ts) : 0;
  // What was read from a transcript arrives after it was said.
  words.sort((x, y) => x.ts - y.ts);
  const activity: Activity = { working, open, landings, words, first, last };
  memo = { length: events.length, last: lastSeq, activity };
  return activity;
}

/** An agent's working spans, the one still open running to `end`. */
export function spansOf(a: Activity, id: AgentId, end: number): Span[] {
  const done = a.working.get(id) ?? [];
  const from = a.open.get(id);
  return from === undefined
    ? done
    : [...done, { start: from, end: Math.max(from, end) }];
}

/**
 * How many agents of a group were working, on average, in each of `bins`
 * equal slices of [from, to).
 */
export function density(
  spansOf: Span[][],
  from: number,
  to: number,
  bins: number,
): number[] {
  const out = new Array<number>(bins).fill(0);
  const width = (to - from) / bins;
  if (width <= 0) return out;
  for (const spans of spansOf) {
    for (const sp of spans) {
      const a = Math.max(sp.start, from),
        b = Math.min(sp.end, to);
      if (b <= a) continue;
      let i = Math.floor((a - from) / width);
      const j = Math.min(bins - 1, Math.floor((b - from) / width));
      for (; i <= j; i++) {
        const lo = from + i * width,
          hi = lo + width;
        out[i]! += (Math.min(b, hi) - Math.max(a, lo)) / width;
      }
    }
  }
  return out;
}

/** The streams the pulse draws: the lead's own, then each project. */
export interface Stream {
  key: string;
  label: string;
  project: string | null;
  agents: Agent[];
}

export function streamsOf(s: ProgramState): Stream[] {
  const agents = Object.values(s.agents);
  const projects = Object.values(s.projects)
    .filter((p) => nonEmpty(p.approvedAt))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const lead = agents.filter((a) => a.project === null);
  return [
    ...(lead.length
      ? [{ key: "", label: "lead", project: null, agents: lead }]
      : []),
    ...projects.map((p) => ({
      key: p.name,
      label: p.name,
      project: p.name,
      agents: agents.filter((a) => a.project === p.name),
    })),
  ];
}

const MIN = 60_000,
  HOUR = 60 * MIN;
const STEPS = [
  5 * MIN,
  15 * MIN,
  30 * MIN,
  HOUR,
  2 * HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  24 * HOUR,
];

/** Ticks for a time axis: round times, about one per `every` pixels. */
export function ticks(
  from: number,
  to: number,
  width: number,
  every = 90,
): number[] {
  const want = Math.max(1, Math.floor(width / every));
  const step =
    STEPS.find((s) => (to - from) / s <= want) ?? STEPS[STEPS.length - 1]!;
  // Round to local time, so hours land on the hour where the owner is.
  const offset = new Date(from).getTimezoneOffset() * MIN;
  const out: number[] = [];
  for (
    let t = Math.ceil((from - offset) / step) * step + offset;
    t <= to;
    t += step
  )
    out.push(t);
  return out;
}

export function tickLabel(t: number, step: number): string {
  const d = new Date(t);
  if (step >= HOUR && d.getHours() === 0 && d.getMinutes() === 0)
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: d.getMinutes() ? "2-digit" : undefined,
  });
}
