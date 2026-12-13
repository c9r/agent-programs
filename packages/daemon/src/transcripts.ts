import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  type Stats,
} from "node:fs";
import {
  appendFile,
  copyFile,
  link,
  open,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import type { Agent, TranscriptRef } from "@ap/shared";
import { field, isRecord, parseJson, stringField } from "./json.ts";

/** Where Claude Code files its sessions' transcripts, by working directory. */
export const CLAUDE_PROJECTS = join(homedir(), ".claude", "projects");

/** Claude Code's folder name for a working directory: every character but a letter or digit becomes a dash. */
export function projectFolder(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/g, "-");
}

/** Where the platform keeps an agent's transcripts, in the program's folder: one file per session, named by its id. */
export function keptTranscripts(root: string, agent: string): string {
  return join(root, "transcripts", agent);
}

/** A message's text, with a mark for each part that isn't text. */
function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((c: unknown) => {
      if (typeof c === "string") return c;
      const type = field(c, "type");
      if (type === "text") return stringField(c, "text") ?? "";
      return `[${typeof type === "string" ? type : "part"}]`;
    })
    .join("\n");
}

/**
 * A prompt that entered a session, as its transcript records it: what the
 * owner typed into it, over Remote Control or `claude attach`, or what the
 * program-mod submitted from the agent's inbox. `sentAt` is when it was sent,
 * by the session's clock: Claude Code's `sentAtMs` where it records one, and
 * otherwise the entry's time, which for a prompt taken into a running turn is
 * when it was queued.
 */
export interface Prompt {
  by: "owner" | "platform";
  text: string;
  uuid: string;
  ts: string;
  sentAt: string;
}

/**
 * The prompt a transcript entry records, if it records one. A prompt that
 * starts a turn is a user entry; one that enters a running turn is an
 * attachment, `queued_command`, written as the turn takes it in. The owner's
 * are marked as coming from a person (`human`) or through the bridge Remote
 * Control uses (`bridge`); the program-mod's as that plugin's, with the text
 * it submitted. Not the session's opening prompt, the brief the platform
 * passed it, which the log has already; not tool results, hook text or
 * compaction summaries.
 */
export function promptOf(d: unknown, brief: string): Prompt | null {
  if (!isRecord(d) || d.isSidechain === true) return null;
  const uuid = d.uuid;
  if (typeof uuid !== "string") return null;
  let origin: unknown;
  let text: string;
  if (d.type === "user") {
    if (
      d.isMeta === true ||
      d.isCompactSummary === true ||
      d.isVisibleInTranscriptOnly === true
    )
      return null;
    const content = field(d.message, "content");
    if (
      Array.isArray(content) &&
      content.some((c: unknown) => field(c, "type") === "tool_result")
    )
      return null;
    origin = d.origin;
    text = stringField(d.pluginPrompt, "text") ?? textOf(content);
  } else if (
    d.type === "attachment" &&
    field(d.attachment, "type") === "queued_command"
  ) {
    origin = field(d.attachment, "origin");
    text = textOf(field(d.attachment, "prompt"));
  } else {
    return null;
  }
  const kind = field(origin, "kind");
  const by =
    kind === "human" || kind === "bridge"
      ? "owner"
      : kind === "plugin" && field(origin, "name") === "program-mod"
        ? "platform"
        : null;
  text = text.trim();
  if (by === null || text === "" || (by === "owner" && text === brief.trim()))
    return null;
  const ts = timestampOf(d);
  const sentAt =
    typeof d.sentAtMs === "number" ? new Date(d.sentAtMs).toISOString() : ts;
  return { by, text, uuid, ts, sentAt };
}

/** A transcript entry's time, an ISO string as Claude Code records it; '' where it records none. */
function timestampOf(d: Record<string, unknown>): string {
  const t = d.timestamp;
  if (typeof t === "string") return t;
  return t === undefined || t === null ? "" : JSON.stringify(t);
}

/** What the owner typed, if a transcript entry is something the owner typed straight into the session. */
export function typedByOwner(d: unknown, brief: string): string | null {
  const p = promptOf(d, brief);
  return p?.by === "owner" ? p.text : null;
}

/**
 * The text of a model's response on the session's main thread, '' for one
 * with no text (only thinking or tool calls); null for any other entry: a
 * subagent's, an API error, or an answer Claude Code made up in the model's
 * place (`<synthetic>`), which carries no request id.
 */
