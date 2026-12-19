// Reading the record: the program's event log and its agents' kept session
// transcripts, as text an agent reads and cites. Every agent may read all of
// both. The record is the program's, and an evaluator above all has to read
// what was said and done, not only what was committed.
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import { createInterface } from "node:readline";
import { basename, join } from "node:path";
import type { ProgramState } from "@ap/shared";
import { Refusal, type LogQuery, type TranscriptQuery } from "@ap/mcp";
import type { Store } from "./store.ts";

/** The platform's bookkeeping, left out of a read that doesn't name its type. */
const BOOKKEEPING = ["usage.metered", "inbox.delivered", "inbox.seen"];
/** Where a long text is cut in a log read that doesn't ask for it whole. */
const LOG_CLIP = 1500;
const LOG_LIMIT = 100;
const LOG_MAX = 500;

/**
 * Events from the log matching `q`, one per line: its number, time, who
 * caused it, its type, and its data with agents' ids given as their names.
 */
export function readLog(
  store: Pick<Store, "select">,
  state: ProgramState,
  q: LogQuery,
): string {
  const agents = Object.values(state.agents);
  const names = new Map<string, string>(agents.map((a) => [a.id, a.name]));
  const name = (v: string) => names.get(v) ?? v;
  let involving: string[] | undefined;
  if (q.agent !== undefined) {
    const a = agents.find((x) => x.name === q.agent);
    if (!a && q.agent !== "owner")
      throw new Refusal(`No agent is named ${q.agent}.`);
    involving = a ? [a.id, a.name] : ["owner"];
  }
  const limit = Math.min(Math.max(q.limit ?? LOG_LIMIT, 1), LOG_MAX);
  const { events, matched, latest } = store.select(
    {
      after: q.after,
      before: q.before,
      since: q.since === undefined ? undefined : time(q.since, "since"),
      until: q.until === undefined ? undefined : time(q.until, "until"),
      types: q.types?.filter((t) => t !== ""),
      exclude: BOOKKEEPING,
      involving,
      text: q.text,
    },
    limit,
    q.last === true,
  );
  const lines = events.map((e) => {
    const data = withNames(e.data, name);
    return `#${e.seq} ${e.ts.slice(0, 19)}Z ${name(e.actor)} ${e.type} ${JSON.stringify(q.full === true ? data : clipped(data, e.seq))}`;
  });
  const head =
    matched === 0
      ? `No events match (the log runs to #${latest}).`
      : `${events.length} of ${matched} matching events (the log runs to #${latest}).`;
  const more =
    events.length < matched
      ? q.last === true
        ? `\nEarlier matches: before=${events[0]!.seq}.`
        : `\nLater matches: after=${events.at(-1)!.seq}.`
      : "";
  return [head + more, ...lines].join("\n");
}

/** A time as the log writes them, so SQLite compares them as text. */
function time(value: string, what: string): string {
  const t = Date.parse(value);
  if (Number.isNaN(t)) throw new Refusal(`\`${what}\` isn't a time: ${value}`);
  return new Date(t).toISOString();
}

/** `data` with every string that is an agent's id given as its name. */
function withNames(data: unknown, name: (v: string) => string): unknown {
  if (typeof data === "string") return name(data);
  if (Array.isArray(data)) return data.map((v) => withNames(v, name));
  if (data !== null && typeof data === "object")
    return Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, withNames(v, name)]),
    );
  return data;
}

function clipped(data: unknown, seq: number): unknown {
  if (typeof data === "string")
    return data.length > LOG_CLIP
      ? `${data.slice(0, LOG_CLIP)} [… ${data.length - LOG_CLIP} more; full=true with after=${seq - 1} and limit=1 reads it whole]`
      : data;
  if (Array.isArray(data)) return data.map((v) => clipped(v, seq));
  if (data !== null && typeof data === "object")
    return Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, clipped(v, seq)]),
    );
  return data;
}

/** How many lines one transcript read shows at most, and how much text. */
const RANGE_LINES = 300;
const RANGE_CHARS = 100_000;
const SEARCH_HITS = 100;

/**
 * An agent's kept transcripts, read: its sessions, a range of one session's
 * lines, or the lines that contain some text. `dir` is where the platform
 * keeps the agent's transcripts, one `<sessionId>.jsonl` per session.
 *
 * A long session's transcript runs to hundreds of megabytes, and the daemon
 * serves every agent from one process, so a session is read as a stream, line
 * by line, giving way to other work between chunks, and a range stops reading
 * once it has its lines, counting the rest by their newlines alone.
 */
