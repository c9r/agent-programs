import type { AgentId, Backend, Colleague, InboxItem, Usage } from "@ap/shared";
import type { Money, StatusAgent, StatusProject } from "./views.ts";

/** What the platform tells an agent about itself and its place in the org chart. */
export interface WhoAmI {
  name: string;
  role: string;
  project: string | null;
  supervisor: string;
  goal: string | null;
  model: string;
  budget: { total: number; spent: number; delegated: number; headroom: number };
  /** The others its supervisor leads, but the retired. */
  peers: Teammate[];
  reports: Teammate[];
  /** Who outside the program it can message, and what for. */
  colleagues?: Colleague[];
}

/** An agent beside or below the one asking, as `whoami` names it. */
export interface Teammate {
  name: string;
  role: string;
  state: string;
  project: string | null;
}

/** One agent as `status` reports it. */
export interface AgentStatus extends StatusAgent {
  lastActed: string | null;
}

/**
 * What `status` reports without a name: the caller's direct reports, and for
 * the program lead the program's money and its projects.
 */
export interface TeamStatus {
  reports: AgentStatus[];
  program?: Money;
  projects?: Array<Omit<StatusProject, "lead">>;
}

/** What `spawn` asks for, as the tool's parsed input gives it. */
export interface SpawnArgs {
  name: string;
  brief: string;
  goal: string;
  /** The role it works in, `roles/<role>.md` among the program's roles; by default `project-lead` for a project's lead and `worker` for anyone else. */
  role?: string | undefined;
  project?: string | undefined;
  model?: string | undefined;
  budget?: number | undefined;
  backend?: Backend | undefined;
}

export interface InboxReply {
  items: InboxItem[];
  /** The agent's own budget is spent: the mod stops calling the model. */
  exhausted: boolean;
  /** The agent's current goal, which the mod keeps armed. */
  goal: string | null;
}

/**
 * What `log` reads: the program's event log, filtered. With no filter it gives
 * the first `limit` events, leaving out the platform's bookkeeping (metering
 * and inbox deliveries), which naming `types` brings back.
 */
export interface LogQuery {
  /** Events after this number in the log. */
  after?: number | undefined;
  /** Events before this number in the log. */
  before?: number | undefined;
  /** Events at or after this time (ISO 8601). */
  since?: string | undefined;
  /** Events before this time (ISO 8601). */
  until?: string | undefined;
  /** Events an agent took or that name it: its messages either way, its spawn, goals, funds and pushes. */
  agent?: string | undefined;
  /** Event types, such as `message.sent`, or prefixes ending in a dot, such as `agent.` */
  types?: string[] | undefined;
  /** Text the event contains, ignoring case. */
  text?: string | undefined;
  /** How many events to give, from 1 to 500; 100 by default. */
  limit?: number | undefined;
  /** The latest matching events instead of the earliest. */
  last?: boolean | undefined;
  /** Every field whole; long texts are otherwise cut at 1,500 characters. */
  full?: boolean | undefined;
}

/**
 * What `transcript` reads: one agent's session transcripts as the platform
 * keeps them, numbered by line of the kept file so a finding can cite one.
 * With only `agent`, it lists the agent's sessions.
 */
export interface TranscriptQuery {
  agent: string;
  /** A session id or its prefix; the agent's latest session by default. */
  session?: string | undefined;
  /** The first line to show. */
  from?: number | undefined;
  /** The last line to show; at most 300 after `from`. */
  to?: number | undefined;
  /** Lines whose text contains this, ignoring case. */
  search?: string | undefined;
  /** Tool inputs and results whole, instead of cut. */
  full?: boolean | undefined;
}

/** A refusal or an error the calling agent should read and act on. */
export class Refusal extends Error {}

/**
 * The daemon's operations, as the `program` MCP server calls them on behalf of
 * one authenticated agent. Every method throws `Refusal` for a request the
 * caller isn't entitled to or that a hard limit refuses.
 */
export interface Platform {
  whoami(caller: AgentId): WhoAmI;
  spawn(caller: AgentId, args: SpawnArgs): Promise<string>;
  goal(caller: AgentId, name: string | undefined, condition: string): string;
  status(caller: AgentId, name?: string): AgentStatus | TeamStatus;
  stop(caller: AgentId, name: string, movedTo?: string): Promise<string>;
  fund(caller: AgentId, name: string, amount: number): string;
  resume(caller: AgentId, name: string, amount?: number): Promise<string>;
  renew(caller: AgentId, name: string): Promise<string>;
  reassign(caller: AgentId, name: string, to: string): Promise<string>;
  retire(caller: AgentId, name: string, successor?: string): Promise<string>;
  send(caller: AgentId, to: string[], text: string): string;
  project(
    caller: AgentId,
    name: string,
    budget: number,
    purpose: string,
  ): string;
  inbox(caller: AgentId): InboxReply;
  ack(caller: AgentId, items: string[]): void;
  guide(caller: AgentId): string;
  /** The program's event log, read: every agent may read all of it. */
  log(caller: AgentId, query: LogQuery): Promise<string>;
  /** An agent's kept session transcripts, read: every agent may read any. */
  transcript(caller: AgentId, query: TranscriptQuery): Promise<string>;
  meter(
    caller: AgentId,
    report: {
      usage?: Usage | undefined;
      state?: "working" | "idle" | undefined;
    },
  ): { exhausted: boolean };
}
