import type { Agent, AgentId, AgentState, OwnerSource, Principal, Project, RefUpdate, Settings, Usage } from './types.ts';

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
  /**
   * A message. `via` names what sent an owner's message on the owner's behalf
   * and is absent when the owner typed it. `inSession` marks one typed straight
   * into the recipient's session, which the platform didn't carry and only
   * records: where it stands in the session's transcript, and when it was
   * typed.
   */
  | { type: 'message.sent'; data: { id: string; to: string[]; text: string; asUser?: boolean; via?: string; inSession?: TranscriptRef } }
  /**
   * What an agent's session was given as its role and the program's
   * instructions when its system prompt was composed, recorded when it differs
   * from what that session was last given: the program repository's `main`
   * commit it was composed from (null without one), the agent-programs commit
   * whose platform part it carried (null when unknown), and a digest of the
   * whole text, which tells whether two sessions were given the same.
   */
  | { type: 'prompt.composed'; data: { id: AgentId; role: string; commit: string | null; platform: string | null; digest: string } }
  /** Where the platform keeps a session's transcript, relative to the program's folder: named once for each session. */
  | { type: 'transcript.kept'; data: { id: AgentId; sessionId: string; path: string } }
  /**
   * What the platform removed from an agent's folder, which nothing running
   * used and a later build or resumed session rebuilds or clones again: build
   * output, its temporary folder's contents, and clones holding no work, each
   * with the space it took (du's count: files pnpm cloned from its store share
   * their blocks with it, and free little). `kept` names the
   * clones left whole because they hold work, and what work. `free` is the
   * volume's free space before and after, which other agents' writes move too.
   * `idle` marks build output taken under disk pressure from an agent that was
   * live and idle, which its next build regenerates; `inUse` names its folders
   * left because a process was using them, and which.
   */
  | { type: 'disk.reclaimed'; data: { id: AgentId; removed: Array<{ path: string; kind: 'build' | 'tmp' | 'clone'; bytes: number }>; kept: Array<{ path: string; reason: string }>; free: { before: number; after: number }; idle?: true; inUse?: Array<{ path: string; by: string }> } }
  /**
   * What an agent's clones held that the platform's repositories lacked when
   * it ended, branches never pushed at their tips and uncommitted changes,
   * kept in those repositories under `refs/archive/ended/`.
   */
  | { type: 'work.kept'; data: { id: AgentId; kept: Array<{ repo: string; ref: string; sha: string; what: string }> } }
  | { type: 'inbox.delivered'; data: { to: AgentId; items: string[] } }
  | { type: 'whoami'; data: { id: AgentId; answer: unknown } }
  | { type: 'repo.updated'; data: RefUpdate & { subject: string | null; pusher: string | null } };

export type EventType = EventBody['type'];

/**
 * A place in an agent's transcript, as the platform keeps it:
 * `transcripts/<agent>/<sessionId>.jsonl` in the program's folder, at the
 * entry whose `uuid` this is.
 */
export interface TranscriptRef {
  sessionId: string;
  uuid: string;
  /** The entry's own timestamp. */
  ts: string;
}

export type ProgramEvent = EventBody & {
  seq: number;
  ts: string;
  /** Who caused it: the calling agent, the owner, or the daemon. */
  actor: Principal;
  /** When the owner is the actor, how the act reached the platform. Absent from logs older than the record of it. */
  source?: OwnerSource;
};

export type EventOf<T extends EventType> = Extract<ProgramEvent, { type: T }>;
