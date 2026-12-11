import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

/** A process on this machine, as ps reports it. */
export interface Proc {
  pid: number;
  ppid: number;
  /** How long it has run. */
  ageMs: number;
  command: string;
}

/** The owner's processes, and which agent each is known to belong to. */
export interface Snapshot {
  all: Map<number, Proc>;
  /** The processes each agent is known by, by agent name. */
  byAgent: Map<string, number[]>;
}

/**
 * The processes agents' commands start on this machine. An agent can't see or
 * stop a process once the command that started it has ended: the sandbox
 * shows a command only its own. So the platform is the only one able to stop
 * what an agent leaves behind, and it does.
 */
export interface Processes {
  list(): Snapshot;
  /** Ends these processes: TERM, so they can clean up, then KILL what's left. */
  kill(pids: number[]): Promise<void>;
}

/**
 * The trees of an agent's processes that no session of its own holds any
 * more: walking up from each of its processes, a tree is held if the walk
 * meets a Claude Code session, and left behind if it reaches launchd (pid 1)
 * first. A left-behind tree whose top has run for `minAgeMs` or more is
 * returned whole, top first.
 *
 * The top is often a shell, which carries no mark of the agent's because
 * macOS won't show ps the environment of its own protected binaries (sh, zsh,
 * sleep). Such a top is taken only when that explains it, it lives where the
 * system's binaries do, and only when its tree holds no Claude Code session
 * and not the daemon: anything else unmarked at the top, such as the terminal
 * the daemon runs in, is someone else's.
 */
export function strays(snap: Snapshot, agent: string, minAgeMs: number): Proc[] {
  const children = childrenOf(snap);
  const marked = new Set(snap.byAgent.get(agent) ?? []);
  const tops = new Set<number>();
  for (const pid of marked) {
    let cur = snap.all.get(pid);
    while (cur && !isClaude(cur.command)) {
      if (cur.ppid === 1) {
        tops.add(cur.pid);
        break;
      }
      cur = snap.all.get(cur.ppid);
    }
  }
  const tree = (pid: number): number[] => [pid, ...(children.get(pid) ?? []).flatMap(tree)];
  const out = new Map<number, Proc>();
  for (const top of tops) {
    const p = snap.all.get(top)!;
    if (p.ageMs < minAgeMs) continue;
    const pids = tree(top);
    const foreign = pids.some((q) => q === process.pid || isClaude(snap.all.get(q)?.command ?? ''));
    if (!marked.has(top) && (foreign || !isSystem(p.command))) continue;
    for (const q of pids) if (!out.has(q) && snap.all.has(q)) out.set(q, snap.all.get(q)!);
  }
  return [...out.values()];
}

/** Where macOS keeps the binaries whose environment ps can't read. */
function isSystem(command: string): boolean {
  return /^\/(?:bin|sbin|usr\/bin|usr\/sbin|usr\/libexec)\//.test(command);
}

/**
 * Every process of an agent's: those known by its environment, everything
 * they started, and every tree of its left to launchd. For an agent no longer
 * live, none of them is anyone's.
 */
export function allOf(snap: Snapshot, agent: string): Proc[] {
  const children = childrenOf(snap);
  const out = new Map<number, Proc>();
  const take = (pid: number): void => {
    const p = snap.all.get(pid);
    if (!p || out.has(pid)) return;
    out.set(pid, p);
    for (const c of children.get(pid) ?? []) take(c);
  };
  for (const p of strays(snap, agent, 0)) take(p.pid);
  for (const pid of snap.byAgent.get(agent) ?? []) take(pid);
  return [...out.values()];
}

function childrenOf(snap: Snapshot): Map<number, number[]> {
  const children = new Map<number, number[]>();
  for (const p of snap.all.values()) {
    const list = children.get(p.ppid) ?? [];
    list.push(p.pid);
    children.set(p.ppid, list);
  }
  return children;
}

/**
 * A Claude Code session: the `claude` launcher, or a version it installed,
 * `…/claude/versions/<version>`, which is what a background session runs.
 */
function isClaude(command: string): boolean {
  const exe = command.split(' ', 1)[0]!;
  return basename(exe) === 'claude' || /\/claude\/versions\/[^/]+$/.test(exe);
}

/** `[[dd-]hh:]mm:ss`, as ps prints a process's elapsed time. */
export function parseElapsed(etime: string): number {
  const [days, rest] = etime.includes('-') ? etime.split('-') as [string, string] : ['0', etime];
  const parts = rest.split(':').map(Number);
  while (parts.length < 3) parts.unshift(0);
  const [h, m, s] = parts as [number, number, number];
  return (((Number(days) * 24 + h) * 60 + m) * 60 + s) * 1000;
}

/**
 * The owner's processes, read with ps. An agent's are those whose environment
 * carries its own TMPDIR or CLAUDE_CODE_TMPDIR, `<agents>/<name>/tmp`, which
 * every session and command of an agent's has (Workspace.sessionEnv). ps -E
 * prints a process's environment after its command, so the environment is
 * told apart by reading the command alone first: a command that merely mentions an agent's folder,
 * such as the owner's own grep, is not the agent's. macOS shows no environment
 * for its own binaries (sh, zsh, sleep); those are found through what they
 * started (strays).
 */
export class MachineProcesses implements Processes {
  private readonly marker: RegExp;

  constructor(agentsDir: string) {
    const dir = agentsDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    this.marker = new RegExp(`(?:^|\\s)(?:CLAUDE_CODE_)?TMPDIR=${dir}/([^/\\s]+)/tmp(?=[/\\s]|$)`);
  }

  list(): Snapshot {
    const uid = String(process.getuid!());
    const ps = (args: string[]): string => execFileSync('ps', [...args, '-U', uid], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    const all = new Map<number, Proc>();
    for (const line of ps(['-ww', '-o', 'pid=,ppid=,etime=,command=']).split('\n')) {
      const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s(.*)$/.exec(line);
      if (m) all.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), ageMs: parseElapsed(m[3]!), command: m[4]! });
    }
    const byAgent = new Map<string, number[]>();
    for (const line of ps(['-E', '-ww', '-o', 'pid=,command=']).split('\n')) {
      const m = /^\s*(\d+)\s(.*)$/.exec(line);
      if (!m) continue;
      const p = all.get(Number(m[1]));
      // A process whose command changed between the two reads is left for the next.
      if (!p || !m[2]!.startsWith(p.command)) continue;
      const agent = this.marker.exec(m[2]!.slice(p.command.length))?.[1];
      if (!agent) continue;
      const list = byAgent.get(agent) ?? [];
      list.push(p.pid);
      byAgent.set(agent, list);
    }
    return { all, byAgent };
  }

  async kill(pids: number[]): Promise<void> {
    const signal = (pid: number, sig: NodeJS.Signals | 0): boolean => {
      try {
        process.kill(pid, sig);
        return true;
      } catch {
        return false;
      }
    };
    for (const pid of pids) signal(pid, 'SIGTERM');
    await new Promise((r) => setTimeout(r, 5000));
    for (const pid of pids) if (signal(pid, 0)) signal(pid, 'SIGKILL');
  }
}
