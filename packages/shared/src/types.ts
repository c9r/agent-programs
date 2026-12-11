/** An agent's stable id, minted by the daemon at spawn: `ag_…`. */
export type AgentId = string;

/** Who acts on the platform: an agent, the program owner, or the daemon itself. */
export type Principal = AgentId | 'owner' | 'daemon';

/**
 * What an agent is to the platform: the program lead, a project's lead, or any
 * other agent, `worker`. Only the two leads mean anything to the platform: the
 * hierarchy and projects depend on them. The role an agent works in, as
 * guidance, is `Agent.roleName`.
 */
export type Role = 'program-lead' | 'project-lead' | 'worker';

/** `idle` is a session between turns: live, and spending nothing until a message starts its next turn. */
export type AgentState = 'starting' | 'working' | 'idle' | 'stopped' | 'retired' | 'failed';

/** Where an agent's session runs. */
export type Backend = 'local' | 'lead' | 'cloud' | 'scripted';

export interface Agent {
  id: AgentId;
  /** Unique within the program; also the name other agents message it by. */
  name: string;
  role: Role;
  /**
   * The role it works in, `roles/<roleName>.md` on the program repository's
   * `main`, which its session loads as guidance. Absent for agents started
   * before programs defined their roles, whose role is `role`.
   */
  roleName?: string;
  project: string | null;
  /** The program lead's supervisor is the owner. */
  supervisor: AgentId | 'owner';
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
}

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
}

export interface Message {
  id: string;
  from: Principal;
  to: string[];
  text: string;
  ts: string;
  /** What sent an owner's message on the owner's behalf, such as the owner's battery; absent when the owner wrote it. */
  via?: string;
  /** Which way it went in the org chart as it stood when it was sent, to its first recipient: up to a supervisor, down to a report, or across. */
  direction: 'up' | 'down' | 'across';
}

/** What the program-mod pulls from `inbox` and puts into its session. */
export type InboxItem =
  | { kind: 'message'; id: string; from: string; text: string; asUser?: boolean }
  | { kind: 'goal'; id: string; from: string; condition: string };

/** A model request's token usage, as the program-mod reads it from `turn.step`. */
export interface Usage {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
  ephemeral_5m_input_tokens?: number;
  ephemeral_1h_input_tokens?: number;
}

/** One line in a repository's history as a hook reports it. */
export interface RefUpdate {
  repo: string;
  ref: string;
  before: string;
  after: string;
}