export function responseOf(d: unknown): string | null {
  if (
    !isRecord(d) ||
    d.type !== "assistant" ||
    d.isSidechain === true ||
    d.isApiErrorMessage === true ||
    typeof d.uuid !== "string"
  )
    return null;
  if (
    typeof d.requestId !== "string" ||
    field(d.message, "model") === "<synthetic>"
  )
    return null;
  const content = field(d.message, "content");
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((c: unknown) => {
      const text =
        field(c, "type") === "text" ? stringField(c, "text") : undefined;
      return text === undefined ? [] : [text];
    })
    .join("\n\n")
    .trim();
}

/** What the keeper reports, as the runner reports it to the platform. */
export interface TranscriptReports {
  /** A session's transcript is kept at `path`, relative to the program's folder: once for each. */
  kept(agent: Agent, sessionId: string, path: string): void;
  /** An entry the owner typed into an agent's session, as it is first read, and when the owner sent it. */
  typed(agent: Agent, text: string, at: TranscriptRef, sentAt: string): void;
  /**
   * What the program lead's model wrote in its session, where the owner reads
   * it over Remote Control: each response with text, as it is first read.
   */
  said?(agent: Agent, text: string, at: TranscriptRef): void;
  /** Prompts that entered a session, and the first response its model made with them in its context. */
  seen?(agent: Agent, prompts: Prompt[], reply: TranscriptRef): void;
}

/**
 * What the keeper remembers between passes, in `transcripts/.ledger.json`:
 * whether it keeps by hard link or by copy; how far it has read each linked
 * session's transcript; the prompts in each that no response has followed
 * yet; and the version of the reading, so a reading that learns to find more
 * reads every kept transcript again, once.
 */
interface Ledger {
  mode: "link" | "copy";
  read: Record<string, number>;
  pending?: Record<string, Prompt[]>;
  version?: number;
}

/**
 * The reading's version. 2 finds prompts taken into a running turn, the
 * program-mod's prompts and the responses that follow them, and the lead's
 * text.
 */
const READING = 2;

/** Whether a value read from the ledger's file is a ledger the keeper wrote. */
function isLedger(value: unknown): value is Ledger {
  return (
    isRecord(value) &&
    (value.mode === "link" || value.mode === "copy") &&
    isRecord(value.read) &&
    (value.pending === undefined || isRecord(value.pending)) &&
    (value.version === undefined || typeof value.version === "number")
  );
}

function sameFile(a: Stats, b: Stats): boolean {
  return a.ino === b.ino && a.dev === b.dev;
}

/**
 * Agents' transcripts, kept with the program for as long as the program is.
 *
 * Claude Code files a session's transcript under its working directory, in
 * `~/.claude/projects`, and deletes transcripts older than its cleanup period
 * (30 days unless the owner's settings say otherwise) whenever any session on
 * the machine starts. A program runs for months, and its evaluation reads what
 * its agents did, so the platform keeps each local session's transcript in the
 * program's folder: `transcripts/<agent>/<sessionId>.jsonl`, with the session's
 * own folder of subagent transcripts beside it. Agent names are unique in a
 * program for good, and the log's `agent.session` events name every session an
 * agent had.
 *
 * It keeps them by hard link: the same file under a second name, which costs
 * no disk while Claude Code's copy exists, is current to the moment, and
 * outlives Claude Code deleting its own. A transcript only grows, so a file
 * that turns out to be a different one under the same name was replaced, and
 * what was kept is set aside rather than lost. Where a link can't be made, as
 * across volumes, it copies instead, appending what each transcript gained up
 * to its last complete line.
 *
 * Each pass also reads what each session's transcript gained for what reaches
 * the platform no other way: what the owner typed into it, what the program
 * lead wrote back where the owner reads it, and whether the model was given
 * each prompt that entered the session, which is so only once it responds.
 */
export class Transcripts {
  private readonly root: string;
  private readonly projects: string;
  private readonly reports: TranscriptReports;
  private readonly ledgerFile: string;
  private readonly ledger: Ledger;
  private running: Promise<void> | null = null;
  private queued: Promise<void> | null = null;

  constructor(
    root: string,
    reports: TranscriptReports,
    opts: { projects?: string; links?: boolean } = {},
  ) {
    this.root = root;
    this.projects = opts.projects ?? CLAUDE_PROJECTS;
    this.reports = reports;
    this.ledgerFile = join(root, "transcripts", ".ledger.json");
    let kept: Ledger | null = null;
    try {
      const value = parseJson(readFileSync(this.ledgerFile, "utf8"));
      if (isLedger(value)) kept = value;
    } catch {
      /* the first pass */
    }
    this.ledger = kept ?? {
      mode: opts.links === false ? "copy" : "link",
      read: {},
      version: READING,
    };
    // Transcripts an earlier reading read are read again from their start,
    // once: the log records each entry once, however often it's read.
    this.reread = (this.ledger.version ?? 1) < READING;
    if (this.reread) {
      this.ledger.read = {};
      this.ledger.pending = {};
    }
    this.ledger.version = READING;
  }

