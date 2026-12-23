/** An agent's stable id, minted by the daemon at spawn: `ag_…`. */
export type AgentId = string;

/** Who acts on the platform: an agent, the program owner, or the daemon itself. */
export type Principal = AgentId | "owner" | "daemon";

/**
 * What an agent is to the platform: the program lead, a project's lead, or any
 * other agent, `worker`. Only the two leads mean anything to the platform: the
 * hierarchy and projects depend on them. The role an agent works in, as
 * guidance, is `Agent.roleName`.
 */
export type Role = "program-lead" | "project-lead" | "worker";

/** `idle` is a session between turns: live, and spending nothing until a message starts its next turn. */
export type AgentState =
  | "starting"
  | "working"
  | "idle"
  | "stopped"
  | "retired"
  | "failed";

/** Where an agent's session runs. */
export type Backend = "local" | "lead" | "cloud" | "scripted";

export interface Agent {
  id: AgentId;
  /** Unique within the program; also the name other agents message it by. */
  name: string;
  role: Role;
  /**
   * The role it works in, `roles/<roleName>.md` on `main` of the repository
   * that holds the program's roles, which its session loads as guidance. Absent for agents started
   * before programs defined their roles, whose role is `role`.
   */
  roleName?: string;
  project: string | null;
  /** The program lead's supervisor is the owner. */
  supervisor: AgentId | "owner";
  /** The program lead is at depth 0. */
  depth: number;
  backend: Backend;
  sessionId: string | null;
  /** A link to the session, where one exists (Remote Control, claude.ai). */
  url: string | null;
  model: string;
  brief: string;
  goal: string | null;
  state: AgentState;
  /** Notional USD, priced from the token usage the program-mod reports. */
  budget: number;
  spent: number;
  /** Budget handed to direct reports, and to projects for the program lead. */
  delegated: number;
  createdAt: string;
  /**
   * When the agent last acted: the latest event it is the actor of, such as a
   * model request metered, a tool call on the platform or a push, or, for what
   * the log has from its transcript, when the session wrote it. Absent until it
   * first acts.
   */
  lastActed?: string;
  /**
   * Where it carries on, once it was stopped here to work elsewhere: the
   * address people write to it at there. Gone when it's resumed here.
   */
  movedTo?: string;
  /** What the program's githost last heard about its account there, and what it has yet to hear (`agent.home`). */
  home?: HomeState;
  homeDue?: HomeState;
}

/** How an agent's account stands on the program's githost. */
export type HomeState = "working" | "stopped";

export interface Project {
  name: string;
  budget: number;
  /** Why the program lead wants it: what the owner reads to approve it. */
  purpose: string;
  createdBy: AgentId;
  createdAt: string;
  approvedAt: string | null;
}

/** The hard limits the owner sets. The daemon enforces these and nothing else. */
export interface Settings {
  /** The program's name. */
  name: string;
  /** Notional USD the whole program may spend. */
  budget: number;
  /** The deepest an agent may sit; the program lead is depth 0. */
  maxDepth: number;
  /** Live local sessions, the program lead included. */
  maxLocal: number;
  /** Live cloud sessions. */
  maxCloud: number;
  /** The model a spawn uses when it names none. */
  defaultModel: string;
  /**
   * Whether the owner has granted the program lead the authority to start
   * projects within its budget, without approving each one. Off, the lead
   * proposes and the owner approves.
   */
  leadStartsProjects?: boolean;
  /**
   * Sessions outside the program that work with it, such as the owner's own
   * session that looks after the platform. The platform doesn't run them: it
   * records what agents send them, for them to read from the log, and carries
   * what they send to any agent.
   */
  colleagues?: Colleague[];
}

/** One of `Settings.colleagues`: the name agents message it under, and what to go to it for. */
export interface Colleague {
  name: string;
  about: string;
}

/**
 * How an act of the owner's reached the platform, which says who typed it. The
 * daemon records it on every event the owner is the actor of; callers don't
 * declare it, except a tool's name.
 *
 * - `ui`: the owner's UI, in a browser. The owner typed it.
 * - `session`: typed straight into the agent's session, over Remote Control or
 *   `claude attach`, and brought into the log from its transcript. The owner
 *   typed it.
 * - `api`: the owner API, from a client that isn't a browser: a tool acting for
 *   the owner, such as the owner's own Claude Code session.
 * - `connector`: the owner's connector, from one of the owner's Claude chats on
 *   claude.ai, holding the connector's token: Claude acting on what the owner
 *   asked in the chat. Its name says so (`Claude chat`).
 * - `script`: code running the daemon in its own process: a harness or a test
 *   script playing the owner, such as a battery.
 */
export interface OwnerSource {
  channel: "ui" | "session" | "api" | "connector" | "script";
  /** What a tool or script calls itself, such as `battery`, when it gives a name. */
  name?: string;
}

export interface Message {
  id: string;
  from: Principal;
  to: string[];
  text: string;
  /** When it was sent; for one read from a session's transcript, when the session sent it. */
  ts: string;
  /** What sent an owner's message on the owner's behalf, such as the owner's battery; absent when the owner typed it. */
  via?: string;
  /** For an owner's message, how it reached the platform. Absent from logs older than the record of it. */
  channel?: OwnerSource["channel"];
  /** Which way it went in the org chart as it stood when it was sent, to its first recipient: up to a supervisor, down to a report, or across. */
  direction: "up" | "down" | "across";
}

/** What the program-mod pulls from `inbox` and puts into its session. */
export type InboxItem =
  | {
      kind: "message";
      id: string;
      from: string;
      text: string;
      asUser?: boolean;
    }
  | { kind: "goal"; id: string; from: string; condition: string };

/** A model request's token usage, as the program-mod reads it from `turn.step`. */
export interface Usage {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
  ephemeral_5m_input_tokens?: number | undefined;
  ephemeral_1h_input_tokens?: number | undefined;
}

/**
 * An agent's budget at a moment, in notional USD. `spent` is priced from the
 * usage its session's program-mod reports for each model request: reported by
 * the session, not witnessed by the platform.
 */
export interface BudgetState {
  budget: number;
  spent: number;
  /** Handed to its reports, and to projects for the program lead. */
  delegated: number;
  /** `budget − spent − delegated`: what it can still spend or hand on. */
  headroom: number;
}

/**
 * The budgets a change left, recorded on the event that made it: the agent's;
 * its supervisor's, whose headroom a grant came from and an unspent remainder
 * goes back to (absent for the program lead, whose supervisor is the owner);
 * and its project's, for a project lead, whose budget a stopped lead's
 * remainder returns to and a resumed or later lead draws from first.
 */
export interface BudgetsAfter {
  agent: BudgetState;
  supervisor?: BudgetState & { name: string };
  project?: { name: string; budget: number; unallocated: number };
}

/** One line in a repository's history as a hook reports it. */
export interface RefUpdate {
  repo: string;
  ref: string;
  before: string;
  after: string;
}
