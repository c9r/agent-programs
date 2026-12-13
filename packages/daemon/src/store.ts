import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import {
  apply,
  emptyState,
  type AgentId,
  type EventBody,
  type OwnerSource,
  type Principal,
  type ProgramEvent,
  type ProgramState,
} from "@ap/shared";
import { isRecord } from "./json.ts";

type Listener = (e: ProgramEvent) => void;

/**
 * How the owner's act in progress reached the platform, set by whatever
 * carried it: the owner API, for each request it serves. An act of the owner's
 * with none set comes from code running the daemon in its own process, a
 * script.
 */
export const ownerChannel = new AsyncLocalStorage<OwnerSource>();

/** How the owner's act in progress reached the platform. */
export function currentOwnerSource(): OwnerSource {
  return ownerChannel.getStore() ?? { channel: "script" };
}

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
    // How each of the owner's acts reached the platform, recorded since
    // December 11; older logs have no column for it.
    if (
      !this.db
        .prepare("PRAGMA table_info(events)")
        .all()
        .some((c) => c.name === "source")
    ) {
      this.db.exec("ALTER TABLE events ADD COLUMN source TEXT");
    }
    for (const row of this.db
      .prepare(`SELECT ${COLUMNS} FROM events ORDER BY seq`)
      .all()) {
      apply(this.state, toEvent(row));
    }
    for (const row of this.db
      .prepare("SELECT token, agent FROM tokens ORDER BY rowid")
      .all()) {
      this.tokens.set(String(row.token), String(row.agent));
      this.current.set(String(row.agent), String(row.token));
    }
  }

  /**
   * Records one event. An act of the owner's carries how it reached the
   * platform: `source` when the caller knows better, such as a message typed
   * into a session, and otherwise the channel of the act in progress.
   */
  append(
    actor: Principal,
    body: EventBody,
    source?: OwnerSource,
  ): ProgramEvent {
    const by = actor === "owner" ? (source ?? currentOwnerSource()) : undefined;
    const e: ProgramEvent = {
      seq: this.state.seq + 1,
      ts: new Date().toISOString(),
      actor,
      ...body,
      ...(by !== undefined ? { source: by } : {}),
    };
    this.db
      .prepare(
        "INSERT INTO events (seq, ts, type, actor, data, source) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        e.seq,
        e.ts,
        e.type,
        e.actor,
        JSON.stringify(e.data),
        by ? JSON.stringify(by) : null,
      );
    apply(this.state, e);
    for (const l of this.listeners) {
      try {
        l(e);
      } catch (err) {
        console.error("event listener failed", err);
      }
    }
    return e;
  }

  events(after = 0): ProgramEvent[] {
    return this.db
      .prepare(`SELECT ${COLUMNS} FROM events WHERE seq > ? ORDER BY seq`)
      .all(after)
      .map(toEvent);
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
    const token = "apt_" + randomBytes(24).toString("base64url");
    this.db
      .prepare("INSERT INTO tokens (token, agent) VALUES (?, ?)")
      .run(token, agent);
    this.tokens.set(token, agent);
    this.current.set(agent, token);
    return token;
  }

  /** The agent a token belongs to, and whether it is the one its current session holds. */
  agentForToken(
    token: string,
  ): { agent: AgentId; current: boolean } | undefined {
    const agent = this.tokens.get(token);
    return agent === undefined
      ? undefined
      : { agent, current: this.current.get(agent) === token };
  }

  /** The token the agent's current session holds. */
  tokenFor(agent: AgentId): string | undefined {
    return this.current.get(agent);
  }

  close(): void {
    this.db.close();
  }
}

const COLUMNS = "seq, ts, type, actor, data, source";

const CHANNELS = new Set<unknown>([
  "ui",
  "session",
  "api",
  "connector",
  "script",
] satisfies OwnerSource["channel"][]);

function isOwnerSource(value: unknown): value is OwnerSource {
  return (
    isRecord(value) &&
    CHANNELS.has(value.channel) &&
    (value.name === undefined || typeof value.name === "string")
  );
}

function toEvent(row: Record<string, unknown>): ProgramEvent {
  const data: unknown = JSON.parse(String(row.data));
  // `append` wrote the row from a ProgramEvent, so its type and its data
  // belong together; through SQLite's columns the type system can't see it.
  const e = {
    seq: Number(row.seq),
    ts: String(row.ts),
    type: row.type,
    actor: String(row.actor),
    data,
  } as ProgramEvent;
  if (typeof row.source === "string") {
    const source: unknown = JSON.parse(row.source);
    if (isOwnerSource(source)) e.source = source;
  }
  return e;
}
