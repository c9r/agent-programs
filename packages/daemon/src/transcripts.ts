import { existsSync, mkdirSync, readFileSync, realpathSync, type Stats } from 'node:fs';
import { appendFile, copyFile, link, open, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import type { Agent, TranscriptRef } from '@ap/shared';

/** Where Claude Code files its sessions' transcripts, by working directory. */
export const CLAUDE_PROJECTS = join(homedir(), '.claude', 'projects');

/** Claude Code's folder name for a working directory: every character but a letter or digit becomes a dash. */
export function projectFolder(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/g, '-');
}

/** Where the platform keeps an agent's transcripts, in the program's folder: one file per session, named by its id. */
export function keptTranscripts(root: string, agent: string): string {
  return join(root, 'transcripts', agent);
}

/** A message's text, with a mark for each part that isn't text. */
function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((c: any) => (typeof c === 'string' ? c : c?.type === 'text' ? c.text ?? '' : `[${c?.type ?? 'part'}]`)).join('\n');
}

/**
 * What the owner typed, if a transcript entry is something the owner typed
 * straight into the session, over Remote Control or `claude attach`: a user
 * entry Claude Code marks as coming from a person (`human`) or through the
 * bridge Remote Control uses (`bridge`). Not the session's opening prompt, the
 * brief the platform passed it, which the log has already; not what the
 * program-mod submits, which it marks as a plugin's; and not tool results,
 * hook text or compaction summaries.
 */
export function typedByOwner(d: any, brief: string): string | null {
  if (d?.type !== 'user' || d.isMeta || d.isSidechain || d.isCompactSummary || d.isVisibleInTranscriptOnly) return null;
  const kind = d.origin?.kind;
  if (kind !== 'human' && kind !== 'bridge') return null;
  const content = d.message?.content;
  if (Array.isArray(content) && content.some((c: any) => c?.type === 'tool_result')) return null;
  const text = textOf(content).trim();
  if (!text || text === brief.trim() || typeof d.uuid !== 'string') return null;
  return text;
}

/** What the keeper reports, as the runner reports it to the platform. */
export interface TranscriptReports {
  /** A session's transcript is kept at `path`, relative to the program's folder: once for each. */
  kept(agent: Agent, sessionId: string, path: string): void;
  /** An entry the owner typed into an agent's session, as it is first read. */
  typed(agent: Agent, text: string, at: TranscriptRef): void;
}

/**
 * What the keeper remembers between passes, in `transcripts/.ledger.json`:
 * whether it keeps by hard link or by copy, and how far it has read each
 * linked session's transcript for what the owner typed.
 */
interface Ledger {
  mode: 'link' | 'copy';
  read: Record<string, number>;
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
 * Each pass also reads what each session's transcript gained for what the
 * owner typed into it, which reaches the platform no other way.
 */
export class Transcripts {
  private readonly root: string;
  private readonly projects: string;
  private readonly reports: TranscriptReports;
  private readonly ledgerFile: string;
  private readonly ledger: Ledger;
  private running: Promise<void> | null = null;
  private queued: Promise<void> | null = null;

  constructor(root: string, reports: TranscriptReports, opts: { projects?: string; links?: boolean } = {}) {
    this.root = root;
    this.projects = opts.projects ?? CLAUDE_PROJECTS;
    this.reports = reports;
    this.ledgerFile = join(root, 'transcripts', '.ledger.json');
    let kept: Ledger | null = null;
    try { kept = JSON.parse(readFileSync(this.ledgerFile, 'utf8')); } catch { /* the first pass */ }
    this.ledger = kept ?? { mode: opts.links === false ? 'copy' : 'link', read: {} };
  }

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
    const cwd = join(this.root, 'agents', agent.name, 'program');
    const names = new Set([projectFolder(cwd)]);
    // Resolved through the agent's folder, which outlives a clone the platform
    // reclaimed.
    try { names.add(projectFolder(join(realpathSync(join(this.root, 'agents', agent.name)), 'program'))); } catch { /* no folder yet */ }
    return listing.filter((d) => [...names].some((n) => d === n || d.startsWith(`${n}--claude-worktrees-`)));
  }