export async function readTranscript(
  dir: string,
  q: TranscriptQuery,
): Promise<string> {
  const sessions = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".jsonl"))
        .map((f) => ({ id: basename(f, ".jsonl"), path: join(dir, f) }))
        .map((s) => ({ ...s, stat: statSync(s.path) }))
        .sort((a, b) => a.stat.mtimeMs - b.stat.mtimeMs)
    : [];
  if (!sessions.length)
    throw new Refusal(
      `No transcripts are kept for ${q.agent}: it has had no session on the owner's machine yet, or only cloud sessions, whose transcripts aren't kept.`,
    );
  if (q.session === undefined && q.from === undefined && q.search === undefined)
    return listSessions(q.agent, sessions);
  const session =
    q.session === undefined
      ? sessions.at(-1)!
      : pickSession(q.agent, q.session, sessions);
  const cite = `${q.agent}/${session.id}`;
  if (q.search !== undefined) return search(session.path, cite, q.search);

  const clip = q.full === true ? Infinity : undefined;
  const from = Math.max(q.from ?? 1, 1);
  const to = Math.max(
    Math.min(q.to ?? from + 99, from + RANGE_LINES - 1),
    from,
  );
  const out: string[] = [];
  let size = 0;
  let end = from - 1;
  let n = 0;
  let full = false;
  const stream = createReadStream(session.path, { encoding: "utf8" });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of lines) {
    n++;
    if (n < from) continue;
    if (n > to || full) break;
    let block = entryParts(line, clip)
      .map((p) => `${n} ${p.at} ${p.kind}\n${p.text}`)
      .join("\n");
    if (size > 0 && size + block.length > RANGE_CHARS) {
      full = true;
      break;
    }
    if (block.length > RANGE_CHARS)
      block = `${block.slice(0, RANGE_CHARS)} [… ${block.length - RANGE_CHARS} more of line ${n}]`;
    if (block) out.push(block);
    size += block.length;
    end = n;
  }
  lines.close();
  stream.destroy();
  const total = await lineCount(session.path);
  if (from > total) throw new Refusal(`${cite} has ${total} lines.`);
  const head = `${cite}, lines ${from}–${end} of ${total}${end < total ? `; next: from=${end + 1}` : ""}. Lines with nothing shown are the session's bookkeeping, thinking or subagents' work.`;
  return [head, ...out].join("\n\n");
}

/** The lines of a session whose text contains `text`, ignoring case. */
async function search(
  path: string,
  cite: string,
  text: string,
): Promise<string> {
  const needle = text.toLowerCase();
  if (needle === "") throw new Refusal("`search` is empty.");
  // A line can contain the text only if its JSON does, unless JSON escapes a
  // character of it: then every line is parsed.
  const escaped = /["\\\u0000-\u001f]/.test(needle);
  const hits: string[] = [];
  let count = 0;
  let n = 0;
  const lines = createInterface({
    input: createReadStream(path, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });
  for await (const line of lines) {
    n++;
    if (!escaped && !line.toLowerCase().includes(needle)) continue;
    for (const part of entryParts(line, Infinity)) {
      const at = part.text.toLowerCase().indexOf(needle);
      if (at < 0) continue;
      count++;
      if (hits.length < SEARCH_HITS) {
        const start = Math.max(0, at - 100);
        const snippet = part.text
          .slice(start, at + needle.length + 100)
          .replace(/\s+/g, " ");
        hits.push(
          `${n} ${part.at} ${part.kind} ${start > 0 ? "…" : ""}${snippet}…`,
        );
      }
      break;
    }
  }
  return [
    count === 0
      ? `No line of ${cite} (${n} lines) contains that.`
      : `${count} lines of ${cite} (${n} lines) contain it${count > hits.length ? `; the first ${hits.length}` : ""}. Read one with from and to.`,
    ...hits,
  ].join("\n");
}

/** How many lines a file has, counting a last line without its newline. */
async function lineCount(path: string): Promise<number> {
  let count = 0;
  let last = 10;
  for await (const chunk of createReadStream(path)) {
    const buf = chunk as Buffer; // A stream opened without an encoding yields Buffers.
    for (let i = buf.indexOf(10); i >= 0; i = buf.indexOf(10, i + 1)) count++;
    if (buf.length) last = buf[buf.length - 1]!;
  }
  return last === 10 ? count : count + 1;
}

/**
 * Each session with its size and the times of its first and last entries,
 * read from its head and tail alone, so listing an agent with many long
 * sessions reads kilobytes rather than gigabytes.
 */
async function listSessions(
  agent: string,
  sessions: Array<{ id: string; path: string; stat: { size: number } }>,
): Promise<string> {
  const rows: string[] = [];
  for (const s of sessions) {
    const handle = await open(s.path, "r");
    try {
      const span = Math.min(EDGE, s.stat.size);
      const head = Buffer.alloc(span);
      await handle.read(head, 0, span, 0);
      const tail = Buffer.alloc(span);
      await handle.read(tail, 0, span, s.stat.size - span);
      const first = /"timestamp":"([^"]+)"/.exec(head.toString("utf8"))?.[1];
      const times = [
        ...tail.toString("utf8").matchAll(/"timestamp":"([^"]+)"/g),
      ];
      const latest = times.at(-1)?.[1];
      const when =
        first !== undefined && latest !== undefined
          ? `${first.slice(0, 19)}Z to ${latest.slice(0, 19)}Z`
          : "no times";
      rows.push(`${s.id}: ${Math.round(s.stat.size / 1024)} KB, ${when}`);
    } finally {
      await handle.close();
    }
  }
  return [
    `${agent}'s sessions, oldest first. Read one with session and from, or search it:`,
    ...rows,
  ].join("\n");
}

