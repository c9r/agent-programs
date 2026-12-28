import type { ProgramEvent } from "./events.ts";
import type {
  Agent,
  AgentId,
  AgentState,
  InboxItem,
  Message,
  Project,
  Role,
  Settings,
} from "./types.ts";

/**
 * The program as the event log leaves it. The daemon and the UI both build it
 * with `apply`, so they can never disagree about what the log means.
 *
 * Budgets reserve downward. An agent's `delegated` is the sum of its direct
 * reports' budgets, and for the program lead also its projects' budgets; its
 * own headroom is `budget − spent − delegated`. A project's budget is reserved
 * from the program lead when the project is created, and its leads draw on the
 * project rather than on the program lead.
 */
export interface ProgramState {
  seq: number;
  settings: Settings | null;
  agents: Record<AgentId, Agent>;
  projects: Record<string, Project>;
  inbox: Record<AgentId, InboxItem[]>;
  messages: Message[];
  totals: Totals;
}

/** The scale of a program's work: the agents it started and what their model requests used. */
export interface Totals {
  /** Agents started, by role. Resuming an agent doesn't count it again. */
  started: Record<Role, number>;
  /** Model requests as the program-mod metered them, by model. */
  models: Record<string, ModelTotals>;
}

export interface ModelTotals {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cost: number;
}

export const LIVE: ReadonlySet<AgentState> = new Set([
  "starting",
  "working",
  "idle",
]);

export function emptyState(): ProgramState {
  return {
    seq: 0,
    settings: null,
    agents: {},
    projects: {},
    inbox: {},
    messages: [],
    totals: {
      started: { "program-lead": 0, "project-lead": 0, worker: 0 },
      models: {},
    },
  };
}

/** Where `agentByName` found each name in a state, checked again on each use. */
const found = new WeakMap<ProgramState, Map<string, AgentId>>();

/**
 * The agent of this name, the earliest if several had it. Every message in a
 * log looks up its sender and recipients, and a long program has hundreds of
 * agents, so where a name was found is remembered.
 */
export function agentByName(s: ProgramState, name: string): Agent | undefined {
  let known = found.get(s);
  if (!known) found.set(s, (known = new Map<string, AgentId>()));
  const at = known.get(name);
  const last = at === undefined ? undefined : s.agents[at];
  if (last?.name === name) return last;
  for (const a of Object.values(s.agents))
    if (a.name === name) {
      known.set(name, a.id);
      return a;
    }
  return undefined;
}

/** Which way a message from one principal to another goes in the org chart as it stands. */
function directionOf(
  s: ProgramState,
  from: string,
  to: string,
): Message["direction"] {
  if (to === "owner") return "up";
  if (from === "owner" || from === "platform") return "down";
  const a = agentByName(s, from);
  const b = agentByName(s, to);
  if (!a || !b) return "across";
  if (a.supervisor === b.id) return "up";
  if (b.supervisor === a.id) return "down";
  return "across";
}

/** The program lead: the live one, or else the latest, which the owner can resume. */
export function programLead(s: ProgramState): Agent | undefined {
  const leads = Object.values(s.agents).filter(
    (a) => a.role === "program-lead",
  );
  return (
    leads.find((a) => LIVE.has(a.state)) ??
    leads.filter((a) => a.state !== "retired").at(-1)
  );
}

export function reportsOf(s: ProgramState, id: AgentId): Agent[] {
  return Object.values(s.agents).filter((a) => a.supervisor === id);
}

/** What an agent can still spend itself or hand to new reports. */
export function headroom(a: Agent): number {
  return a.budget - a.spent - a.delegated;
}

/**
 * Whether the platform holds the agent back from the model: it has spent its
 * budget, to the cent. An agent that has spent nothing has not started, and
 * its first request is what pauses it.
 */
export function paused(a: Agent): boolean {
  return a.spent > 0 && Math.round(headroom(a) * 100) <= 0;
}

/**
 * Whether an agent is close to pausing: under a tenth is left of what it can
 * spend itself. What it set aside for its reports isn't its own to spend, so a
 * lead with most of its budget unspent can be low.
 */
export function runningLow(a: Agent): boolean {
  return a.spent > 0 && headroom(a) < (a.budget - a.delegated) / 10;
}

/** The budget the next lead of a project starts with: what its earlier leads haven't committed. */
export function projectRemainder(s: ProgramState, project: string): number {
  const p = s.projects[project];
  if (!p) return 0;
  const used = Object.values(s.agents)
    .filter((a) => a.role === "project-lead" && a.project === project)
    .reduce((sum, a) => sum + a.budget, 0);
  return p.budget - used;
}

function parentOf(s: ProgramState, a: Agent): Agent | undefined {
  return a.supervisor === "owner" ? undefined : s.agents[a.supervisor];
}

