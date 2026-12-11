import type { Agent, AgentId, AgentState, Principal, Project, RefUpdate, Settings, Usage } from './types.ts';

/**
 * Everything the platform does, one variant per kind of state change. The log
 * is the audit log, and the daemon's state is a fold over it.
 */
export type EventBody =
  | { type: 'program.created'; data: { settings: Settings } }
  | { type: 'settings.changed'; data: { settings: Settings } }
  | { type: 'agent.spawned'; data: { agent: Agent } }
  | { type: 'agent.session'; data: { id: AgentId; sessionId: string; url: string | null } }
  | { type: 'agent.state'; data: { id: AgentId; state: AgentState; reason?: string } }
  | { type: 'agent.stopped'; data: { id: AgentId; reason: string } }
  | { type: 'agent.retired'; data: { id: AgentId; successor: AgentId | 'owner' } }
  /** A stopped, failed or retired agent's session resumed, with its memory, by its supervisor or the owner. */
  | { type: 'agent.resumed'; data: { id: AgentId; by: AgentId | 'owner' } }
  | { type: 'agent.reassigned'; data: { id: AgentId; from: AgentId | 'owner'; to: AgentId | 'owner' } }
  | { type: 'goal.set'; data: { id: AgentId; condition: string; item: string } }
  | { type: 'budget.funded'; data: { id: AgentId; amount: number; fromProject?: boolean } }
  | { type: 'budget.exhausted'; data: { id: AgentId } }
  | { type: 'usage.metered'; data: { id: AgentId; usage: Usage; cost: number } }
  | { type: 'gate.refused'; data: { request: string; limit: 'depth' | 'concurrency' | 'budget' | 'project' | 'authority' | 'name' | 'role'; detail: string } }
  | { type: 'project.created'; data: { project: Project } }
  | { type: 'project.approved'; data: { name: string; budget: number } }
  | { type: 'message.sent'; data: { id: string; to: string[]; text: string; asUser?: boolean; via?: string } }
  | { type: 'inbox.delivered'; data: { to: AgentId; items: string[] } }
  | { type: 'whoami'; data: { id: AgentId; answer: unknown } }
  | { type: 'repo.updated'; data: RefUpdate & { subject: string | null; pusher: string | null } };

export type EventType = EventBody['type'];

export type ProgramEvent = EventBody & {
  seq: number;
  ts: string;
  /** Who caused it: the calling agent, the owner, or the daemon. */
  actor: Principal;
};

export type EventOf<T extends EventType> = Extract<ProgramEvent, { type: T }>;
