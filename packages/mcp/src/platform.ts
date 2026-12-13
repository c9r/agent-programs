import type { AgentId, Backend, InboxItem, Usage } from "@ap/shared";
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
  reports: Array<{
    name: string;
    role: string;
    state: string;
    project: string | null;
  }>;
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
  /** The role it works in, `roles/<role>.md` in the program repository; by default `project-lead` for a project's lead and `worker` for anyone else. */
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
  stop(caller: AgentId, name: string): Promise<string>;
  fund(caller: AgentId, name: string, amount: number): string;
  resume(caller: AgentId, name: string, amount?: number): Promise<string>;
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
  meter(
    caller: AgentId,
    report: {
      usage?: Usage | undefined;
      state?: "working" | "idle" | undefined;
    },
  ): void;
}
