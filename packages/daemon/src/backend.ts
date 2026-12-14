import type { Agent, AgentId, AgentState } from "@ap/shared";

export interface SessionSpec {
  agent: Agent;
  /** The agent's token for the `program` MCP server. */
  token: string;
  /** Continue the agent's existing session instead of starting one with its brief. */
  resume: boolean;
  /**
   * A new session's first message, in place of the agent's brief: for an agent
   * that already has a history, starting again from its record.
   */
  first?: string;
}

/** How a backend tells the daemon what became of a session it runs. */
export interface Reporter {
  session(id: AgentId, sessionId: string, url: string | null): void;
  state(id: AgentId, state: AgentState, reason?: string): void;
  /** The session ended without anyone stopping it. */
  ended(id: AgentId, reason: string): void;
}

/** One way of running an agent's session: the Agent SDK, a background session, a cloud session, a script. */
export interface SessionBackend {
  start(spec: SessionSpec): Promise<void>;
  stop(agent: Agent): Promise<void>;
  /** Ends every session this backend runs, for daemon shutdown, leaving them resumable. */
  detach?(): Promise<void>;
  /**
   * Restarts a session that is running but has lost its connection to the
   * platform, resuming it with its memory. A backend whose sessions can't
   * outlive their connection leaves this out.
   */
  revive?(spec: SessionSpec): Promise<void>;
}
