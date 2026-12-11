import { useEffect, useState } from 'preact/hooks';
import { LIVE, branchOf, type Agent, type ProgramEvent } from '@ap/shared';
import { api, type View } from './program.ts';

/**
 * What an agent is doing now, as far as anything here can tell. Two sources
 * answer it. The transcript, Claude Code's own record of a local session, says
 * what the agent last did in its own session: the tool it last called, or the
 * last thing it said. The event log says what it last did on the platform: a
 * message, a push, a spawn. The newer of the two is the answer, labeled with
 * where it came from, so a cloud agent, whose transcript lives at claude.ai,
 * still gets an honest line.
 */
export interface Doing {
  /** "running", "ran", "said", or a platform verb: "sent", "pushed"… */
  verb: string;
  /** The tool, for a tool call: Bash, Edit, program.send. */
  tool?: string;
  text: string;
  ts: string;
  source: 'transcript' | 'platform';
  /** A tool call with no result yet: still running. */
  running: boolean;
}

type Entry =
  | { kind: 'user'; ts: string; text: string; from: string }
  | { kind: 'assistant'; ts: string; text: string }
  | { kind: 'tool'; ts: string; name: string; input: string; result: string | null; isError: boolean };

/**
 * The state of an agent's transcript as fetched: read, absent here, or not
 * fetched yet.
 */
export type TranscriptState = { status: 'read'; entries: Entry[] } | { status: 'absent' } | { status: 'loading' };

const firstLine = (s: string) => s.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
const sentence = (s: string) => {
  const line = firstLine(s);
  const m = line.match(/^(.{20,}?[.!?])\s/);
  return m ? m[1]! : line;
};

/**
 * A tool call as the owner would say it: the tool's name, and what it was for,
 * from its description if it has one, else its file, pattern, command or
 * message.
 */
/**
 * An absolute path as the owner needs it: its last few parts. The rest is the
 * agent's own folder, the same on every line.
 */
function shortPath(s: string): string {
  if (!/^\/[^\s]+$/.test(s)) return s;
  const parts = s.split('/').filter(Boolean);
  return parts.length > 3 ? `…/${parts.slice(-3).join('/')}` : s;
}

export function toolCall(name: string, input: string): { tool: string; what: string } {
  const tool = name.replace(/^mcp__program__/, 'program.').replace(/^mcp__[^_]+__/, '');
  let args: Record<string, unknown> = {};
  try { args = JSON.parse(input) as Record<string, unknown>; } catch { /* a truncated input */ }
  const pick = (k: string) => (typeof args[k] === 'string' ? (args[k] as string) : null);
  const what = pick('description') ?? pick('file_path') ?? pick('path') ?? pick('pattern') ?? pick('url')
    ?? (pick('command') ? firstLine(pick('command')!) : null) ?? pick('to') ?? pick('condition') ?? pick('text');
  return { tool, what: what ? shortPath(firstLine(what)) : '' };
}

export function fromTranscript(entries: Entry[]): Doing | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]!;
    if (e.kind === 'tool') {
      const running = e.result === null && i === entries.length - 1;
      const call = toolCall(e.name, e.input);
      return { verb: running ? 'running' : 'ran', tool: call.tool, text: call.what, ts: e.ts, source: 'transcript', running };
    }
    if (e.kind === 'assistant' && e.text.trim()) return { verb: 'said', text: sentence(e.text), ts: e.ts, source: 'transcript', running: false };
  }
  return null;
}

