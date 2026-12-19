import { execFile } from "node:child_process";
import { basename, sep } from "node:path";
import { promisify } from "node:util";
import { stringField } from "./json.ts";

const execFileAsync = promisify(execFile);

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
  /**
   * Every file the processes had open, their working directories and the
   * executables they run included, as lsof reports them: read only when the
   * platform is about to remove a folder something could be using.
   */
  open?: Array<{ pid: number; path: string; cwd: boolean }>;
}

/**
 * The processes agents' commands start on this machine. An agent can't see or
 * stop a process once the command that started it has ended: the sandbox
 * shows a command only its own. So the platform is the only one able to stop
 * what an agent leaves behind, and it does.
 */
export interface Processes {
  list(): Promise<Snapshot>;
  /** `list()` with every process's open files and working directory (`Snapshot.open`). */
  withFiles(): Promise<Snapshot>;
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
export function strays(
  snap: Snapshot,
  agent: string,
  minAgeMs: number,
): Proc[] {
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
  const tree = (pid: number): number[] => [
    pid,
    ...(children.get(pid) ?? []).flatMap(tree),
  ];
  const out = new Map<number, Proc>();
  for (const top of tops) {
    const p = snap.all.get(top)!;
    if (p.ageMs < minAgeMs) continue;
    const pids = tree(top);
    const foreign = pids.some(
      (q) => q === process.pid || isClaude(snap.all.get(q)?.command ?? ""),
    );
    if (!marked.has(top) && (foreign || !isSystem(p.command))) continue;
    for (const q of pids)
      if (!out.has(q) && snap.all.has(q)) out.set(q, snap.all.get(q)!);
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
  const exe = command.split(" ", 1)[0]!;
  return basename(exe) === "claude" || /\/claude\/versions\/[^/]+$/.test(exe);
}

/** A process using a folder, and how. */
export interface User {
  pid: number;
  command: string;
  how: "open file" | "working directory" | "command line";
}

/**
 * The processes in `snap` using a folder the platform means to remove, `dir`,
 * which sits in `home`, the repository or folder it is the output of. Each is
 * given as every path it is known by (its real path besides), since lsof
 * reports real paths and a command line names whichever it was given.
 *
 * A process uses it when it has a file open under it, its executable
 * included; when its command line names it, as a compiler's does the folder it
 * writes into; or when its working directory is under `home`, where a build or
 * a gate script working between steps is about to write to it without holding
 * anything open. An agent's session, the agent's process the daemon started
 * itself, counts only by the first two: it sits in its clone whether it is
 * building or not, and its builds are processes of their own. Needs
 * `snap.open`: without it every process is taken to use it, since nothing says
 * otherwise.
 */
export function usersOf(snap: Snapshot, dir: string[], home: string[]): User[] {
  const within = (path: string, roots: string[]) =>
    roots.some(
      (r) => path === r || path.startsWith(r.endsWith(sep) ? r : r + sep),
    );
  const named = dir.map(
    (d) => new RegExp(`${d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w.-])`),
  );
  const out = new Map<number, User>();
  const add = (pid: number, how: User["how"]) => {
    if (!out.has(pid) && pid !== process.pid)
      out.set(pid, {
        pid,
        command: snap.all.get(pid)?.command ?? "(ended or started since)",
        how,
      });
  };
  if (!snap.open) for (const p of snap.all.values()) add(p.pid, "open file");
  // Each process is given by the most direct of its uses.
  for (const f of snap.open ?? [])
    if (!f.cwd && within(f.path, dir)) add(f.pid, "open file");
  for (const p of snap.all.values())
    if (named.some((r) => r.test(p.command))) add(p.pid, "command line");
  const sessions = new Set(
    [...snap.byAgent.values()]
      .flat()
      .filter((pid) => snap.all.get(pid)?.ppid === process.pid),
  );
  for (const f of snap.open ?? [])
    if (f.cwd && within(f.path, home) && !sessions.has(f.pid))
      add(f.pid, "working directory");
  return [...out.values()];
}

/** `[[dd-]hh:]mm:ss`, as ps prints a process's elapsed time. */
export function parseElapsed(etime: string): number {
  const dash = etime.indexOf("-");
  const [days, rest] =
    dash === -1 ? ["0", etime] : [etime.slice(0, dash), etime.slice(dash + 1)];
  const parts = rest.split(":").map(Number);
  while (parts.length < 3) parts.unshift(0);
  const [h = 0, m = 0, s = 0] = parts;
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
    const dir = agentsDir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    this.marker = new RegExp(
      `(?:^|\\s)(?:CLAUDE_CODE_)?TMPDIR=${dir}/([^/\\s]+)/tmp(?=[/\\s]|$)`,
    );
  }

  /** Read without holding the daemon up: ps takes seconds on a busy machine. */
  async list(): Promise<Snapshot> {
    const uid = String(process.getuid!());
    const ps = async (args: string[]): Promise<string[]> => {
      const { stdout } = await execFileAsync("ps", [...args, "-U", uid], {
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
      });
      return stdout.split("\n");
    };
    const all = new Map<number, Proc>();
    for (const line of await ps(["-ww", "-o", "pid=,ppid=,etime=,command="])) {
      const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s(.*)$/.exec(line);
      if (m)
        all.set(Number(m[1]), {
          pid: Number(m[1]),
          ppid: Number(m[2]),
          ageMs: parseElapsed(m[3]!),
          command: m[4]!,
        });
    }
    const byAgent = new Map<string, number[]>();
    for (const line of await ps(["-E", "-ww", "-o", "pid=,command="])) {
      const m = /^\s*(\d+)\s(.*)$/.exec(line);
      if (!m) continue;
      const p = all.get(Number(m[1]));
      // A process whose command changed between the two reads is left for the next.
      if (!p || !m[2]!.startsWith(p.command)) continue;
      const agent = this.marker.exec(m[2]!.slice(p.command.length))?.[1];
      if (agent === undefined) continue;
      const list = byAgent.get(agent) ?? [];
      list.push(p.pid);
      byAgent.set(agent, list);
    }
    return { all, byAgent };
  }

  /**
   * Read with lsof after ps, so a process started between the two is still
   * seen by its files. lsof exits non-zero when it can't read some process,
   * which it skips; what it printed stands.
   */
  async withFiles(): Promise<Snapshot> {
    const snap = await this.list();
    let stdout: string;
    try {
      ({ stdout } = await execFileAsync(
        "lsof",
        ["-n", "-P", "-w", "-u", String(process.getuid!()), "-F", "pfn"],
        { encoding: "utf8", maxBuffer: 512 << 20 },
      ));
    } catch (err) {
      stdout = stringField(err, "stdout") ?? "";
      if (stdout === "") throw err;
    }
    const open: NonNullable<Snapshot["open"]> = [];
    let pid = 0;
    let fd = "";
    for (const line of stdout.split("\n")) {
      const v = line.slice(1);
      if (line[0] === "p") pid = Number(v);
      else if (line[0] === "f") fd = v;
      else if (line[0] === "n" && v.startsWith("/"))
        open.push({ pid, path: v, cwd: fd === "cwd" });
    }
    snap.open = open;
    return snap;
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
    for (const pid of pids) signal(pid, "SIGTERM");
    await new Promise((r) => setTimeout(r, 5000));
    for (const pid of pids) if (signal(pid, 0)) signal(pid, "SIGKILL");
  }
}