/** How much of a session's head and tail the listing reads for its times. */
const EDGE = 256 * 1024;

function pickSession<T extends { id: string }>(
  agent: string,
  prefix: string,
  sessions: T[],
): T {
  const found = sessions.filter((s) => s.id.startsWith(prefix));
  if (found.length === 1) return found[0]!;
  throw new Refusal(
    found.length === 0
      ? `${agent} has no session ${prefix}.`
      : `${prefix} names ${found.length} of ${agent}'s sessions; give more of the id.`,
  );
}

/**
 * The credentials a session can print without meaning to, which no reader of
 * its transcript needs: the platform's own, GitHub's and githost's, Claude's,
 * Cloudflare's and AWS's keys, signed tokens, an Authorization header's value,
 * and a password in an address.
 */
const CREDENTIALS: Array<[RegExp, string]> = [
  [
    /\b(gh[a-z]_|github_pat_|ap[a-z]_|sk-ant-|sk-|cf[a-z]{1,2}_|AKIA)[A-Za-z0-9_-]{16,}(?:\.\d+)*/g,
    "$1[hidden]",
  ],
  [
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
    "[hidden token]",
  ],
  [/\b(Bearer|Basic)(\s+)[A-Za-z0-9+/_.=-]{20,}/gi, "$1$2[hidden]"],
  [/(:\/\/[^\s/:@"']+:)[^\s/@"'$]+(?=@)/g, "$1[hidden]"],
];

/** `text` with the credentials in it hidden, each kind still named. */
export function hideCredentials(text: string): string {
  return CREDENTIALS.reduce((t, [shape, to]) => t.replace(shape, to), text);
}

/** One part of a transcript entry as a reader sees it. */
export interface EntryPart {
  /** The entry's time, HH:MM:SS. */
  at: string;
  kind: "USER" | "QUEUED" | "COMPACTION" | "ASSISTANT" | "TOOL" | "RESULT";
  text: string;
}

/**
 * What one line of a session's transcript says: what the session was told
 * (`USER`; `QUEUED` when it arrived mid-turn), what the model said, each tool
 * call with its input and each result, cut to `clip` characters (by default
 * 3,000 for text and 600 for tools), with credentials hidden. Thinking, subagents' entries and the
 * session's bookkeeping give nothing.
 */
export function entryParts(line: string, clip?: number): EntryPart[] {
  let entry: unknown;
  try {
    entry = JSON.parse(line);
  } catch {
    return [];
  }
  if (!isObject(entry) || entry.isSidechain === true) return [];
  const at =
    typeof entry.timestamp === "string" ? entry.timestamp.slice(11, 19) : "";
  const cut = (whole: string, n: number) => {
    // Before the cut, which could leave half of one that no longer looks like one.
    const s = hideCredentials(whole);
    const max = clip ?? n;
    return s.length > max ? `${s.slice(0, max)} [… ${s.length - max} more]` : s;
  };
  if (entry.type === "attachment") {
    const a = entry.attachment;
    if (!isObject(a) || a.type !== "queued_command") return [];
    const text = textOf(a.prompt).trim();
    return text ? [{ at, kind: "QUEUED", text: cut(text, 4000) }] : [];
  }
  if (entry.type !== "user" && entry.type !== "assistant") return [];
  const content = isObject(entry.message) ? entry.message.content : undefined;
  const parts: unknown[] =
    typeof content === "string"
      ? [{ type: "text", text: content }]
      : Array.isArray(content)
        ? content
        : [];
  const out: EntryPart[] = [];
  for (const p of parts) {
    if (!isObject(p)) continue;
    if (p.type === "text" && typeof p.text === "string" && p.text.trim()) {
      const kind =
        entry.type === "assistant"
          ? "ASSISTANT"
          : entry.isCompactSummary === true
            ? "COMPACTION"
            : "USER";
      out.push({
        at,
        kind,
        text: cut(p.text.trim(), kind === "ASSISTANT" ? 3000 : 4000),
      });
    } else if (p.type === "tool_use") {
      out.push({
        at,
        kind: "TOOL",
        text: cut(`${String(p.name)} ${JSON.stringify(p.input)}`, 600),
      });
    } else if (p.type === "tool_result") {
      const result = textOf(p.content).replace(/\s+/g, " ").trim();
      out.push({ at, kind: "RESULT", text: cut(result, 600) });
    }
  }
  return out;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((c: unknown) =>
      isObject(c)
        ? c.type === "text" && typeof c.text === "string"
          ? c.text
          : `[${String(c.type)}]`
        : "",
    )
    .join("\n");
}

function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
