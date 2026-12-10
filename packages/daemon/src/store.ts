import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { apply, emptyState, type AgentId, type EventBody, type Principal, type ProgramEvent, type ProgramState } from '@ap/shared';

type Listener = (e: ProgramEvent) => void;

/**
 * The event log, in SQLite, and the state it folds to. Every change to the
 * program goes through `append`; the state is never written any other way.
 * Agent tokens live beside the log, never in it, because the log is read by the
 * owner's UI and kept in the repository's run records.
 */
export class Store {
  readonly state: ProgramState = emptyState();
  private readonly db: DatabaseSync;
  private readonly listeners = new Set<Listener>();
  private readonly tokens = new Map<string, AgentId>();
  /** Each agent's newest token: the one its current session holds. */
  private readonly current = new Map<AgentId, string>();

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, ts TEXT NOT NULL, type TEXT NOT NULL, actor TEXT NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tokens (token TEXT PRIMARY KEY, agent TEXT NOT NULL);
    `);
    for (const row of this.db.prepare('SELECT seq, ts, type, actor, data FROM events ORDER BY seq').all()) {
      apply(this.state, toEvent(row));
    }
    for (const row of this.db.prepare('SELECT token, agent FROM tokens ORDER BY rowid').all()) {
      this.tokens.set(String(row.token), String(row.agent));
      this.current.set(String(row.agent), String(row.token));
    }
  }

  append(actor: Principal, body: EventBody): ProgramEvent {
    const e = { seq: this.state.seq + 1, ts: new Date().toISOString(), actor, ...body } as ProgramEvent;
    this.db.prepare('INSERT INTO events (seq, ts, type, actor, data) VALUES (?, ?, ?, ?, ?)')
      .run(e.seq, e.ts, e.type, e.actor, JSON.stringify(e.data));
    apply(this.state, e);
    for (const l of this.listeners) {
      try { l(e); } catch (err) { console.error('event listener failed', err); }
    }
    return e;
  }

  events(after = 0): ProgramEvent[] {
    return this.db.prepare('SELECT seq, ts, type, actor, data FROM events WHERE seq > ? ORDER BY seq').all(after).map(toEvent);
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /**
   * A new token for the agent's next session. Its earlier tokens still name the
   * agent, so a session they belong to can learn it was replaced, but they are
   * no longer current.
   */
  mintToken(agent: AgentId): string {
    const token = 'apt_' + randomBytes(24).toString('base64url');
    this.db.prepare('INSERT INTO tokens (token, agent) VALUES (?, ?)').run(token, agent);
    this.tokens.set(token, agent);
    this.current.set(agent, token);
    return token;
  }

  /** The agent a token belongs to, and whether it is the one its current session holds. */
  agentForToken(token: string): { agent: AgentId; current: boolean } | undefined {
    const agent = this.tokens.get(token);
    return agent === undefined ? undefined : { agent, current: this.current.get(agent) === token };
  }

  /** The token the agent's current session holds. */
  tokenFor(agent: AgentId): string | undefined {
    return this.current.get(agent);
  }

  close(): void {
    this.db.close();
  }
}

function toEvent(row: Record<string, unknown>): ProgramEvent {
  return { seq: Number(row.seq), ts: String(row.ts), type: row.type, actor: String(row.actor), data: JSON.parse(String(row.data)) } as ProgramEvent;
}