/** The last thing the agent did on the platform, from the event log. */
export function fromPlatform(events: ProgramEvent[], a: Agent): Doing | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.type === 'message.sent' && e.actor === a.id) return { verb: `told ${e.data.to.join(', ')}`, text: sentence(e.data.text), ts: e.ts, source: 'platform', running: false };
    if (e.type === 'repo.updated' && e.data.pusher === a.name) return { verb: 'pushed', text: `${e.data.repo}:${branchOf(e.data.ref)}${e.data.subject ? ` · ${e.data.subject}` : ''}`, ts: e.ts, source: 'platform', running: false };
    if (e.type === 'agent.spawned' && e.actor === a.id) return { verb: 'started', text: `${e.data.agent.name}, ${e.data.agent.role === 'worker' ? 'a worker' : 'a project lead'}`, ts: e.ts, source: 'platform', running: false };
    if (e.type === 'project.created' && e.actor === a.id) return { verb: 'proposed', text: `the project ${e.data.project.name}`, ts: e.ts, source: 'platform', running: false };
    if (e.type === 'goal.set' && e.actor === a.id) return { verb: 'set a goal', text: sentence(e.data.condition), ts: e.ts, source: 'platform', running: false };
  }
  return null;
}

// One cache for the page, so Home and the org chart share their fetches.
const cache = new Map<string, { at: number; state: TranscriptState }>();
const inflight = new Set<string>();
/** A live agent's transcript is read again at most this often. */
const FRESH_MS = 15_000;

async function load(name: string): Promise<void> {
  if (inflight.has(name)) return;
  inflight.add(name);
  try {
    const r = await api(`/api/transcript/${encodeURIComponent(name)}`);
    const entries = r.ok ? ((await r.json()) as Entry[]) : [];
    cache.set(name, { at: Date.now(), state: entries.length ? { status: 'read', entries } : { status: 'absent' } });
  } catch {
    cache.set(name, { at: Date.now(), state: { status: 'absent' } });
  } finally {
    inflight.delete(name);
  }
}

/**
 * The transcripts of these agents, read once each and, while an agent is live,
 * again every fifteen seconds. Cloud and scripted agents have none here, so
 * they are never fetched.
 */
export function useTranscripts(agents: Agent[]): Map<string, TranscriptState> {
  const [, tick] = useState(0);
  const local = agents.filter((a) => a.backend !== 'cloud' && a.backend !== 'scripted' && a.sessionId);
  const key = local.map((a) => `${a.name}:${a.state}`).join(',');
  useEffect(() => {
    let alive = true;
    const run = async () => {
      const due = local.filter((a) => {
        const c = cache.get(a.name);
        return !c || (LIVE.has(a.state) && Date.now() - c.at > FRESH_MS);
      });
      if (!due.length) return;
      await Promise.all(due.map((a) => load(a.name)));
      if (alive) tick((n) => n + 1);
    };
    void run();
    const t = setInterval(run, FRESH_MS);
    return () => { alive = false; clearInterval(t); };
  }, [key]);
  const out = new Map<string, TranscriptState>();
  for (const a of agents) {
    if (a.backend === 'cloud' || a.backend === 'scripted' || !a.sessionId) out.set(a.name, { status: 'absent' });
    else out.set(a.name, cache.get(a.name)?.state ?? { status: 'loading' });
  }
  return out;
}

/**
 * A transcript as of the page's clock. A live program's transcript can't run
 * ahead of it, but a recorded run replayed in time reads the transcript as it
 * ended, so entries past the replay's position are cut.
 */
export function asOf(t: TranscriptState | undefined, clock: { live: boolean; now: number }): TranscriptState | undefined {
  if (!t || t.status !== 'read' || clock.live) return t;
  const until = new Date(clock.now).toISOString();
  const entries = t.entries.filter((e) => !e.ts || e.ts <= until);
  return entries.length ? { status: 'read', entries } : { status: 'absent' };
}

/** The newer of the transcript's answer and the platform's. */
export function doingOf(v: View, a: Agent, t: TranscriptState | undefined): Doing | null {
  const fromT = t?.status === 'read' ? fromTranscript(t.entries) : null;
  const fromP = fromPlatform(v.events, a);
  if (!fromT) return fromP;
  if (!fromP) return fromT;
  return fromT.ts >= fromP.ts ? fromT : fromP;
}

/** A working agent whose newest activity is older than this reads as quiet. */
export const QUIET_MS = 10 * 60_000;