  /** Whether the next pass reads every kept transcript again from its start. */
  private reread: boolean;

  /**
   * Keeps what each agent's transcripts gained since the last pass. One pass
   * runs at a time. A call while one runs gets the pass after it, since the
   * running one may have started before what the caller wants kept was
   * written; calls meanwhile share that next pass.
   */
  keep(agents: Agent[]): Promise<void> {
    if (!this.running) {
      this.running = this.pass(agents).finally(() => (this.running = null));
      return this.running;
    }
    this.queued ??= this.running.then(() => {
      this.queued = null;
      return this.keep(agents);
    });
    return this.queued;
  }

  /**
   * The folders Claude Code files an agent's sessions in: its clone's, and
   * each worktree's under the clone's `.claude/worktrees`, where a session
   * that enters one is filed. Matched exactly, so `lead` never takes
   * `lead-program`'s.
   */
  private folders(agent: Agent, listing: string[]): string[] {
    const cwd = join(this.root, "agents", agent.name, "program");
    const names = new Set([projectFolder(cwd)]);
    // Resolved through the agent's folder, which outlives a clone the platform
    // reclaimed.
    try {
      names.add(
        projectFolder(
          join(realpathSync(join(this.root, "agents", agent.name)), "program"),
        ),
      );
    } catch {
      /* no folder yet */
    }
    return listing.filter((d) =>
      [...names].some(
        (n) => d === n || d.startsWith(`${n}--claude-worktrees-`),
      ),
    );
  }

  private async pass(agents: Agent[]): Promise<void> {
    if (!existsSync(this.projects)) return;
    const listing = await readdir(this.projects);
    for (const agent of agents) {
      // A cloud session's transcript is at claude.ai.
      if (agent.backend === "cloud") continue;
      const into = keptTranscripts(this.root, agent.name);
      const sessions: Array<{ file: string; mtime: number }> = [];
      for (const folder of this.folders(agent, listing)) {
        const dir = join(this.projects, folder);
        const entries = await readdir(dir, { withFileTypes: true }).catch(
          () => [],
        );
        const files = new Set(
          entries
            .filter((e) => e.isFile() && e.name.endsWith(".jsonl"))
            .map((e) => e.name),
        );
        for (const f of files) {
          const s = await stat(join(dir, f)).catch(() => null);
          if (s) sessions.push({ file: join(dir, f), mtime: s.mtimeMs });
        }
        // A session's own folder: its subagents' transcripts and the like.
        for (const e of entries)
          if (e.isDirectory() && files.has(`${e.name}.jsonl`))
            await this.keepTree(join(dir, e.name), join(into, e.name));
      }
      // Oldest first, so an entry a resumed session repeats is found where it
      // was first written.
      sessions.sort((a, b) => a.mtime - b.mtime);
      for (const s of sessions) {
        const sessionId = basename(s.file, ".jsonl");
        const dst = join(into, `${sessionId}.jsonl`);
        const rel = `${agent.name}/${sessionId}.jsonl`;
        await this.keepFile(s.file, dst, rel, (line) =>
          this.read(agent, sessionId, rel, line),
        );
        if (existsSync(dst))
          this.reports.kept(agent, sessionId, relative(this.root, dst));
      }
    }
    this.reread = false;
    mkdirSync(dirname(this.ledgerFile), { recursive: true });
    await writeFile(this.ledgerFile, JSON.stringify(this.ledger));
  }

  /**
   * Reads one line a session's transcript gained: a prompt that entered the
   * session, which waits for the model's next response; or that response.
   * The program lead's responses are read for their text, which the owner
   * reads; any other session's only while a prompt waits on one. A line that
   * can be neither isn't parsed.
   */
  private read(
    agent: Agent,
    sessionId: string,
    rel: string,
    line: string,
  ): void {
    const waiting = this.ledger.pending?.[rel];
    const prompt =
      line.includes('"kind":"human"') ||
      line.includes('"kind":"bridge"') ||
      line.includes('"name":"program-mod"');
    const response =
      line.includes('"type":"assistant"') &&
      (agent.backend === "lead" || (waiting?.length ?? 0) > 0);
    if (!prompt && !response) return;
    const d = parseJson(line);
    if (d === undefined) return;
    const p = prompt ? promptOf(d, agent.brief) : null;
    if (p) {
      if (p.by === "owner")
        this.reports.typed(
          agent,
          p.text,
          { sessionId, uuid: p.uuid, ts: p.ts },
          p.sentAt,
        );
      ((this.ledger.pending ??= {})[rel] ??= []).push(p);
      return;
    }
    const text = responseOf(d);
    // A response is an entry with a uuid, as responseOf checked.
    if (text === null || !isRecord(d) || typeof d.uuid !== "string") return;
    const at: TranscriptRef = { sessionId, uuid: d.uuid, ts: timestampOf(d) };
    if (waiting !== undefined && waiting.length > 0) {
      this.reports.seen?.(agent, waiting, at);
      delete this.ledger.pending![rel];
    }
    if (text && agent.backend === "lead") this.reports.said?.(agent, text, at);
  }