  private async pass(agents: Agent[]): Promise<void> {
    if (!existsSync(this.projects)) return;
    const listing = await readdir(this.projects);
    for (const agent of agents) {
      // A cloud session's transcript is at claude.ai.
      if (agent.backend === 'cloud') continue;
      const into = keptTranscripts(this.root, agent.name);
      const sessions: Array<{ file: string; mtime: number }> = [];
      for (const folder of this.folders(agent, listing)) {
        const dir = join(this.projects, folder);
        const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
        const files = new Set(entries.filter((e) => e.isFile() && e.name.endsWith('.jsonl')).map((e) => e.name));
        for (const f of files) {
          const s = await stat(join(dir, f)).catch(() => null);
          if (s) sessions.push({ file: join(dir, f), mtime: s.mtimeMs });
        }
        // A session's own folder: its subagents' transcripts and the like.
        for (const e of entries) if (e.isDirectory() && files.has(`${e.name}.jsonl`)) await this.keepTree(join(dir, e.name), join(into, e.name));
      }
      // Oldest first, so an entry a resumed session repeats is found where it
      // was first written.
      sessions.sort((a, b) => a.mtime - b.mtime);
      for (const s of sessions) {
        const sessionId = basename(s.file, '.jsonl');
        const dst = join(into, `${sessionId}.jsonl`);
        await this.keepFile(s.file, dst, `${agent.name}/${sessionId}.jsonl`, (line) => {
          if (!line.includes('"kind":"human"') && !line.includes('"kind":"bridge"')) return;
          let d: any;
          try { d = JSON.parse(line); } catch { return; }
          const text = typedByOwner(d, agent.brief);
          if (text !== null) this.reports.typed(agent, text, { sessionId, uuid: d.uuid, ts: String(d.timestamp ?? '') });
        });
        if (existsSync(dst)) this.reports.kept(agent, sessionId, relative(this.root, dst));
      }
    }
    mkdirSync(dirname(this.ledgerFile), { recursive: true });
    await writeFile(this.ledgerFile, JSON.stringify(this.ledger));
  }

  /** Keeps every file under a session's folder. */
  private async keepTree(from: string, into: string): Promise<void> {
    for (const e of await readdir(from, { withFileTypes: true }).catch(() => [])) {
      const src = join(from, e.name), dst = join(into, e.name);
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
    } catch (err: any) {
      if (!['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EMLINK'].includes(err?.code)) throw err;
      this.ledger.mode = 'copy';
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
  private async keepFile(src: string, dst: string, rel: string | null, each?: (line: string) => void): Promise<void> {
    const s = await stat(src).catch(() => null);
    if (!s) return;
    let d = await stat(dst).catch(() => null);
    const lines = src.endsWith('.jsonl');
    let linked = !!d && sameFile(s, d!);
    if (!linked && this.ledger.mode === 'link') {
      if (d) {
        if (lines) await rename(dst, aside(dst));
        else await rm(dst, { force: true });
        if (rel) delete this.ledger.read[rel];
        d = null;
      }
      linked = await this.link(src, dst);
    }
    if (linked) {
      if (!rel) return;
      let from = this.ledger.read[rel] ?? 0;
      if (s.size < from) from = 0;
      this.ledger.read[rel] = await readLines(src, from, s.size, null, each);
      return;
    }
    // By copy.
    mkdirSync(dirname(dst), { recursive: true });
    if (!lines) {
      if (!d || d.size !== s.size || d.mtimeMs < s.mtimeMs) await copyFile(src, dst);
      return;
    }
    let at = d?.size ?? 0;
    if (s.size < at) {
      await rename(dst, aside(dst));
      at = 0;
    }
    await readLines(src, at, s.size, dst, each);
  }
}

/** A name to set a replaced file's kept copy aside under. */
function aside(path: string): string {
  return `${path}.${new Date().toISOString().replace(/[:.]/g, '-')}`;
}

/**
 * Reads `src` from byte `from` up to its last complete line before `size`,
 * appending what it read to `appendTo` when given and handing each line to
 * `each`. Returns where it stopped: a line still being written waits for the
 * next pass.
 */
async function readLines(src: string, from: number, size: number, appendTo: string | null, each?: (line: string) => void): Promise<number> {
  if (from >= size || (!appendTo && !each)) return Math.max(from, appendTo ? from : size);
  const fh = await open(src, 'r');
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
      if (appendTo) await appendFile(appendTo, whole);
      at += whole.length;
      if (each) for (const line of whole.toString('utf8').split('\n')) if (line) each(line);
    }
  } finally {
    await fh.close();
  }
  return at;
}
