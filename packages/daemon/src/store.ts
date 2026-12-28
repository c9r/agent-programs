import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import {
  apply,
  emptyState,
  type AgentId,
  type EventBody,
  type EventOf,
  type OwnerSource,
  type Principal,
  type EventType,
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
      CREATE INDEX IF NOT EXISTS events_by_type ON events (type, seq);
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
      .iterate()) {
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

  /**
   * The whole log after `after`, in memory at once. A long program's log is
   * over a million events: `of` and `except` read what a question needs.
   */
  events(after = 0): ProgramEvent[] {
    return this.db
      .prepare(`SELECT ${COLUMNS} FROM events WHERE seq > ? ORDER BY seq`)
      .all(after)
      .map(toEvent);
  }

  /** The events of these types after `after`, oldest first, each read as it's asked for. */
  *of<T extends EventType>(
    types: readonly T[],
    after = 0,
  ): Generator<EventOf<T>, void, undefined> {
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM events WHERE type IN (${types.map(() => "?").join(", ")}) AND seq > ? ORDER BY seq`,
      )
      .iterate(...types, after);
    // The query returns only these types, which the type system can't see.
    for (const row of rows) yield toEvent(row) as EventOf<T>;
  }

  /** Every event but these types, oldest first, each read as it's asked for. */
  *except(
    types: readonly EventType[],
  ): Generator<ProgramEvent, void, undefined> {
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM events WHERE type NOT IN (${types.map(() => "?").join(", ")}) ORDER BY seq`,
      )
      .iterate(...types);
    for (const row of rows) yield toEvent(row);
  }

  /** How many events of a type the log holds. */
  count(type: EventType): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS n FROM events WHERE type = ?")
      .get(type);
    return Number(row?.n ?? 0);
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

  /** The agent a browser key (`browserKey`) belongs to, while its session is the current one. */
  agentForBrowserKey(key: string): AgentId | undefined {
    for (const [agent, token] of this.current)
      if (browserKey(token) === key) return agent;
    return undefined;
  }

  /** The token the agent's current session holds. */
  tokenFor(agent: AgentId): string | undefined {
    return this.current.get(agent);
  }

  close(): void {
    this.db.close();
  }
}

/**
 * What opens a session's browsers, in place of its token: the key is in the
 * browser's address, which tools print when a connection fails, and it opens
 * the agent's browsers and nothing else. Made from the token, so it ends when
 * the token does.
 */
export function browserKey(token: string): string {
  return (
    "apb_" + createHash("sha256").update(`browser:${token}`).digest("base64url")
  );
}

const COLUMNS = "seq, ts, type, actor, data, source";

/**
 * The platform's bookkeeping, most of a long log: left out of an agent's read
 * that doesn't name its type, and of what the owner's pages are given.
 */
export const BOOKKEEPING: EventType[] = [
  "usage.metered",
  "inbox.delivered",
  "inbox.seen",
];

/** What `select` filters the log by; every field narrows it. */
export interface EventFilter {
  after?: number | undefined;
  before?: number | undefined;
  /** ISO times, as the log writes them. */
  since?: string | undefined;
  until?: string | undefined;
  /** Types, or prefixes ending in a dot. */
  types?: string[] | undefined;
  /** Types left out when `types` names none. */
  exclude?: string[] | undefined;
  /** Principals, any of whom the event was caused by or names. */
  involving?: string[] | undefined;
  /** Text the event's data contains, ignoring the case of ASCII letters. */
  text?: string | undefined;
}

/**
 * The events matching `f`, at most `limit` of them, the earliest or with
 * `last` the latest, oldest first; how many match in all; and the log's
 * latest number. The log runs to hundreds of thousands of events, so SQLite
 * filters it, and only what is returned is parsed.
 */
export function selectEvents(
  db: DatabaseSync,
  f: EventFilter,
  limit: number,
  last: boolean,
): { events: ProgramEvent[]; matched: number; latest: number } {
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (f.after !== undefined) {
    where.push("seq > ?");
    params.push(f.after);
  }
  if (f.before !== undefined) {
    where.push("seq < ?");
    params.push(f.before);
  }
  if (f.since !== undefined) {
    where.push("ts >= ?");
    params.push(f.since);
  }
  if (f.until !== undefined) {
    where.push("ts < ?");
    params.push(f.until);
  }
  if (f.types !== undefined && f.types.length > 0) {
    where.push(
      `(${f.types.map((t) => (t.endsWith(".") ? "type LIKE ? ESCAPE '\\'" : "type = ?")).join(" OR ")})`,
    );
    params.push(
      ...f.types.map((t) => (t.endsWith(".") ? likeText(t) + "%" : t)),
    );
  } else if (f.exclude !== undefined && f.exclude.length > 0) {
    where.push(`type NOT IN (${f.exclude.map(() => "?").join(", ")})`);
    params.push(...f.exclude);
  }
  if (f.involving !== undefined && f.involving.length > 0) {
    // An event involves a principal it was caused by, or that its data
    // names as a whole string: an id, or a name in a message's recipients.
    const terms = f.involving.map(() => "actor = ? OR data LIKE ? ESCAPE '\\'");
    where.push(`(${terms.join(" OR ")})`);
    params.push(
      ...f.involving.flatMap((p) => [p, `%${likeText(JSON.stringify(p))}%`]),
    );
  }
  if (f.text !== undefined && f.text !== "") {
    // As the data's JSON spells it, so quotes and newlines match too.
    where.push("data LIKE ? ESCAPE '\\'");
    params.push(`%${likeText(JSON.stringify(f.text).slice(1, -1))}%`);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const count = db
    .prepare(`SELECT COUNT(*) AS n FROM events ${clause}`)
    .get(...params);
  const rows = db
    .prepare(
      `SELECT ${COLUMNS} FROM events ${clause} ORDER BY seq ${last ? "DESC" : "ASC"} LIMIT ?`,
    )
    .all(...params, limit);
  if (last) rows.reverse();
  const top = db.prepare("SELECT MAX(seq) AS n FROM events").get();
  return {
    events: rows.map(toEvent),
    matched: Number(count?.n ?? 0),
    latest: Number(top?.n ?? 0),
  };
}

/** `text` for a LIKE pattern that escapes with a backslash: its wildcards literal. */
function likeText(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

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