  /** Keeps every file under a session's folder. */
  private async keepTree(from: string, into: string): Promise<void> {
    for (const e of await readdir(from, { withFileTypes: true }).catch(
      () => [],
    )) {
      const src = join(from, e.name),
        dst = join(into, e.name);
      if (e.isDirectory()) await this.keepTree(src, dst);
      else if (e.isFile()) await this.keepFile(src, dst, null);
    }
  }

  /** Makes `dst` a second name for `src`; false where links can't be made, from then on. */
  private async link(src: string, dst: string): Promise<boolean> {
    mkdirSync(dirname(dst), { recursive: true });
    try {
      await link(src, dst);
      return true;
    } catch (err) {
      const code = stringField(err, "code");
      if (
        code === undefined ||
        !["EXDEV", "EPERM", "ENOTSUP", "EOPNOTSUPP", "EMLINK"].includes(code)
      )
        throw err;
      this.ledger.mode = "copy";
      return false;
    }
  }

  /**
   * Keeps one file. A transcript, `.jsonl`, whose kept copy isn't `src`'s own
   * file and doesn't fit its start was replaced or rewritten: the copy is set
   * aside under a name of its own and `src` kept anew. Any other file is kept
   * as it last stood. `rel` names a session's transcript, read for `each`
   * line it gains; null for anything else.
   */
  private async keepFile(
    src: string,
    dst: string,
    rel: string | null,
    each?: (line: string) => void,
  ): Promise<void> {
    const s = await stat(src).catch(() => null);
    if (!s) return;
    let d = await stat(dst).catch(() => null);
    const lines = src.endsWith(".jsonl");
    let linked = d !== null && sameFile(s, d);
    if (!linked && this.ledger.mode === "link") {
      if (d) {
        if (lines) await rename(dst, aside(dst));
        else await rm(dst, { force: true });
        if (rel !== null) delete this.ledger.read[rel];
        d = null;
      }
      linked = await this.link(src, dst);
    }
    if (linked) {
      if (rel === null) return;
      let from = this.ledger.read[rel] ?? 0;
      if (s.size < from) from = 0;
      this.ledger.read[rel] = await readLines(src, from, s.size, null, each);
      return;
    }
    // By copy.
    mkdirSync(dirname(dst), { recursive: true });
    if (!lines) {
      if (!d || d.size !== s.size || d.mtimeMs < s.mtimeMs)
        await copyFile(src, dst);
      return;
    }
    let at = d?.size ?? 0;
    if (s.size < at) {
      await rename(dst, aside(dst));
      at = 0;
    }
    // What was copied before, read again once when the reading changed.
    if (this.reread && at > 0 && each) await readLines(dst, 0, at, null, each);
    await readLines(src, at, s.size, dst, each);
  }
}

/** A name to set a replaced file's kept copy aside under. */
function aside(path: string): string {
  return `${path}.${new Date().toISOString().replace(/[:.]/g, "-")}`;
}

/**
 * Reads `src` from byte `from` up to its last complete line before `size`,
 * appending what it read to `appendTo` when given and handing each line to
 * `each`. Returns where it stopped: a line still being written waits for the
 * next pass.
 */
async function readLines(
  src: string,
  from: number,
  size: number,
  appendTo: string | null,
  each?: (line: string) => void,
): Promise<number> {
  if (from >= size || (appendTo === null && !each))
    return Math.max(from, appendTo !== null ? from : size);
  const fh = await open(src, "r");
  let at = from;
  try {
    let chunk = 8 << 20;
    while (at < size) {
      const want = Math.min(chunk, size - at);
      const buf = Buffer.alloc(want);
      const { bytesRead } = await fh.read(buf, 0, want, at);
      const nl = buf.subarray(0, bytesRead).lastIndexOf(0x0a);
      if (nl < 0) {
        // A line longer than the chunk: read more of it, unless it is still
        // being written.
        if (at + bytesRead >= size) break;
        chunk *= 2;
        continue;
      }
      const whole = buf.subarray(0, nl + 1);
      if (appendTo !== null) await appendFile(appendTo, whole);
      at += whole.length;
      if (each)
        for (const line of whole.toString("utf8").split("\n"))
          if (line) each(line);
    }
  } finally {
    await fh.close();
  }
  return at;
}