/**
 * Grows node's reservations by b (negative to shrink): its `delegated`, then
 * the budget of it and of each ancestor below `stop`, with each parent's
 * `delegated` in step. A project lead's budget is carved from its project,
 * which grows with it; the program lead's `delegated` covers the project.
 */
function shift(
  s: ProgramState,
  node: Agent,
  b: number,
  stop: Agent | undefined,
): void {
  node.delegated += b;
  let x: Agent | undefined = node;
  while (x && x !== stop) {
    x.budget += b;
    if (x.role === "project-lead" && x.project !== null) {
      const p = s.projects[x.project];
      if (p) p.budget += b;
    }
    const parent: Agent | undefined = parentOf(s, x);
    if (parent) parent.delegated += b;
    x = parent;
  }
}

/** The nearest agent that is both `a` or above it and `b` or above it. */
function commonAncestor(
  s: ProgramState,
  a: Agent,
  b: Agent,
): Agent | undefined {
  const above = new Set<AgentId>();
  for (let x: Agent | undefined = b; x; x = parentOf(s, x)) above.add(x.id);
  for (let x: Agent | undefined = a; x; x = parentOf(s, x))
    if (above.has(x.id)) return x;
  return undefined;
}

/** Applies one event to the state, in place. Events must arrive in `seq` order. */
export function apply(s: ProgramState, e: ProgramEvent): ProgramState {
  s.seq = e.seq;
  // Every event an agent is the actor of is something it did.
  const actor = s.agents[e.actor];
  if (actor) {
    const at = e.type === "message.sent" ? (e.data.sentAt ?? e.ts) : e.ts;
    if (actor.lastActed === undefined || at > actor.lastActed)
      actor.lastActed = at;
  }
  switch (e.type) {
    case "program.created":
    case "settings.changed": {
      s.settings = e.data.settings;
      const lead = programLead(s);
      if (lead) lead.budget = e.data.settings.budget;
      break;
    }
    case "agent.spawned": {
      const a: Agent = { ...e.data.agent };
      // An agent started again under its own name is the same agent: it keeps
      // what it has spent and what its reports hold, and its new budget adds
      // to what it kept when it ended.
      const before = s.agents[a.id];
      if (before) {
        a.budget += before.budget;
        a.spent = before.spent;
        a.delegated = before.delegated;
        a.createdAt = before.createdAt;
        if (before.lastActed !== undefined) a.lastActed = before.lastActed;
      } else s.totals.started[a.role] += 1;
      s.agents[a.id] = a;
      s.inbox[a.id] = [];
      if (
        a.role !== "program-lead" &&
        !(a.role === "project-lead" && a.project !== null)
      ) {
        const parent = parentOf(s, a);
        if (parent) parent.delegated += e.data.agent.budget;
      }
      break;
    }
    case "agent.session": {
      const a = s.agents[e.data.id];
      if (a) {
        a.sessionId = e.data.sessionId;
        a.url = e.data.url;
      }
      break;
    }
    case "agent.state": {
      const a = s.agents[e.data.id];
      // Logs from before agents ended their turns to wait record a `waiting`
      // state, a turn held open in a tool: idle, as far as anyone can tell.
      if (a && LIVE.has(a.state)) {
        const recorded: string = e.data.state;
        a.state = recorded === "waiting" ? "idle" : e.data.state;
      }
      break;
    }
    case "agent.resumed": {
      const a = s.agents[e.data.id];
      if (a && !LIVE.has(a.state)) {
        a.state = "starting";
        delete a.movedTo;
      }
      break;
    }
    case "agent.home": {
      const a = s.agents[e.data.id];
      if (!a) break;
      if (!e.data.told) a.homeDue = e.data.state;
      else {
        a.home = e.data.state;
        // One that changed again while the githost was hearing this is still due.
        if (a.homeDue === e.data.state) delete a.homeDue;
      }
      break;
    }
    case "agent.stopped":
    case "agent.retired": {
      const a = s.agents[e.data.id];
      if (!a) break;
      a.state = e.type === "agent.stopped" ? "stopped" : "retired";
      if (e.type === "agent.stopped" && e.data.movedTo !== undefined)
        a.movedTo = e.data.movedTo;
      // Its unspent allowance goes back up; it keeps what it used and what its
      // reports hold. A project lead's goes back to its project, for the
      // project's next lead.
      const unspent = Math.max(0, a.budget - a.spent - a.delegated);
      a.budget -= unspent;
      if (!(a.role === "project-lead" && a.project !== null)) {
        const parent = parentOf(s, a);
        if (parent) parent.delegated -= unspent;
      }
      s.inbox[a.id] = [];
      break;
    }
    case "agent.reassigned": {
      const a = s.agents[e.data.id];
      if (!a) break;
      const from = e.data.from === "owner" ? undefined : s.agents[e.data.from];
      const to = e.data.to === "owner" ? undefined : s.agents[e.data.to];
      // The report's reservation moves from its old supervisor's chain to its
      // new one's, up to where the two chains meet, so nothing above that point
      // changes. A project lead's reservation is its project's, which doesn't
      // move.
      if (from && to && !(a.role === "project-lead" && a.project !== null)) {
        const meet = commonAncestor(s, from, to);
        shift(s, from, -a.budget, meet);
        shift(s, to, a.budget, meet);
      }
      a.supervisor = e.data.to;
      break;
    }
    case "goal.set": {
      const a = s.agents[e.data.id];
      if (!a) break;
      a.goal = e.data.condition;
      const from =
        e.actor === "owner"
          ? "owner"
          : e.actor === "daemon"
            ? "platform"
            : (s.agents[e.actor]?.name ?? e.actor);
      s.inbox[a.id]?.push({
        kind: "goal",
        id: e.data.item,
        from,
        condition: e.data.condition,
      });
      break;
    }
    case "budget.funded": {
      // The funder's headroom becomes the report's: the report and its project
      // grow, and the funder's reservation grows with them.
      const a = s.agents[e.data.id];
      if (!a) break;
      a.budget += e.data.amount;
      // A project lead funded from what its project hasn't committed: the
      // project's budget, reserved already, doesn't grow.
      if (e.data.fromProject === true) break;
      if (a.role === "project-lead" && a.project !== null) {
        const p = s.projects[a.project];
        if (p) p.budget += e.data.amount;
      }
      const parent = parentOf(s, a);
      if (parent) parent.delegated += e.data.amount;
      break;
    }
    case "usage.metered": {
      const a = s.agents[e.data.id];
      if (a) a.spent += e.data.cost;
      const u = e.data.usage;
      const m = (s.totals.models[u.model] ??= {
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cost: 0,
      });
      m.requests += 1;
      m.inputTokens += u.input_tokens;
      m.outputTokens += u.output_tokens;
      m.cacheReadTokens += u.cache_read_input_tokens;
      m.cacheWriteTokens += u.cache_creation_input_tokens;
      m.cost += e.data.cost;
      break;
    }
    case "project.created": {
      s.projects[e.data.project.name] = { ...e.data.project };
      const lead = s.agents[e.data.project.createdBy];
      if (lead) lead.delegated += e.data.project.budget;
      break;
    }
    case "project.approved": {
      const p = s.projects[e.data.name];
      if (!p) break;
      const lead = programLead(s);
      if (lead) lead.delegated += e.data.budget - p.budget;
      p.budget = e.data.budget;
      p.approvedAt = e.ts;
      break;
    }
    case "message.sent": {
      const from =
        e.actor === "owner"
          ? "owner"
          : e.actor === "daemon"
            ? "platform"
            : (s.agents[e.actor]?.name ?? e.actor);
      const typed = e.data.inSession;
      const m: Message = {
        id: e.data.id,
        from,
        to: e.data.to,
        text: e.data.text,
        ts: e.data.sentAt ?? typed?.ts ?? e.ts,
        ...(e.data.via === undefined ? {} : { via: e.data.via }),
        ...(e.source ? { channel: e.source.channel } : {}),
        direction: directionOf(s, from, e.data.to[0] ?? ""),
      };
      // One read from a session's transcript reaches the log after it was
      // sent, and takes its place in time. It is in the session already, so
      // there is nothing to deliver.
      if (typed) {
        let at = s.messages.length;
        while (at > 0 && s.messages[at - 1]!.ts > m.ts) at--;
        s.messages.splice(at, 0, m);
        break;
      }
      s.messages.push(m);
      for (const name of e.data.to) {
        const r = agentByName(s, name);
        // A failed agent is resumed with its inbox: what arrived while it was
        // down is what it needs to carry on.
        if (r && (LIVE.has(r.state) || r.state === "failed")) {
          // The owner's own words reach an agent as the owner's. A message
          // something sends on the owner's behalf under a name of its own (a
          // script, the owner's side) arrives framed under that name, so no
          // agent takes it for the owner.
          const owners =
            e.data.asUser === true &&
            (e.source?.name === undefined || e.source.name === "");
          const item: InboxItem = {
            kind: "message",
            id: e.data.id,
            from: owners ? from : (e.data.via ?? from),
            text: e.data.text,
          };
          if (owners) item.asUser = true;
          s.inbox[r.id]?.push(item);
        }
      }
      break;
    }
    case "inbox.delivered": {
      const taken = new Set(e.data.items);
      const box = s.inbox[e.data.to];
      if (box) s.inbox[e.data.to] = box.filter((i) => !taken.has(i.id));
      break;
    }
    case "budget.exhausted":
    case "inbox.seen":
    case "gate.refused":
    case "whoami":
    case "repo.updated":
    case "prompt.composed":
    case "transcript.kept":
    case "disk.reclaimed":
    case "work.kept":
      break;
  }
  return s;
}

export function replay(events: Iterable<ProgramEvent>): ProgramState {
  const s = emptyState();
  for (const e of events) apply(s, e);
  return s;
}
