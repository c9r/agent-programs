import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { join, relative } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import {
  LIVE,
  agentByName,
  apply,
  costOf,
  headroom,
  paused,
  runningLow,
  programLead,
  projectRemainder,
  reportsOf,
  type Agent,
  type AgentId,
  type Backend,
  type BudgetState,
  type BudgetsAfter,
  type EventBody,
  type HomeState,
  type OwnerSource,
  type Principal,
  type ProgramState,
  type Settings,
  type TranscriptRef,
  type Usage,
} from "@ap/shared";
import {
  Refusal,
  type InboxReply,
  type AgentStatus,
  type Teammate,
  type LogQuery,
  type TranscriptQuery,
  type Platform,
  type TeamStatus,
  type SpawnArgs,
  type WhoAmI,
} from "@ap/mcp";
import type { Reporter, SessionBackend } from "./backend.ts";
import {
  allOf,
  strays,
  usersOf,
  type Processes,
  type Snapshot,
  type User,
} from "./processes.ts";
import {
  GRACE_MS,
  CRITICAL_BYTES,
  IDLE_PASS_MS,
  PRESSED_GRACE_MS,
  PRESSURE_BYTES,
  RELIEF_BYTES,
  STALE_TMP_MS,
  RETIRED_GRACE_MS,
  freeBytes,
  keepWork,
  reclaim,
  regenerable,
  remove,
  type AgentFolders,
  type KeptWork,
  sendKept,
  type Regenerable,
} from "./reclaim.ts";
import type { Reader } from "./reader.ts";
import { keptTranscripts } from "./transcripts.ts";
import { frontMatter } from "./roles.ts";
import { currentOwnerSource, type Store } from "./store.ts";

/**
 * The platform's part of every session's prompt, `platform.md`: how the
 * platform works, which no program can change, so rewriting a role can't drop
 * it. And the guides programs founded before they defined their own roles
 * still work under, in `without-roles/`.
 */
const GUIDES = new URL("../guides/", import.meta.url);

let platformCommit: string | null | undefined;

/**
 * The agent-programs commit the daemon's guides come from, read once: with
 * `+modified` when they differ from it in the working tree. Null when the
 * daemon doesn't run from a git checkout.
 */
function platformVersion(): string | null {
  if (platformCommit !== undefined) return platformCommit;
  try {
    const opts = {
      cwd: GUIDES.pathname,
      encoding: "utf8" as const,
      stdio: ["ignore", "pipe", "ignore"] satisfies Array<"ignore" | "pipe">,
    };
    const head = execFileSync("git", ["rev-parse", "HEAD"], opts).trim();
    const modified =
      execFileSync("git", ["status", "--porcelain", "--", "."], opts).trim() !==
      "";
    platformCommit = modified ? `${head}+modified` : head;
  } catch {
    platformCommit = null;
  }
  return platformCommit;
}

/** The roles the platform starts its agents in when no other is named. */
const DEFAULT_ROLE: Record<Agent["role"], string> = {
  "program-lead": "program-lead",
  "project-lead": "project-lead",
  worker: "worker",
};

/** The role an agent works in. */
export function roleOf(a: Agent): string {
  return a.roleName ?? DEFAULT_ROLE[a.role];
}

/** What the daemon reads from the program's repositories, as they stand on `main`. */
export interface ProgramRepository {
  /** The commit a repository's `main` stands at, the program's unless named, or null. */
  main(repo?: string): string | null;
  /** The repository whose `main` holds the program's roles: `program`, unless the program keeps them in a deliverable. */
  readonly rolesRepo: string;
  /** `CLAUDE.md` with its imports expanded, at commit `at` (by default `main`), or null. */
  programContext(at?: string): string | null;
  /** Each deliverable repository's `AGENTS.md`, or `CLAUDE.md` where it has none, on its `main`. */
  deliverableContexts(): Array<{ repo: string; file: string; text: string }>;
  /** The roles in `roles/` at commit `at` of `rolesRepo`, with their descriptions; null when it has no `roles/`. */
  roles(
    at?: string,
  ): Array<{ name: string; description: string | null }> | null;
  /** The text of `roles/<name>.md` at commit `at` of `rolesRepo`, or null. */
  role(name: string, at?: string): string | null;
}

export interface LeadArgs {
  name: string;
  brief: string;
  goal: string;
  model?: string;
}

function id(prefix: string): string {
  return prefix + randomBytes(6).toString("hex");
}

function money(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * How long a live session may go without reaching the platform before it
 * counts as cut off. Its program-mod polls every few seconds, whatever the
 * session is doing.
 */
export const QUIET_MS = 120_000;

/** What a message the owner didn't type is labeled, when what sent it gave no name. */
const DEFAULT_VIA: Record<OwnerSource["channel"], string | undefined> = {
  ui: undefined,
  session: undefined,
  api: "owner API",
  connector: "Claude chat",
  script: "script",
};

/**
 * The platform stand-in. It enforces the hard limits (depth, concurrency,
 * budget, project approval, credentials) and records everything it does in the
 * event log. It makes no other decision: what agents do with the tools is their
 * judgment.
 */
export class Daemon implements Platform {
  /**
   * When each agent last reached the platform. Its program-mod polls every few
   * seconds, so a live session that has gone quiet has lost its connection.
   */
  private readonly contact = new Map<AgentId, number>();
  private readonly reviving = new Set<AgentId>();
  /**
   * The inbox items handed to each agent's current session and not yet taken
   * in. An item stays in the inbox until the session acknowledges it, so a
   * session that ends first, or a submit that is dropped, loses nothing: the
   * next session is handed it again.
   */
  private readonly handed = new Map<AgentId, Set<string>>();

  readonly store: Store;
  private readonly backends: Partial<Record<Backend, SessionBackend>>;
  /** Every session runs on this backend, whatever it asks for: how scripted runs stand in for models. */
  private readonly forceBackend: Backend | undefined;

  constructor(
    store: Store,
    backends: Partial<Record<Backend, SessionBackend>>,
    forceBackend?: Backend,
  ) {
    this.store = store;
    this.backends = backends;
    this.forceBackend = forceBackend;
  }

  get state() {
    return this.store.state;
  }

  private settings(): Settings {
    const s = this.state.settings;
    if (!s) throw new Refusal("The program has not been created.");
    return s;
  }

  private agent(id: AgentId): Agent {
    const a = this.state.agents[id];
    if (!a) throw new Refusal(`Unknown agent ${id}.`);
    return a;
  }

  /** A direct report of caller, by name, or a refusal naming why not. */
  private report(caller: Agent, name: string, request: string): Agent {
    const a = agentByName(this.state, name);
    if (!a || a.supervisor !== caller.id) {
      this.store.append(caller.id, {
        type: "gate.refused",
        data: {
          request,
          limit: "authority",
          detail: `${name} is not a direct report of ${caller.name}`,
        },
      });
      throw new Refusal(`${name} is not one of your direct reports.`);
    }
    return a;
  }

  private refuse(
    caller: AgentId | "owner",
    request: string,
    limit:
      | "depth"
      | "concurrency"
      | "budget"
      | "project"
      | "authority"
      | "name"
      | "role",
    detail: string,
  ): never {
    this.store.append(caller, {
      type: "gate.refused",
      data: { request, limit, detail },
    });
    throw new Refusal(`Refused (${limit}): ${detail}`);
  }

  /**
   * The cloud agent a request comes from, by the id its session sees for
   * itself. Inside the container that id reads `cse_<x>`; `claude --cloud`
   * printed `session_<x>` for the same session, so they're matched on `<x>`. A
   * stopped agent still resolves, so its program-mod can learn it may not call
   * the model.
   */
  agentForCloudSession(remoteId: string): AgentId | undefined {
    const key = remoteId.slice(remoteId.indexOf("_") + 1);
    if (key.length < 16) return undefined;
    const a = Object.values(this.state.agents).find(
      (x) =>
        x.backend === "cloud" &&
        x.sessionId?.slice(x.sessionId.indexOf("_") + 1) === key,
    );
    return a?.id;
  }

  /**
   * Records that an agent reached the platform. On a monotonic clock, which
   * stops while the machine sleeps: across a sleep, nobody was silent.
   */
  touch(agent: AgentId): void {
    this.contact.set(agent, performance.now());
  }

  /**
   * Restarts any live session that has not reached the platform for `quietMs`
   * and whose backend can revive it, and tells the agent what happened. An
   * agent never heard from counts from when the daemon started watching.
   */
  async reviveQuiet(quietMs: number, since: number): Promise<void> {
    for (const a of Object.values(this.state.agents)) {
      if (
        !LIVE.has(a.state) ||
        a.state === "starting" ||
        this.reviving.has(a.id)
      )
        continue;
      const backend = this.backends[this.forceBackend ?? a.backend];
      if (!backend?.revive) continue;
      if (performance.now() - (this.contact.get(a.id) ?? since) < quietMs)
        continue;
      this.reviving.add(a.id);
      try {
        // A new token, so the session being replaced can't take the agent's
        // messages or act for it, even if it outlives this.
        const token = this.store.mintToken(a.id);
        this.handed.delete(a.id);
        this.served.delete(a.id);
        this.touch(a.id);
        await backend.revive({ agent: a, token, resume: true });
        if (!(await this.settle(a.id))) continue;
        this.store.append("daemon", {
          type: "message.sent",
          data: {
            id: id("m_"),
            to: [a.name],
            text: "Your session had lost its connection to the platform, so the platform restarted it with its memory. Messages sent to you meanwhile follow. Carry on toward your goal.",
          },
        });
      } catch (err) {
        // Retrying on every check would only repeat it. Failed, the agent can
        // be resumed, and its supervisor hears so.
        this.ended(
          a.id,
          `its session lost its connection, and restarting it failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      } finally {
        this.reviving.delete(a.id);
      }
    }
  }

  /** The processes agents leave on this machine; none in scripted runs. */
  processes: Processes | null = null;
  /** When this daemon started, which a restart's leftovers predate; a test says otherwise. */
  startedAt = Date.now();

  /**
   * Ends what agents' commands left running that no agent can reach: every
   * process of an agent no longer live, and, of a live agent's, those whose
   * command ended `minAgeMs` or more ago, with what they started. A live agent
   * hears what was stopped, since it couldn't see it. Left alone, such
   * processes hold ports, memory and CPU for hours, and slow every agent's
   * work on the machine.
   */
  async sweepProcesses(minAgeMs: number): Promise<void> {
    if (!this.processes) return;
    const snap = await this.processes.list();
    for (const name of snap.byAgent.keys()) {
      const a = agentByName(this.state, name);
      if (!a || a.backend === "cloud") continue;
      const live = LIVE.has(a.state);
      // A session that runs inside the daemon ended with the last one, so
      // whatever it left to launchd before this daemon started has nobody left
      // to use it: those go at once, and only what started since waits out
      // `minAgeMs`. A lead's background session outlives a restart and keeps
      // its own.
      const age =
        (this.forceBackend ?? a.backend) === "lead"
          ? minAgeMs
          : Math.min(minAgeMs, Date.now() - this.startedAt);
      const doomed = live ? strays(snap, name, age) : allOf(snap, name);
      if (!doomed.length) continue;
      // An agent resumed since the list was read keeps its processes.
      if (!live && LIVE.has(this.agent(a.id).state)) continue;
      await this.processes.kill(doomed.map((p) => p.pid));
      if (!live) continue;
      const shown = doomed
        .filter((p) => !doomed.some((q) => q.pid === p.ppid))
        .slice(0, 5)
        .map(
          (p) =>
            `pid ${p.pid}, ${Math.round(p.ageMs / 60_000)} min: ${p.command.length > 100 ? p.command.slice(0, 100) + "…" : p.command}`,
        );
      this.store.append("daemon", {
        type: "message.sent",
        data: {
          id: id("m_"),
          to: [a.name],
          text: `The platform stopped ${doomed.length} process${doomed.length === 1 ? "" : "es"} your commands left running after they ended, which no command of yours could see or stop:\n${shown.map((s) => `- ${s}`).join("\n")}\nA process that outlives its command holds the machine until the platform finds it. Run a server or long job inside the command that waits for it and stops it, or in a background command, which stays yours to stop.`,
        },
      });
    }
    // Then the disk of agents that ended with nothing running. An agent whose
    // processes were just ended had them in this reading, and waits for the next.
    await this.reclaimDisk(snap);
    void this.tellHomes();
  }

  /** Agents' folders, which the daemon reclaims disk from once their agents have ended. */
  folders: AgentFolders | null = null;
  /** Free space on the volume holding a folder; a test says otherwise. */
  freeSpace: (dir: string) => Promise<number> = freeBytes;
  /** Below this much free space the disk is under pressure, and reclaiming from idle agents stops `relief` above it; a check says otherwise. */
  pressure = PRESSURE_BYTES;
  relief = RELIEF_BYTES;
  /** Below this much free space, the pass takes from working agents and stale temporary files too; a check says otherwise. */
  critical = CRITICAL_BYTES;
  /** When the next pass over idle agents' folders may run. */
  private idleNext = 0;
  /** Whether the last such pass was a critical one (`critical`). */
  private idleCritical = false;
  /** Each agent's folder being reclaimed now, which its next session waits for. */
  private readonly reclaiming = new Map<AgentId, Promise<void>>();
  /**
   * When each ended agent ended, by the log, and the ended agents whose folders
   * were reclaimed since: read from the log once, then from where it was left.
   */
  private ends: {
    seq: number;
    at: Map<AgentId, number>;
    done: Set<AgentId>;
  } | null = null;

  /**
   * Reclaims the disk an ended agent's folder holds that can be rebuilt or
   * recovered (`reclaim`), once none of its processes is running in `snap`
   * and a grace period has passed since it ended. On one machine, dozens of
   * agents' build output fills the disk within days, and only the platform
   * knows when an agent has ended and has nothing running. Each folder is
   * reclaimed once per end, and recorded when anything was removed or a clone
   * kept for its work.
   */
  async reclaimDisk(snap: Snapshot, now = Date.now()): Promise<void> {
    if (!this.folders) return;
    const ends = (this.ends ??= {
      seq: 0,
      at: new Map<AgentId, number>(),
      done: new Set<AgentId>(),
    });
    for (const e of this.store.of(
      [
        "agent.stopped",
        "agent.retired",
        "agent.state",
        "agent.resumed",
        "disk.reclaimed",
      ],
      ends.seq,
    )) {
      const ended =
        e.type === "agent.stopped" ||
        e.type === "agent.retired" ||
        (e.type === "agent.state" && e.data.state === "failed");
      if (ended) {
        ends.at.set(e.data.id, Date.parse(e.ts));
        ends.done.delete(e.data.id);
      } else if (e.type === "agent.resumed") {
        ends.at.delete(e.data.id);
        ends.done.delete(e.data.id);
      } else if (e.type === "disk.reclaimed" && !e.data.idle) {
        ends.done.add(e.data.id);
      }
    }
    ends.seq = this.state.seq;
    const pressed = (await this.freeSpace(this.folders.agents)) < this.pressure;
    for (const a of Object.values(this.state.agents)) {
      if (LIVE.has(a.state) || a.backend === "cloud" || ends.done.has(a.id))
        continue;
      const ended = ends.at.get(a.id);
      const grace = pressed
        ? PRESSED_GRACE_MS
        : a.state === "retired"
          ? RETIRED_GRACE_MS
          : GRACE_MS;
      if (ended === undefined || now - ended < grace) continue;
      if (allOf(snap, a.name).length) continue;
      // Once per end, even when it fails: retrying every minute would only
      // repeat the failure, which the daemon's own log keeps.
      ends.done.add(a.id);
      const pass = this.reclaimFolder(a).catch((err: unknown) =>
        console.error(`reclaiming ${a.name}'s folder failed`, err),
      );
      this.reclaiming.set(a.id, pass);
      try {
        await pass;
      } finally {
        this.reclaiming.delete(a.id);
      }
    }
    if (pressed) await this.reclaimIdle(now);
  }

  /**
   * Under disk pressure that ended agents' folders didn't relieve, reclaims
   * the build output idle agents hold that their next build regenerates
   * (`regenerable`), and what interrupted git commands left in their clones,
   * largest first, until the volume has `relief` more free
   * than `pressure`. On the owner's machine most of the disk is the owner's
   * own, and idle agents' Rust `target/` folders, gigabytes each, were most of
   * what could go. A folder anything is using stays (`usersOf`), read afresh
   * just before each removal: a build an idle agent's gate or background
   * command runs fails if its output goes from under it. No pass runs without
   * a reading of processes, since nothing would say a folder is unused. Below
   * `critical`, where a full disk is close enough to stop every agent's builds,
   * working agents' output goes too, and so does what any of them left in its
   * temporary folder untouched for `STALE_TMP_MS`, where it's big enough to
   * matter (`LEAST_TMP_BYTES`) and holds no socket. A critical pass takes from
   * each agent's folder as soon as it has looked through it, since measuring
   * every folder first took over half an hour on a busy machine while the disk
   * went on filling. Each agent hears in one line what went, so a cold build is
   * no surprise.
   */
  private async reclaimIdle(now: number): Promise<void> {
    const folders = this.folders!;
    const processes = this.processes;
    if (!processes) return;
    const start = await this.freeSpace(folders.agents);
    if (start >= this.pressure) return;
    const goal = this.pressure + this.relief;
    // Near full, working agents' output and stale temporary files go too (CRITICAL_BYTES).
    const critical = start < this.critical;
    // Dozens of agents starting at once can fill a disk within minutes, so the
    // first critical pass doesn't wait out the one before it.
    if (now < this.idleNext && !(critical && !this.idleCritical)) return;
    this.idleNext = now + IDLE_PASS_MS;
    this.idleCritical = critical;
    const eligible = (a: Agent) => {
      const state = this.agent(a.id).state;
      return state === "idle" || (critical && state === "working");
    };
    const all: Array<Regenerable & { agent: Agent; root: string }> = [];
    for (const a of Object.values(this.state.agents)) {
      if (
        !eligible(a) ||
        a.backend === "cloud" ||
        !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(a.name)
      )
        continue;
      const root = join(folders.agents, a.name);
      if (!existsSync(root)) continue;
      const found = (await regenerable(root, now - STALE_TMP_MS, critical)).map(
        (r) => ({ ...r, agent: a, root }),
      );
      if (!critical) all.push(...found);
      else if (await this.takeIdle(found, eligible, goal, processes)) return;
    }
    all.sort((x, y) => y.bytes - x.bytes);
    await this.takeIdle(all, eligible, goal, processes);
  }

  /**
   * Removes what `reclaimIdle` found, in the order given, until the volume has
   * `goal` free, and tells each agent what went. True once it has that much.
   */
  private async takeIdle(
    found: Array<Regenerable & { agent: Agent; root: string }>,
    eligible: (a: Agent) => boolean,
    goal: number,
    processes: Processes,
  ): Promise<boolean> {
    const folders = this.folders!;
    let reached = false;
    const passes = new Map<
      AgentId,
      {
        agent: Agent;
        before: number;
        removed: Array<{ path: string; kind: "build" | "tmp"; bytes: number }>;
        inUse: Array<{ path: string; by: string }>;
      }
    >();
    for (const f of found) {
      const free = await this.freeSpace(folders.agents);
      if (free >= goal) {
        reached = true;
        break;
      }
      if (!eligible(f.agent)) continue;
      let pass = passes.get(f.agent.id);
      if (!pass)
        passes.set(
          f.agent.id,
          (pass = { agent: f.agent, before: free, removed: [], inUse: [] }),
        );
      const path = relative(f.root, f.path);
      const users = usersOf(
        await processes.withFiles(),
        await aliases(f.path),
        await aliases(f.home),
      );
      if (users.length) {
        pass.inUse.push({ path, by: describeUsers(users) });
        continue;
      }
      if (!eligible(f.agent)) continue;
      const bytes = await remove(f.root, f.path);
      if (bytes !== null) pass.removed.push({ path, kind: f.kind, bytes });
    }
    for (const [agentId, { agent: a, before, removed, inUse }] of passes) {
      if (!removed.length) {
        if (inUse.length)
          console.error(
            `disk pressure: left ${a.name}'s ${inUse.map((u) => `${u.path} (${u.by})`).join(", ")}, in use`,
          );
        continue;
      }
      const after = await this.freeSpace(folders.agents);
      this.store.append("daemon", {
        type: "disk.reclaimed",
        data: {
          id: agentId,
          removed,
          kept: [],
          free: { before, after },
          idle: true,
          ...(inUse.length ? { inUse } : {}),
        },
      });
      const list = (kind: "build" | "tmp") =>
        removed
          .filter((r) => r.kind === kind)
          .map((r) => `${r.path} (${size(r.bytes)})`)
          .join(", ");
      const what = [
        list("build") && `build output nothing was using: ${list("build")}`,
        list("tmp") &&
          `temporary files nothing had touched for ${STALE_TMP_MS / 3600_000} hours: ${list("tmp")}`,
      ]
        .filter(Boolean)
        .join("; and ");
      this.store.append("daemon", {
        type: "message.sent",
        data: {
          id: id("m_"),
          to: [a.name],
          text: `The disk was nearly full, so the platform removed from your folder ${what}.${list("build") ? " Your next build there starts cold." : ""}`,
        },
      });
    }
    return reached;
  }

  private async reclaimFolder(a: Agent): Promise<void> {
    const folders = this.folders!;
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(a.name)) return;
    const root = join(folders.agents, a.name);
    if (!existsSync(root)) return;
    const before = await this.freeSpace(root);
    const { removed, kept } = await reclaim(
      root,
      ["program", ...folders.deliverables()],
      (repo) => join(folders.repos, `${repo}.git`),
      () => !LIVE.has(this.agent(a.id).state),
    );
    if (!removed.length && !kept.length) return;
    const after = await this.freeSpace(root);
    this.store.append("daemon", {
      type: "disk.reclaimed",
      data: { id: a.id, removed, kept, free: { before, after } },
    });
  }

  private backendFor(kind: Backend): SessionBackend {
    const b = this.backends[this.forceBackend ?? kind];
    if (!b)
      throw new Refusal(`The ${kind} backend isn't available in this daemon.`);
    return b;
  }

  private liveCount(cloud: boolean): number {
    return Object.values(this.state.agents).filter(
      (a) => LIVE.has(a.state) && (a.backend === "cloud") === cloud,
    ).length;
  }

  // ---- The owner's operations, reached only through the owner API. ----

  createProgram(settings: Settings): void {
    if (this.state.settings) throw new Refusal("The program already exists.");
    this.store.append("owner", { type: "program.created", data: { settings } });
  }

  changeSettings(patch: Partial<Settings>): void {
    const lead = programLead(this.state);
    const was = lead ? paused(lead) : false;
    this.store.append("owner", {
      type: "settings.changed",
      data: { settings: { ...this.settings(), ...patch } },
    });
    if (lead) this.afterBudget(lead.id, was, "The owner");
  }

  /** Starts the program lead, the one agent the owner starts. */
  async startLead(args: LeadArgs): Promise<Agent> {
    const settings = this.settings();
    if (programLead(this.state) && LIVE.has(programLead(this.state)!.state))
      throw new Refusal("The program lead is already running.");
    if (agentByName(this.state, args.name))
      this.refuse(
        "owner",
        `start lead ${args.name}`,
        "name",
        `the name ${args.name} is taken`,
      );
    if (this.liveCount(false) >= settings.maxLocal)
      this.refuse(
        "owner",
        `start lead ${args.name}`,
        "concurrency",
        `${settings.maxLocal} local sessions are live`,
      );
    const agent: Agent = {
      id: id("ag_"),
      name: args.name,
      role: "program-lead",
      roleName: "program-lead",
      project: null,
      supervisor: "owner",
      depth: 0,
      backend: "lead",
      sessionId: null,
      url: null,
      model: args.model ?? settings.defaultModel,
      brief: args.brief,
      goal: null,
      state: "starting",
      budget: settings.budget,
      spent: 0,
      delegated: 0,
      createdAt: new Date().toISOString(),
    };
    this.store.append("owner", { type: "agent.spawned", data: { agent } });
    this.store.append("owner", {
      type: "goal.set",
      data: { id: agent.id, condition: args.goal, item: id("g_") },
    });
    await this.launch(agent, false);
    return this.agent(agent.id);
  }

  /**
   * The owner's words to the program lead, delivered into its session as
   * typed. `via` is what a tool or script sending them calls itself. Whether
   * the owner typed them is the channel's to say, not the caller's: a message
   * that came from a tool or a script names one in the log however it was
   * sent, so the record never takes it for the owner's own.
   */
  say(text: string, via?: string): string {
    const lead = programLead(this.state);
    if (!lead || !LIVE.has(lead.state))
      throw new Refusal("The program lead is not running.");
    const source: OwnerSource = {
      ...currentOwnerSource(),
      ...(via !== undefined && via !== "" ? { name: via } : {}),
    };
    const typed = source.channel === "ui" || source.channel === "session";
    const label = typed
      ? undefined
      : (source.name ?? DEFAULT_VIA[source.channel]);
    const m = id("m_");
    this.store.append(
      "owner",
      {
        type: "message.sent",
        data: {
          id: m,
          to: [lead.name],
          text,
          asUser: true,
          ...(label !== undefined && label !== "" ? { via: label } : {}),
        },
      },
      source,
    );
    return m;
  }

  /**
   * A message from one of the program's colleagues (`Settings.colleagues`) to
   * any of its agents, framed in their sessions under the colleague's name.
   */
  sayAs(colleague: string, to: string[], text: string): string {
    if (!this.colleague(colleague))
      throw new Refusal(`${colleague} is not one of the program's colleagues.`);
    const down = to.filter((n) => {
      const a = agentByName(this.state, n);
      return a === undefined || !LIVE.has(a.state);
    });
    if (to.length === 0 || down.length > 0)
      throw new Refusal(
        to.length === 0
          ? "Give to: the agents it goes to."
          : `Not running: ${down.join(", ")}. Nothing was sent.${down
              .flatMap((n) => this.movedNote(n))
              .map((n) => ` ${n}.`)
              .join("")}`,
      );
    const m = id("m_");
    this.store.append(
      "owner",
      { type: "message.sent", data: { id: m, to, text, via: colleague } },
      { ...currentOwnerSource(), name: colleague },
    );
    return m;
  }

  /** For an agent that carries on elsewhere, what whoever writes to it here is told; nothing for any other. */
  private movedNote(name: string): string[] {
    const at = agentByName(this.state, name)?.movedTo;
    return at === undefined
      ? []
      : [`${name} has moved and won't receive it here: write to ${at}`];
  }

  private colleague(name: string): boolean {
    return this.settings().colleagues?.some((c) => c.name === name) ?? false;
  }

  /**
   * What the log already has from sessions' transcripts, read from it once:
   * the message recorded for each entry, by the entry's uuid; and the inbox
   * items each agent's session took in that its model hasn't yet been seen to
   * respond to, with the text each carries.
   */
  private fromSessions: {
    messages: Map<string, string>;
    unseen: Map<AgentId, Array<{ id: string; text: string }>>;
    seen: Set<string>;
  } | null = null;

  private sessions() {
    if (this.fromSessions) return this.fromSessions;
    const messages = new Map<string, string>();
    const unseen = new Map<AgentId, Array<{ id: string; text: string }>>();
    const seen = new Set<string>();
    const texts = new Map<string, string>();
    for (const e of this.store.of([
      "message.sent",
      "goal.set",
      "inbox.delivered",
      "inbox.seen",
    ])) {
      if (e.type === "message.sent") {
        if (e.data.inSession) messages.set(e.data.inSession.uuid, e.data.id);
        else texts.set(e.data.id, e.data.text);
      } else if (e.type === "goal.set") {
        texts.set(e.data.item, goalText(e.data.condition));
      } else if (e.type === "inbox.delivered") {
        const list = unseen.get(e.data.to) ?? [];
        for (const i of e.data.items)
          if (texts.has(i)) list.push({ id: i, text: texts.get(i)! });
        unseen.set(e.data.to, list);
      } else if (e.type === "inbox.seen") {
        for (const i of e.data.items) seen.add(i);
        const list = unseen.get(e.data.to);
        if (list)
          unseen.set(
            e.data.to,
            list.filter((i) => !seen.has(i.id)),
          );
      }
    }
    return (this.fromSessions = { messages, unseen, seen });
  }

  /** Sessions whose kept transcript is already named in the log, by agent and session; read from the log once. */
  private kept: Set<string> | null = null;

  /**
   * Names, once, where the platform keeps a session's transcript, relative to
   * the program's folder, so a reader finds it from the log.
   */
  transcriptKept(agentId: AgentId, sessionId: string, path: string): void {
    if (!this.state.agents[agentId]) return;
    if (!this.kept) {
      this.kept = new Set();
      for (const e of this.store.of(["transcript.kept"]))
        this.kept.add(`${e.data.id} ${e.data.sessionId}`);
    }
    const key = `${agentId} ${sessionId}`;
    if (this.kept.has(key)) return;
    this.kept.add(key);
    this.store.append("daemon", {
      type: "transcript.kept",
      data: { id: agentId, sessionId, path },
    });
  }

  /**
   * Records a message the owner typed straight into an agent's session, over
   * Remote Control or `claude attach`, as its transcript holds it. The session
   * has it already, so nothing is delivered. An entry recorded before, such as
   * one a resumed session's transcript repeats, is recorded once. `sentAt` is
   * when the owner sent it, by the session's clock.
   */
  typedInSession(
    agentId: AgentId,
    text: string,
    at: TranscriptRef,
    sentAt: string = at.ts,
  ): boolean {
    const a = this.state.agents[agentId];
    const { messages } = this.sessions();
    if (!a || messages.has(at.uuid)) return false;
    const m = id("m_");
    messages.set(at.uuid, m);
    this.store.append(
      "owner",
      {
        type: "message.sent",
        data: { id: m, to: [a.name], text, inSession: at, sentAt },
      },
      { channel: "session" },
    );
    return true;
  }

  /**
   * Records what the program lead's model wrote in its session, where the
   * owner reads it over Remote Control, as the lead's message to the owner:
   * the other side of the conversation `typedInSession` records. Once per
   * response, as `typedInSession` is once per entry.
   */
  saidInSession(agentId: AgentId, text: string, at: TranscriptRef): boolean {
    const a = this.state.agents[agentId];
    const { messages } = this.sessions();
    if (!a || messages.has(at.uuid)) return false;
    const m = id("m_");
    messages.set(at.uuid, m);
    this.store.append(a.id, {
      type: "message.sent",
      data: { id: m, to: ["owner"], text, inSession: at, sentAt: at.ts },
    });
    return true;
  }

  /**
   * Records that an agent's model was given these prompts, from its session's
   * transcript: `reply` is the first response it made with them in its
   * context. The owner's are found by their entry; the program-mod's by the
   * text it submitted, which ends with the message's or goal's own text, each
   * matched to the oldest item the session took in and hasn't been seen to
   * respond to. A prompt matching nothing waits a while for its delivery to
   * be recorded: the mod acknowledges an item when `prompt.submit` resolves,
   * which can trail the model's response by many seconds (17 s, live). One
   * that never matches, such as one taken in before the platform recorded
   * deliveries, is left out.
   */
  seenInSession(
    agentId: AgentId,
    prompts: Array<{ by: "owner" | "platform"; text: string; uuid: string }>,
    reply: TranscriptRef,
  ): string[] {
    if (!this.state.agents[agentId]) return [];
    const { messages, unseen, seen } = this.sessions();
    const items: string[] = [];
    const waiting = unseen.get(agentId) ?? [];
    for (const p of prompts) {
      if (p.by === "owner") {
        const m = messages.get(p.uuid);
        if (m !== undefined && !seen.has(m)) items.push(m);
        continue;
      }
      const at = waiting.findIndex((i) => submitted(p.text, i.text));
      if (at >= 0) items.push(waiting.splice(at, 1)[0]!.id);
      else {
        const early = this.early.get(agentId) ?? [];
        early.push({ text: p.text, reply });
        this.early.set(agentId, early.slice(-EARLY));
      }
    }
    for (const i of items) seen.add(i);
    if (items.length)
      this.store.append("daemon", {
        type: "inbox.seen",
        data: { to: agentId, items, inSession: reply },
      });
    return items;
  }

  /** Each agent's last prompts from the program-mod that a response followed before their delivery was recorded. */
  private readonly early = new Map<
    AgentId,
    Array<{ text: string; reply: TranscriptRef }>
  >();

  /** The owner steers: a new goal for the program lead. */
  steer(condition: string): void {
    const lead = programLead(this.state);
    if (!lead || !LIVE.has(lead.state))
      throw new Refusal("The program lead is not running.");
    this.store.append("owner", {
      type: "goal.set",
      data: { id: lead.id, condition, item: id("g_") },
    });
  }

  approveProject(name: string, budget?: number): void {
    const p = this.state.projects[name];
    if (!p) throw new Refusal(`No project named ${name}.`);
    if (p.approvedAt !== null)
      throw new Refusal(`${name} is already approved.`);
    const lead = programLead(this.state);
    const was = lead ? paused(lead) : false;
    this.store.append("owner", {
      type: "project.approved",
      data: { name, budget: budget ?? p.budget },
    });
    if (lead) this.afterBudget(lead.id, was, "The owner");
  }

  /** Stops every live session, leaves to roots last. */
  async stopAll(reason: string): Promise<void> {
    const live = Object.values(this.state.agents)
      .filter((a) => LIVE.has(a.state))
      .sort((a, b) => b.depth - a.depth);
    for (const a of live) await this.end(a, "daemon", reason);
  }

  /** Resumes the sessions that were live when the daemon last stopped. */
  async resumeAll(): Promise<void> {
    const live = Object.values(this.state.agents)
      .filter((a) => LIVE.has(a.state))
      .sort((a, b) => a.depth - b.depth);
    for (const a of live) {
      const resumed = a.sessionId !== null;
      // Whatever it was doing ended with the old daemon. Its new session's
      // program-mod reports its turns from here.
      if (resumed) this.setState(a.id, "idle");
      try {
        await this.launch(a, resumed);
        // A resumed session sits idle until its mod delivers something. So the
        // platform says what happened, and the agent carries on toward its
        // goal.
        if (resumed) {
          this.store.append("daemon", {
            type: "message.sent",
            data: {
              id: id("m_"),
              to: [a.name],
              text: "The platform restarted. Your session resumed with its memory, but a tool call in flight may have failed. Carry on toward your goal.",
            },
          });
        }
      } catch (err) {
        // `launch` marked it failed. Nothing else would tell its supervisor,
        // which would wait on it for good.
        this.tellSupervisor(
          this.agent(a.id),
          `${a.name} failed to resume when the platform restarted: ${err instanceof Error ? err.message : String(err)}. Resume it with \`resume\` to carry on with its memory, or stop it to return its budget.`,
        );
      }
    }
  }

  // ---- What backends tell the daemon. ----

  private session(
    agentId: AgentId,
    sessionId: string,
    url: string | null,
  ): void {
    const a = this.state.agents[agentId];
    // A link found late, for a session since replaced, says nothing about the
    // current one.
    if (url !== null && a?.sessionId !== sessionId) return;
    if (a && (a.sessionId !== sessionId || a.url !== url)) {
      this.store.append("daemon", {
        type: "agent.session",
        data: { id: agentId, sessionId, url },
      });
    }
  }

  setState(
    agentId: AgentId,
    state: "working" | "idle" | "failed",
    reason?: string,
  ): void {
    const a = this.state.agents[agentId];
    if (!a || !LIVE.has(a.state) || a.state === state) return;
    this.store.append("daemon", {
      type: "agent.state",
      data: {
        id: agentId,
        state,
        ...(reason !== undefined && reason !== "" ? { reason } : {}),
      },
    });
  }

  /**
   * The event with the budgets it leaves, in its `budgets`: worked out by
   * applying it to a copy of the state, so what's recorded is what the log
   * then folds to.
   */
  private withBudgets<
    T extends Extract<
      EventBody,
      {
        type:
          | "budget.funded"
          | "budget.exhausted"
          | "agent.stopped"
          | "agent.retired"
          | "agent.resumed";
      }
    >,
  >(actor: Principal, body: T): T {
    const s = this.state;
    const after: ProgramState = {
      ...s,
      agents: structuredClone(s.agents),
      projects: structuredClone(s.projects),
      inbox: {},
      messages: [],
      totals: structuredClone(s.totals),
    };
    apply(after, {
      ...body,
      seq: s.seq + 1,
      ts: new Date().toISOString(),
      actor,
    });
    const a = after.agents[body.data.id];
    if (!a) return body;
    const of = (x: Agent): BudgetState => ({
      budget: money(x.budget),
      spent: money(x.spent),
      delegated: money(x.delegated),
      headroom: money(headroom(x)),
    });
    const sup =
      a.supervisor === "owner" ? undefined : after.agents[a.supervisor];
    const project =
      a.role === "project-lead" && a.project !== null
        ? after.projects[a.project]
        : undefined;
    const budgets: BudgetsAfter = {
      agent: of(a),
      ...(sup ? { supervisor: { name: sup.name, ...of(sup) } } : {}),
      ...(project
        ? {
            project: {
              name: project.name,
              budget: money(project.budget),
              unallocated: money(projectRemainder(after, project.name)),
            },
          }
        : {}),
    };
    return { ...body, data: { ...body.data, budgets } };
  }

  /**
   * Says what a change to a live agent's budget means for it. One that pauses
   * it is reported to its supervisor at once, in the log, so a restart loses
   * nothing. One that lifts a pause wakes the agent: only a message starts its
   * next turn.
   */
  private afterBudget(agentId: AgentId, was: boolean, by: string): void {
    const a = this.state.agents[agentId];
    if (!a || !LIVE.has(a.state)) return;
    const now = paused(a);
    if (now && !was) {
      this.store.append(
        "daemon",
        this.withBudgets("daemon", {
          type: "budget.exhausted",
          data: { id: a.id },
        }),
      );
      this.tellSupervisor(
        a,
        `${a.name} has spent its budget ($${money(a.spent)} of $${money(a.budget)}) and is paused: the platform holds it back from the model until you fund it, and then it carries on with its memory.`,
      );
    } else if (was && !now) {
      this.store.append("daemon", {
        type: "message.sent",
        data: {
          id: id("m_"),
          to: [a.name],
          text: `${by} funded you: you have $${money(headroom(a))} of headroom. Carry on toward your goal.`,
        },
      });
    }
  }

  /**
   * Refuses a grant from an agent's headroom that it doesn't have. Giving all
   * of it away is the agent's call: the platform then pauses it, as it does any
   * agent whose budget is spent, and its supervisor hears.
   */
  private grant(
    caller: AgentId,
    self: Agent,
    amount: number,
    request: string,
  ): void {
    const room = headroom(self);
    if (amount > room)
      this.refuse(
        caller,
        request,
        "budget",
        `${money(amount)} is more than your headroom of ${money(room)}`,
      );
  }

  private ended(agentId: AgentId, reason: string): void {
    const a = this.state.agents[agentId];
    if (a && LIVE.has(a.state)) {
      this.store.append("daemon", {
        type: "agent.state",
        data: { id: agentId, state: "failed", reason },
      });
      this.tellSupervisor(
        a,
        `${a.name} failed: ${reason}. Resume it with \`resume\` to carry on with its memory, or stop it to return its budget.`,
      );
    }
  }

  /**
   * When the platform itself ends a session, the supervisor hears it from the
   * platform: nothing else would tell it, and a lead waiting on that report's
   * result would otherwise wait for good.
   */
  private tellSupervisor(a: Agent, text: string): void {
    const sup =
      a.supervisor === "owner" ? null : this.state.agents[a.supervisor];
    const to = sup && LIVE.has(sup.state) ? sup.name : "owner";
    this.store.append("daemon", {
      type: "message.sent",
      data: { id: id("m_"), to: [to], text },
    });
  }

  /** What backends report through. (Reporter's `state` would collide with the `state` getter.) */
  readonly reporter: Reporter = {
    session: (i, s, u) => this.session(i, s, u),
    state: (i, s, r) => {
      if (s === "working" || s === "idle" || s === "failed")
        this.setState(i, s, r);
    },
    ended: (i, r) => this.ended(i, r),
  };

  // ---- Platform: the `program` MCP server's tools. ----

  /**
   * Refuses anything but standing down to an agent that isn't live. A stopped
   * session can still be running, in the cloud above all, and every tool but
   * whoami, guide, inbox and meter comes through here.
   */
  private live(caller: AgentId): Agent {
    const a = this.agent(caller);
    if (!LIVE.has(a.state))
      throw new Refusal(
        `You are ${a.state}: the platform no longer acts for you.`,
      );
    return a;
  }

  whoami(caller: AgentId): WhoAmI {
    const answer = this.describe(this.agent(caller));
    this.store.append(caller, { type: "whoami", data: { id: caller, answer } });
    return answer;
  }

  /** An agent's place in the program, as `whoami` answers it. */
  private describe(a: Agent): WhoAmI {
    const sup =
      a.supervisor === "owner"
        ? "owner"
        : (this.state.agents[a.supervisor]?.name ?? a.supervisor);
    const settings = this.settings();
    const teammate = (r: Agent): Teammate => ({
      name: r.name,
      role: roleOf(r),
      state: r.state,
      project: r.project,
    });
    return {
      name: a.name,
      role: roleOf(a),
      project: a.project,
      supervisor: sup,
      goal: a.goal,
      model: a.model,
      budget: {
        total: money(a.budget),
        spent: money(a.spent),
        delegated: money(a.delegated),
        headroom: money(headroom(a)),
      },
      peers: Object.values(this.state.agents)
        .filter(
          (p) =>
            p.supervisor === a.supervisor &&
            p.id !== a.id &&
            p.state !== "retired",
        )
        .map(teammate),
      reports: reportsOf(this.state, a.id).map(teammate),
      ...(settings.colleagues === undefined || settings.colleagues.length === 0
        ? {}
        : { colleagues: settings.colleagues }),
    };
  }

  /**
   * The program as its lead's `whoami` and `status` show it, for the owner:
   * read, not asked by the lead, so the log records no act of the lead's, and
   * given whether the lead is running or not.
   */
  overview(): { lead: WhoAmI; status: TeamStatus } {
    const lead = programLead(this.state);
    if (!lead) throw new Refusal("The program has no lead yet.");
    return { lead: this.describe(lead), status: this.statusOf(lead) };
  }

  async spawn(caller: AgentId, args: SpawnArgs): Promise<string> {
    this.live(caller);
    const parent = this.agent(caller);
    const settings = this.settings();
    const request = `spawn ${args.name}`;
    // A name is an agent's for good. Starting one whose session has ended
    // carries the same agent on, in a new session, so its work stays one
    // history and nobody has to invent a second name for it.
    const held = agentByName(this.state, args.name);
    if (held?.state === "failed")
      this.refuse(
        caller,
        request,
        "name",
        `${args.name} failed and still has its session and its inbox; carry it on with resume`,
      );
    if (
      (held && (LIVE.has(held.state) || held.role === "program-lead")) ||
      args.name === "owner" ||
      (!held && this.colleague(args.name))
    )
      this.refuse(caller, request, "name", `the name ${args.name} is taken`);
    // What it spent is counted where it worked, so it comes back to that work.
    const leads = held?.role === "project-lead" ? held.project : null;
    if (held && leads !== (args.project ?? null))
      this.refuse(
        caller,
        request,
        "project",
        leads === null
          ? `${args.name} was a worker; start it again without a project, or give the project's lead a name of its own`
          : `${args.name} leads ${leads}; start it again with project ${leads}`,
      );
    const depth = parent.depth + 1;
    if (depth > settings.maxDepth)
      this.refuse(
        caller,
        request,
        "depth",
        `${args.name} would sit at depth ${depth}; the program's limit is ${settings.maxDepth}`,
      );

    const backend: Backend = args.backend ?? "local";
    if (backend !== "local" && backend !== "cloud")
      throw new Refusal(`Unknown backend ${backend}.`);
    const cloud = backend === "cloud";
    const limit = cloud ? settings.maxCloud : settings.maxLocal;
    if (this.liveCount(cloud) >= limit)
      this.refuse(
        caller,
        request,
        "concurrency",
        `${limit} ${backend} sessions are live, the program's limit`,
      );

    let role: Agent["role"] = "worker";
    let project = parent.project;
    let budget: number;
    if (args.project !== undefined) {
      if (parent.role !== "program-lead")
        this.refuse(
          caller,
          request,
          "authority",
          "only the program lead starts project leads",
        );
      const p = this.state.projects[args.project];
      if (!p)
        this.refuse(
          caller,
          request,
          "project",
          `there is no project named ${args.project}; propose it with the project tool`,
        );
      if (p.approvedAt === null)
        this.refuse(
          caller,
          request,
          "project",
          `the owner hasn't approved ${args.project} yet`,
        );
      const running = Object.values(this.state.agents).find(
        (a) =>
          a.role === "project-lead" &&
          a.project === p.name &&
          LIVE.has(a.state),
      );
      if (running)
        this.refuse(
          caller,
          request,
          "project",
          `${p.name} already has a live lead, ${running.name}`,
        );
      role = "project-lead";
      project = p.name;
      budget = projectRemainder(this.state, p.name);
      if (budget <= 0)
        this.refuse(
          caller,
          request,
          "budget",
          `${p.name} has no budget left; fund it first`,
        );
    } else {
      if (args.budget === undefined)
        throw new Refusal("Give the new agent a budget from your headroom.");
      budget = args.budget;
      this.grant(caller, parent, budget, request);
    }
    const roleName = args.role ?? DEFAULT_ROLE[role];
    this.checkRole(caller, request, roleName);

    const agent: Agent = {
      id: held?.id ?? id("ag_"),
      name: args.name,
      role,
      roleName,
      project,
      supervisor: parent.id,
      depth,
      backend,
      sessionId: null,
      url: null,
      model: args.model ?? parent.model,
      brief: args.brief,
      goal: null,
      state: "starting",
      budget,
      spent: 0,
      delegated: 0,
      createdAt: new Date().toISOString(),
    };
    this.store.append(caller, { type: "agent.spawned", data: { agent } });
    this.store.append(caller, {
      type: "goal.set",
      data: { id: agent.id, condition: args.goal, item: id("g_") },
    });
    await this.launch(agent, false);
    return `Started ${args.name} (${roleName}${role === "project-lead" ? `, leading ${project}` : ""}, ${agent.model}, budget ${money(budget)}). It will message you; you can message it with send.`;
  }

  /**
   * Refuses a role the program doesn't define: one with no file in `roles/` on
   * `main` of the repository that holds its roles. An agent started anyway would work
   * without the guidance it was meant to have, and nobody would know. A program
   * founded before programs defined their roles has no `roles/`, and its agents
   * work in the platform's three.
   */
  private checkRole(caller: AgentId, request: string, name: string): void {
    const roles = this.repository?.roles() ?? null;
    if (roles === null) {
      if (!Object.values(DEFAULT_ROLE).includes(name)) {
        this.refuse(
          caller,
          request,
          "role",
          `this program has no roles/ on main of ${this.rolesHome()}, so its agents work as ${Object.values(DEFAULT_ROLE).join(", ")}`,
        );
      }
      return;
    }
    if (roles.some((r) => r.name === name)) return;
    const list = roles
      .map((r) =>
        r.description !== null && r.description !== ""
          ? `${r.name} (${r.description})`
          : r.name,
      )
      .join("; ");
    this.refuse(
      caller,
      request,
      "role",
      `there is no roles/${name}.md on main of ${this.rolesHome()}. ${roles.length ? `Its roles: ${list}.` : "It has no role files."} Name one of those, or add roles/${name}.md to main first.`,
    );
  }

  /** The repository that holds the program's roles, as agents know it. */
  private rolesHome(): string {
    const repo = this.repository?.rolesRepo ?? "program";
    return repo === "program" ? "the program repository" : repo;
  }

  private async launch(
    agent: Agent,
    resume: boolean,
    first?: string,
  ): Promise<void> {
    // A pass over its folder finishes first, and stops at its next step now
    // that the agent is live: the session then clones what it took.
    await this.reclaiming.get(agent.id);
    const kind = this.forceBackend ?? agent.backend;
    // Every new session gets a token of its own, so one it replaces can't take
    // the agent's messages or act for it. A resumed cloud session is the same
    // session, still holding its token.
    const token =
      kind === "cloud" && resume
        ? (this.store.tokenFor(agent.id) ?? this.store.mintToken(agent.id))
        : this.store.mintToken(agent.id);
    this.handed.delete(agent.id);
    // A new session records what it is given, even what its last one had.
    this.served.delete(agent.id);
    // A session starting now hasn't had the chance to reach the platform.
    this.touch(agent.id);
    try {
      await this.backendFor(agent.backend).start({
        agent: this.agent(agent.id),
        token,
        resume,
        ...(first !== undefined ? { first } : {}),
      });
      await this.settle(agent.id);
    } catch (err) {
      this.store.append("daemon", {
        type: "agent.state",
        data: {
          id: agent.id,
          state: "failed",
          reason: `start failed: ${err instanceof Error ? err.message : String(err)}`,
        },
      });
      throw err instanceof Refusal
        ? err
        : new Refusal(
            `${agent.name} failed to start: ${err instanceof Error ? err.message : String(err)}`,
          );
    }
  }

  /**
   * Whether the agent is still live once its session has started. A stop that
   * arrived while it started ended the session before; this one is ended here,
   * or it would run on for an agent the platform no longer acts for.
   */
  private async settle(agentId: AgentId): Promise<boolean> {
    const a = this.agent(agentId);
    if (LIVE.has(a.state)) return true;
    try {
      await this.backends[this.forceBackend ?? a.backend]?.stop(a);
    } catch (err) {
      console.error(`stopping ${a.name} failed`, err);
    }
    return false;
  }

  goal(caller: AgentId, name: string | undefined, condition: string): string {
    this.live(caller);
    const self = this.agent(caller);
    const target =
      name === undefined || name === self.name
        ? self
        : this.report(self, name, `goal ${name}`);
    if (!LIVE.has(target.state))
      throw new Refusal(`${target.name} is ${target.state}.`);
    this.store.append(caller, {
      type: "goal.set",
      data: { id: target.id, condition, item: id("g_") },
    });
    return target === self
      ? "Your goal is set."
      : `${target.name}'s goal is set; its session takes it up next.`;
  }

  status(caller: AgentId, name?: string): AgentStatus | TeamStatus {
    this.live(caller);
    const self = this.agent(caller);
    return name === undefined
      ? this.statusOf(self)
      : this.agentStatus(this.report(self, name, `status ${name}`));
  }

  private agentStatus(a: Agent): AgentStatus {
    return {
      name: a.name,
      role: roleOf(a),
      project: a.project,
      state: a.state,
      model: a.model,
      goal: a.goal,
      budget: money(a.budget),
      spent: money(a.spent),
      delegated: money(a.delegated),
      lastActed: a.lastActed ?? null,
      reports: reportsOf(this.state, a.id).map((r) => r.name),
    };
  }

  private statusOf(self: Agent): TeamStatus {
    const out: TeamStatus = {
      reports: reportsOf(this.state, self.id).map((a) => this.agentStatus(a)),
    };
    if (self.role === "program-lead") {
      out.program = {
        budget: money(self.budget),
        spent: money(self.spent),
        delegated: money(self.delegated),
        headroom: money(headroom(self)),
      };
      out.projects = Object.values(this.state.projects).map((p) => ({
        name: p.name,
        budget: money(p.budget),
        approved: p.approvedAt !== null,
        purpose: p.purpose,
        unallocated: money(projectRemainder(this.state, p.name)),
      }));
    }
    return out;
  }

  /**
   * `movedTo` is where the agent carries on, if it does: whoever writes to it
   * here is told. An agent stopped already can still be given one.
   */
  async stop(caller: AgentId, name: string, movedTo?: string): Promise<string> {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `stop ${name}`);
    const told =
      movedTo === undefined
        ? ""
        : ` Whoever writes to ${name} here is told to write to ${movedTo}.`;
    const reason = `stopped by ${self.name}`;
    if (a.state === "stopped" && movedTo !== undefined) {
      this.store.append(
        caller,
        this.withBudgets(caller, {
          type: "agent.stopped",
          data: { id: a.id, reason, movedTo },
        }),
      );
      return `${name} was stopped already.${told}`;
    }
    // A failed agent can be stopped too, which returns its unspent budget.
    if (a.state === "stopped" || a.state === "retired")
      return `${name} is already ${a.state}.`;
    const kept = await this.end(a, caller, reason, undefined, movedTo);
    return `Stopped ${name}.${keptLine(kept)}${told}`;
  }

  /**
   * A supervisor hands one of its direct reports to another of them, as when
   * reports that came to it from a lead it stopped go back to that lead.
   */
  async reassign(caller: AgentId, name: string, to: string): Promise<string> {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `reassign ${name}`);
    const b = this.report(self, to, `reassign ${name} to ${to}`);
    if (a.id === b.id) throw new Refusal("An agent cannot report to itself.");
    if (!LIVE.has(b.state))
      throw new Refusal(
        `${b.name} is ${b.state}: an agent can be handed only to a live one.`,
      );
    this.store.append(caller, {
      type: "agent.reassigned",
      data: { id: a.id, from: caller, to: b.id },
    });
    for (const [who, text] of [
      [
        a.name,
        `${self.name} handed you to ${b.name}: you report to ${b.name} now.`,
      ],
      [
        b.name,
        `${self.name} handed you ${a.name}, who reports to you now. \`whoami\` lists your reports.`,
      ],
    ] as const)
      this.store.append("daemon", {
        type: "message.sent",
        data: { id: id("m_"), to: [who], text },
      });
    return `${a.name} reports to ${b.name} now.`;
  }

  /**
   * The owner hands an agent to a live one, wherever either sits: for an agent
   * stranded under a supervisor that can no longer act for it. Its budget
   * reservation moves as with `reassign`.
   */
  ownerReassign(name: string, to: string): string {
    const a = agentByName(this.state, name);
    const b = agentByName(this.state, to);
    if (a === undefined) throw new Refusal(`There's no agent named ${name}.`);
    if (b === undefined) throw new Refusal(`There's no agent named ${to}.`);
    if (a.id === b.id) throw new Refusal("An agent cannot report to itself.");
    if (a.state === "retired") throw new Refusal(`${a.name} is retired.`);
    if (!LIVE.has(b.state))
      throw new Refusal(
        `${b.name} is ${b.state}: an agent can be handed only to a live one.`,
      );
    this.store.append("owner", {
      type: "agent.reassigned",
      data: { id: a.id, from: a.supervisor, to: b.id },
    });
    for (const [who, text] of [
      [
        a.name,
        `The owner handed you to ${b.name}: you report to ${b.name} now.`,
      ],
      [
        b.name,
        `The owner handed you ${a.name}, who reports to you now. \`whoami\` lists your reports.`,
      ],
    ] as const)
      this.store.append("daemon", {
        type: "message.sent",
        data: { id: id("m_"), to: [who], text },
      });
    return `${a.name} reports to ${b.name} now.`;
  }

  async retire(
    caller: AgentId,
    name: string,
    successor?: string,
  ): Promise<string> {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `retire ${name}`);
    const to =
      successor === undefined
        ? self
        : this.report(self, successor, `retire ${name} to ${successor}`);
    if (to.id === a.id) throw new Refusal("An agent cannot succeed itself.");
    if (!LIVE.has(to.state))
      throw new Refusal(
        `${to.name} is ${to.state}: a successor must be live to take ${name}'s reports.`,
      );
    const kept = await this.end(a, caller, `retired by ${self.name}`, to);
    return `Retired ${name}; its reports now report to ${to.name}.${keptLine(kept)}`;
  }

  /**
   * Ends a session and hands the agent's reports to `to`, its supervisor by
   * default. What its clones held that it hadn't pushed is kept in the
   * repositories (`keepWork`), and returned.
   */
  private async end(
    a: Agent,
    actor: AgentId | "daemon" | "owner",
    reason: string,
    to?: Agent,
    movedTo?: string,
  ): Promise<KeptWork[]> {
    if (LIVE.has(a.state)) {
      try {
        await this.backends[this.forceBackend ?? a.backend]?.stop(a);
      } catch (err) {
        console.error(`stopping ${a.name} failed`, err);
      }
    }
    if (to)
      this.store.append(
        actor,
        this.withBudgets(actor, {
          type: "agent.retired",
          data: { id: a.id, successor: to.id },
        }),
      );
    else
      this.store.append(
        actor,
        this.withBudgets(actor, {
          type: "agent.stopped",
          data: {
            id: a.id,
            reason,
            ...(movedTo === undefined ? {} : { movedTo }),
          },
        }),
      );
    const heir: AgentId | "owner" = to?.id ?? a.supervisor;
    // Every report that isn't retired goes up, stopped ones too: only a
    // supervisor can resume or fund an agent, and one left under a stopped
    // supervisor would have nobody to do it.
    for (const r of reportsOf(this.state, a.id)) {
      if (r.state === "retired") continue;
      this.store.append(actor, {
        type: "agent.reassigned",
        data: { id: r.id, from: a.id, to: heir },
      });
    }
    const kept = await this.keepWorkOf(a);
    if (kept.length)
      this.store.append("daemon", {
        type: "work.kept",
        data: { id: a.id, kept },
      });
    // Not waited for: the agent has ended here, whether or not the githost
    // answers. One resumed while its work was being kept is at work again.
    if (!LIVE.has(this.agent(a.id).state)) void this.tellHome(a.id, "stopped");
    return kept;
  }

  /** The last call to the githost about each agent, which the next one about it waits for. */
  private readonly homing = new Map<AgentId, Promise<void>>();
  /** Whether a pass over what the githost has yet to hear is running (`tellHomes`). */
  private homesPass = false;

  /**
   * Has an agent's account on the program's githost follow the agent. What
   * became of the agent here stands whatever the githost says: a githost that
   * doesn't answer is asked again on a later pass (`tellHomes`), across
   * restarts too.
   */
  private tellHome(agent: AgentId, state: HomeState): Promise<void> {
    const { name, homeDue } = this.agent(agent);
    if (this.folders?.hasHome?.(name) !== true) return Promise.resolve();
    if (homeDue !== state)
      this.store.append("daemon", {
        type: "agent.home",
        data: { id: agent, state, told: false },
      });
    // One call at a time for each agent, about what is due by then: a stop that
    // reached the githost after the resume would leave a working agent refused.
    const before = this.homing.get(agent) ?? Promise.resolve();
    const call = before.then(async () => {
      const due = this.agent(agent).homeDue;
      if (due === undefined) return;
      try {
        await this.folders?.tellHome?.(name, due);
      } catch (err) {
        console.error(`telling githost that ${name} is ${due} failed`, err);
        return;
      }
      this.store.append("daemon", {
        type: "agent.home",
        data: { id: agent, state: due, told: true },
      });
    });
    this.homing.set(agent, call);
    return call;
  }

  /**
   * Tells the githost what it has yet to hear of each agent, one at a time:
   * also of an agent that ended before the platform told the githost anything.
   */
  private async tellHomes(): Promise<void> {
    if (this.homesPass) return;
    this.homesPass = true;
    try {
      for (const a of Object.values(this.state.agents)) {
        const untold =
          a.home === undefined &&
          (a.state === "stopped" || a.state === "retired");
        const due = a.homeDue ?? (untold ? "stopped" : undefined);
        if (due !== undefined) await this.tellHome(a.id, due);
      }
    } finally {
      this.homesPass = false;
    }
  }

  private async keepWorkOf(a: Agent): Promise<KeptWork[]> {
    const folders = this.folders;
    if (
      !folders ||
      a.backend === "cloud" ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(a.name)
    )
      return [];
    const root = join(folders.agents, a.name);
    if (!existsSync(root)) return [];
    const when = new Date();
    const bare = (repo: string): string => join(folders.repos, `${repo}.git`);
    const kept = await keepWork(
      a.name,
      root,
      ["program", ...folders.deliverables()],
      bare,
      when,
    ).catch((err: unknown) => {
      console.error(`keeping ${a.name}'s work failed`, err);
      return [];
    });
    // Where a repository lives on a githost, the work goes there too, so an
    // agent running there, a successor most of all, can reach it.
    const homeOf = folders.homeOf?.bind(folders);
    if (!kept.length || homeOf === undefined) return kept;
    return sendKept(kept, a.name, root, bare, homeOf, when).catch(
      (err: unknown) => {
        console.error(`sending ${a.name}'s kept work home failed`, err);
        return kept;
      },
    );
  }

  /**
   * Resumes a stopped, failed or retired report in a new session that
   * continues its conversation, so it carries on with its memory, and funds it
   * from the caller's headroom: stopping it returned its unspent budget.
   */
  async resume(caller: AgentId, name: string, amount = 0): Promise<string> {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `resume ${name}`);
    return this.revive(a, caller, self.name, amount);
  }

  /** The owner resumes the program lead, with the program's budget restored to it. */
  async resumeLead(): Promise<string> {
    const lead = programLead(this.state);
    if (!lead) throw new Refusal("The program has no lead to resume.");
    return this.revive(
      lead,
      "owner",
      "the owner",
      Math.max(0, this.settings().budget - lead.budget),
    );
  }

  /**
   * A supervisor starts a direct report in a new session: the same agent, with
   * its identity, budget, goal, reports and record, and a conversation that
   * begins from the record instead of carrying on one whose summaries have
   * gone stale. A live report's old session is stopped first, and the new
   * one's token ends the old one's access in any case.
   */
  async renew(caller: AgentId, name: string): Promise<string> {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `renew ${name}`);
    return this.renewAgent(a, caller, self.name);
  }

  /** The owner renews the program lead, as a supervisor renews a report. */
  async renewLead(): Promise<string> {
    const lead = programLead(this.state);
    if (!lead) throw new Refusal("The program has no lead to start again.");
    return this.renewAgent(lead, "owner", "the owner");
  }

  private async renewAgent(
    a: Agent,
    by: AgentId | "owner",
    byName: string,
  ): Promise<string> {
    if (a.sessionId === null)
      throw new Refusal(`${a.name} has no session yet to start again.`);
    if (a.backend === "cloud")
      throw new Refusal(
        `${a.name} runs in a cloud session, which can't be started again from here; start another agent for its work.`,
      );
    if (!LIVE.has(a.state)) return this.revive(a, by, byName, 0, true);
    await this.backendFor(a.backend).stop(a);
    this.store.append(by, {
      type: "agent.resumed",
      data: { id: a.id, by, fresh: true },
    });
    this.setState(a.id, "idle");
    await this.launch(this.agent(a.id), false, renewal(a));
    if (!LIVE.has(this.agent(a.id).state))
      return `${a.name} was stopped while it started again.`;
    return `${a.name} is starting in a new session, from its record.`;
  }

  private async revive(
    a: Agent,
    by: AgentId | "owner",
    byName: string,
    amount: number,
    fresh = false,
  ): Promise<string> {
    if (LIVE.has(a.state)) return `${a.name} is ${a.state} already.`;
    if (a.sessionId === null)
      throw new Refusal(
        `${a.name} never had a session to resume; start another agent for its work.`,
      );
    const cloud = a.backend === "cloud";
    const settings = this.settings();
    const limit = cloud ? settings.maxCloud : settings.maxLocal;
    if (this.liveCount(cloud) >= limit)
      this.refuse(
        by,
        `resume ${a.name}`,
        "concurrency",
        `${limit} ${cloud ? "cloud" : "local"} sessions are live, the program's limit`,
      );
    if (by !== "owner" && amount > 0)
      this.grant(by, this.agent(by), amount, `resume ${a.name} ${amount}`);
    if (
      cloud &&
      performance.now() - (this.contact.get(a.id) ?? -Infinity) > QUIET_MS
    ) {
      // A cloud session can't be started again from here, and resuming one
      // that no longer reaches the platform would leave an agent nobody runs.
      throw new Refusal(
        `${a.name}'s cloud session no longer reaches the platform; start another agent for its work.`,
      );
    }
    const lead =
      a.role === "project-lead" && a.project !== null ? a.project : null;
    if (lead !== null) {
      const running = Object.values(this.state.agents).find(
        (x) =>
          x.id !== a.id &&
          x.role === "project-lead" &&
          x.project === lead &&
          LIVE.has(x.state),
      );
      if (running)
        this.refuse(
          by,
          `resume ${a.name}`,
          "project",
          `${lead} already has a live lead, ${running.name}`,
        );
    }
    const was = a.state;
    this.store.append(
      by,
      this.withBudgets(by, {
        type: "agent.resumed",
        data: { id: a.id, by, ...(fresh ? { fresh: true as const } : {}) },
      }),
    );
    // Its old turn is over; its new session's program-mod reports from here.
    this.setState(a.id, "idle");
    // A project lead takes up what its project hasn't committed, as a new lead
    // would, before anything from the caller's own headroom.
    const rest = lead !== null ? projectRemainder(this.state, lead) : 0;
    if (rest > 0)
      this.store.append(
        by,
        this.withBudgets(by, {
          type: "budget.funded",
          data: { id: a.id, amount: rest, fromProject: true },
        }),
      );
    if (amount > 0)
      this.store.append(
        by,
        this.withBudgets(by, {
          type: "budget.funded",
          data: { id: a.id, amount },
        }),
      );
    // Before its session starts, whose first calls to the githost would be
    // refused; only where it was this daemon that had its account stopped.
    if (a.home === "stopped" || a.homeDue === "stopped")
      await this.tellHome(a.id, "working");
    await this.launch(this.agent(a.id), !fresh, fresh ? renewal(a) : undefined);
    if (!LIVE.has(this.agent(a.id).state))
      return `${a.name} was stopped while it resumed.`;
    // Reports it had when it stopped went to its supervisor or a successor,
    // and stay there; its memory still has them as its own.
    const moved = new Set<AgentId>();
    for (const e of this.store.of(["agent.reassigned"]))
      if (e.data.from === a.id) moved.add(e.data.id);
    const where = [...moved]
      .map((r) => this.state.agents[r])
      .filter(
        (r): r is Agent => !!r && LIVE.has(r.state) && r.supervisor !== a.id,
      )
      .map(
        (r) =>
          `${r.name} reports to ${r.supervisor === "owner" ? "the owner" : (this.state.agents[r.supervisor]?.name ?? r.supervisor)}`,
      );
    const reports = where.length
      ? ` Reports you had went elsewhere when you stopped: ${where.join(", ")}. \`whoami\` lists yours now.`
      : "";
    this.store.append("daemon", {
      type: "message.sent",
      data: {
        id: id("m_"),
        to: [a.name],
        text: `You were ${was}, and ${byName} resumed your session with its memory. Carry on toward your goal.${reports}`,
      },
    });
    const now = this.agent(a.id);
    return `Resumed ${a.name}, with $${money(headroom(now))} of headroom${paused(now) || Math.round(headroom(now) * 100) <= 0 ? "; fund it before it can do anything" : ""}.`;
  }

  fund(caller: AgentId, name: string, amount: number): string {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `fund ${name}`);
    if (!LIVE.has(a.state))
      throw new Refusal(
        `${name} is ${a.state}: resume it with \`resume\`, which can fund it at the same time.`,
      );
    // Less than nothing takes back what the report hasn't spent or handed on.
    const free = Math.max(headroom(a), 0);
    if (-amount > free)
      throw new Refusal(
        `${name} has ${money(free)} it hasn't spent or handed on, so that's the most you can take back.`,
      );
    this.grant(caller, self, amount, `fund ${name} ${amount}`);
    const was = paused(a);
    this.store.append(
      caller,
      this.withBudgets(caller, {
        type: "budget.funded",
        data: { id: a.id, amount },
      }),
    );
    this.afterBudget(a.id, was, self.name);
    return `${name} now has a budget of ${money(this.agent(a.id).budget)}.`;
  }

  send(caller: AgentId, given: string[], text: string): string {
    this.live(caller);
    const self = this.agent(caller);
    // A name arrives as a model wrote it: stray spaces or a leading "@" are
    // its typing, not part of the name.
    const to = given.map((n) => n.trim().replace(/^@/, ""));
    // The owner and the program's colleagues read what they're sent in the log.
    const outside = (n: string) => n === "owner" || this.colleague(n);
    const unknown = to.filter(
      (n) => !outside(n) && !agentByName(this.state, n),
    );
    // Quoted as received, so a name that differs only in an invisible way
    // (a lookalike hyphen, say) shows why it didn't match.
    if (unknown.length)
      throw new Refusal(
        `No agent named ${unknown.map((n) => JSON.stringify(n)).join(", ")}.`,
      );
    const state = (n: string) => agentByName(this.state, n)!.state;
    const moved = to.flatMap((n) => (outside(n) ? [] : this.movedNote(n)));
    const gone = to.filter(
      (n) =>
        !outside(n) &&
        !LIVE.has(state(n)) &&
        state(n) !== "failed" &&
        !this.movedNote(n).length,
    );
    const failed = to.filter((n) => !outside(n) && state(n) === "failed");
    this.store.append(self.id, {
      type: "message.sent",
      data: { id: id("m_"), to, text },
    });
    const notes = [
      ...moved,
      ...(gone.length
        ? [
            `${gone.join(", ")} ${gone.length > 1 ? "are" : "is"} not running and won't receive it`,
          ]
        : []),
      ...(failed.length
        ? [
            `${failed.join(", ")} failed, and ${failed.length > 1 ? "get" : "gets"} it if resumed`,
          ]
        : []),
    ];
    return notes.length ? `Sent, but ${notes.join("; ")}.` : "Sent.";
  }

  project(
    caller: AgentId,
    name: string,
    budget: number,
    purpose: string,
  ): string {
    this.live(caller);
    const self = this.agent(caller);
    if (self.role !== "program-lead")
      this.refuse(
        caller,
        `project ${name}`,
        "authority",
        "only the program lead proposes projects",
      );
    if (this.state.projects[name])
      this.refuse(
        caller,
        `project ${name}`,
        "name",
        `a project named ${name} exists`,
      );
    this.grant(caller, self, budget, `project ${name}`);
    this.store.append(caller, {
      type: "project.created",
      data: {
        project: {
          name,
          budget,
          purpose,
          createdBy: caller,
          createdAt: new Date().toISOString(),
          approvedAt: null,
        },
      },
    });
    // The owner may have granted the lead the authority to start projects; a
    // project the owner asked for, or the lead judged right, then starts at once.
    if (this.settings().leadStartsProjects === true) {
      this.store.append(caller, {
        type: "project.approved",
        data: { name, budget },
      });
      return `Started ${name}, under the authority the owner granted you to start projects. Spawn its lead.`;
    }
    return `Proposed ${name}. The owner approves it out of band; spawn its lead once status shows it approved.`;
  }

  /**
   * What has arrived for the agent that its current session hasn't been handed
   * yet. Items stay in the inbox until `ack`: handing one over isn't delivering
   * it, since the session can end before it takes the item in.
   */
  inbox(caller: AgentId): InboxReply {
    const a = this.agent(caller);
    let handed = this.handed.get(caller);
    if (!handed) this.handed.set(caller, (handed = new Set()));
    const items = (this.state.inbox[caller] ?? []).filter(
      (i) => !handed.has(i.id),
    );
    for (const i of items) handed.add(i.id);
    // A session the platform has stopped answers without the model: a cloud
    // session can't be ended from here.
    return { items, exhausted: !LIVE.has(a.state) || paused(a), goal: a.goal };
  }

  /** The session has taken these items in: they leave the inbox. */
  ack(caller: AgentId, items: string[]): void {
    const box = new Map((this.state.inbox[caller] ?? []).map((i) => [i.id, i]));
    const taken = items.filter((i) => box.has(i));
    if (!taken.length) return;
    // Waiting for the model's response, which the transcript shows, unless
    // it was read there already.
    const { unseen, seen } = this.sessions();
    const list = unseen.get(caller) ?? [];
    const early = this.early.get(caller) ?? [];
    const answered = new Map<string, TranscriptRef>();
    for (const i of taken) {
      const item = box.get(i)!;
      const text = item.kind === "goal" ? goalText(item.condition) : item.text;
      const at = early.findIndex((p) => submitted(p.text, text));
      if (at >= 0) answered.set(i, early.splice(at, 1)[0]!.reply);
      else list.push({ id: i, text });
    }
    unseen.set(caller, list);
    this.store.append("daemon", {
      type: "inbox.delivered",
      data: { to: caller, items: taken },
    });
    for (const [i, reply] of answered) {
      seen.add(i);
      this.store.append("daemon", {
        type: "inbox.seen",
        data: { to: caller, items: [i], inSession: reply },
      });
    }
  }

  /** The program repository, which roles and the program's instructions are read from. */
  repository: ProgramRepository | null = null;

  /** The program's folder, where its kept transcripts are; null where none are kept. */
  programRoot: string | null = null;

  /** Reads the record, off the daemon's own thread. */
  reader: Reader | null = null;

  async log(caller: AgentId, query: LogQuery): Promise<string> {
    this.agent(caller);
    if (this.reader === null)
      throw new Refusal("This platform's log can't be read.");
    return await this.reader.read({
      kind: "log",
      agents: Object.values(this.state.agents).map(({ id, name }) => ({
        id,
        name,
      })),
      query,
    });
  }

  async transcript(caller: AgentId, query: TranscriptQuery): Promise<string> {
    this.agent(caller);
    const a = agentByName(this.state, query.agent);
    if (!a) throw new Refusal(`No agent is named ${query.agent}.`);
    if (this.programRoot === null || this.reader === null)
      throw new Refusal("This platform keeps no transcripts.");
    return await this.reader.read({
      kind: "transcript",
      dir: keptTranscripts(this.programRoot, a.name),
      query,
    });
  }

  /**
   * What the agent's session adds to its system prompt, read afresh each time
   * the prompt is composed, at the session's start and after each compaction,
   * so a change to its role on `main` reaches it: its role, `roles/<role>.md`
   * without its front matter; the platform's part, which no role can drop; and
   * the program's `CLAUDE.md`.
   *
   * Everything is read at one commit of `main`, the roles at one of their own
   * repository's where they live elsewhere, and what the session was given is
   * recorded whenever it differs from what that session had: the commits,
   * the platform's own version and a digest of the text. So the log says what
   * an agent knew when it decided, and the repository can show it again.
   */
  guide(caller: AgentId): string {
    const a = this.agent(caller);
    const main = this.repository?.main() ?? null;
    const repo = this.repository?.rolesRepo ?? "program";
    const rolesAt =
      repo === "program" ? main : (this.repository?.main(repo) ?? null);
    const text = this.composeGuide(a, main ?? undefined, rolesAt ?? undefined);
    const digest = createHash("sha256").update(text).digest("hex").slice(0, 16);
    if (this.served.get(caller) !== digest) {
      this.served.set(caller, digest);
      this.store.append(caller, {
        type: "prompt.composed",
        data: {
          id: caller,
          role: roleOf(a),
          commit: main,
          ...(repo === "program" ? {} : { roles: { repo, commit: rolesAt } }),
          platform: platformVersion(),
          digest,
        },
      });
    }
    return text;
  }

  /** The digest of the guide each agent's current session was last given. */
  private readonly served = new Map<AgentId, string>();

  /**
   * The guide, read at commit `at` of the program repository, its roles at
   * commit `rolesAt` of the repository that holds them. A program with no
   * `roles/` there was founded before programs defined their roles, and its
   * agents keep the platform's guides they started with, as does an agent in
   * one of the platform's three roles whose file the program hasn't written.
   */
  private composeGuide(
    a: Agent,
    at: string | undefined,
    rolesAt: string | undefined,
  ): string {
    const name = roleOf(a);
    // A cloud session reads the program's CLAUDE.md from its clone; any other
    // loads no settings from its clone, where agents could put hooks, so it
    // gets the program's instructions here, as they stand on main.
    const program =
      a.backend === "cloud"
        ? null
        : (this.repository?.programContext(at) ?? null);
    // Likewise each deliverable's own instructions, which Claude Code reads
    // only from the working directory and above, and the deliverables are
    // cloned beside it.
    const deliverables =
      a.backend === "cloud"
        ? []
        : (this.repository?.deliverableContexts() ?? []);
    const withProgram = (text: string) =>
      [
        text,
        ...(program !== null && program !== ""
          ? [
              `# The program's instructions (CLAUDE.md on main of the program repository)\n\n${program}`,
            ]
          : []),
        ...deliverables.map(
          (d) =>
            `# ${d.repo}'s instructions (${d.file} on main of ${d.repo}, for work in your clone of it)\n\n${d.text}`,
        ),
      ].join("\n\n");
    const roles = this.repository?.roles(rolesAt) ?? null;
    if (roles === null)
      return withProgram(
        readFileSync(new URL(`without-roles/${a.role}.md`, GUIDES), "utf8"),
      );

    const file = this.repository!.role(name, rolesAt);
    // A program that has begun defining roles may not have written all three of
    // the platform's own yet: an agent in one of those keeps the platform's
    // guide rather than being left with only its brief.
    if (file === null && name === DEFAULT_ROLE[a.role])
      return withProgram(
        readFileSync(new URL(`without-roles/${a.role}.md`, GUIDES), "utf8"),
      );
    const platform = readFileSync(
      new URL("platform.md", GUIDES),
      "utf8",
    ).trimEnd();
    const where =
      file === null
        ? `**Your role** is \`${name}\`, and \`roles/${name}.md\` is no longer on \`main\` of ${this.rolesHome()}, so your brief is your guide.`
        : `**Your role** is \`${name}\`. The guidance before this part is \`roles/${name}.md\` on \`main\` of ${this.rolesHome()}, loaded when your session starts and after each compaction, so a change to it there reaches every session in the role.`;
    // The owner starts the one program lead; any other role can be a report's.
    const open = roles.filter((r) => r.name !== DEFAULT_ROLE["program-lead"]);
    const choices =
      a.depth < (this.state.settings?.maxDepth ?? 0) && open.length
        ? ` The roles a report can be started in:\n${open.map((r) => `- \`${r.name}\`${r.description !== null && r.description !== "" ? `: ${r.description}` : ""}`).join("\n")}`
        : "";
    const role = file === null ? "" : `${frontMatter(file).body.trimEnd()}\n\n`;
    return withProgram(`${role}${platform}\n\n${where}${choices}`);
  }

  meter(
    caller: AgentId,
    report: { usage?: Usage; state?: "working" | "idle" },
  ): { exhausted: boolean } {
    const a = this.agent(caller);
    if (report.usage) {
      const counts = [
        report.usage.input_tokens,
        report.usage.output_tokens,
        report.usage.cache_read_input_tokens,
        report.usage.cache_creation_input_tokens,
        report.usage.ephemeral_5m_input_tokens ?? 0,
        report.usage.ephemeral_1h_input_tokens ?? 0,
      ];
      if (!counts.every((n) => Number.isInteger(n) && n >= 0))
        throw new Refusal(
          "Usage counts are whole numbers of tokens, never negative.",
        );
      const cost = costOf(report.usage);
      const was = paused(a);
      const wasLow = runningLow(a);
      this.store.append(caller, {
        type: "usage.metered",
        data: { id: caller, usage: report.usage, cost },
      });
      // Once, before it pauses, while funding it still saves the interruption.
      const left = this.agent(caller);
      if (LIVE.has(left.state) && !wasLow && runningLow(left) && !paused(left))
        this.tellSupervisor(
          left,
          `${left.name} is running low: $${money(headroom(left))} is left of the $${money(left.budget - left.delegated)} it can spend itself. When that's gone it pauses, whatever it's in the middle of, until it's funded.`,
        );
      this.afterBudget(caller, was, "The platform");
    }
    if (report.state) this.setState(a.id, report.state);
    const now = this.agent(caller);
    return { exhausted: !LIVE.has(now.state) || paused(now) };
  }
}

/** How many of an agent's prompts wait for their delivery to be recorded. */
const EARLY = 50;

/** A goal as the program-mod puts it into a session (`program-mod/hooks/register.ts`). */
function goalText(condition: string): string {
  return `Your goal is now: ${condition}`;
}

/**
 * Whether the program-mod submitted `prompt` for an inbox item carrying
 * `text`: the owner's words bare, as typed, and anything else under a line
 * naming its sender (`program-mod/hooks/register.ts`).
 */
function submitted(prompt: string, text: string): boolean {
  const own = text.trim();
  return prompt === own || prompt.endsWith(`\n\n${own}`);
}

/** A path and its real path, which lsof reports. */
async function aliases(path: string): Promise<string[]> {
  const real = await realpath(path).catch(() => path);
  return real === path ? [path] : [path, real];
}

/** Who uses a folder, in a few words for the record. */
function describeUsers(users: User[]): string {
  const shown = users
    .slice(0, 2)
    .map(
      (u) =>
        `pid ${u.pid} ${u.command.length > 80 ? u.command.slice(0, 80) + "…" : u.command} (${u.how})`,
    );
  return (
    shown.join("; ") + (users.length > 2 ? `; ${users.length - 2} more` : "")
  );
}

/** A size on disk, as du counts it. */
function size(bytes: number): string {
  if (bytes >= 2 ** 30) return `${(bytes / 2 ** 30).toFixed(1)} GB`;
  if (bytes >= 2 ** 20) return `${Math.round(bytes / 2 ** 20)} MB`;
  return `${Math.max(1, Math.round(bytes / 2 ** 10))} KB`;
}

/** What an ended agent left unpushed and the platform kept, for the supervisor that ended it. */
function keptLine(kept: KeptWork[]): string {
  if (!kept.length) return "";
  return ` It left work it hadn't pushed, which the platform kept: ${kept.map((k) => `${k.repo} \`${k.sent ?? k.ref}\` (${k.what})${k.unsent !== undefined ? `, kept only on the platform's copy as \`${k.ref}\`: its home refused it (${k.unsent})` : ""}`).join("; ")}. Fetch a ref by name to read it.`;
}

/**
 * The first message of an agent's new session: that it is one, where its
 * memory is, and the brief it was started with. The record carries the rest.
 */
/**
 * A renewed session's first message: who it is, its goal as it stands now,
 * and that the record holds where things are. Not the brief it was started
 * with: that was written for a beginning long past, and replayed it reads as
 * current, sending the new session back to the start. The brief stays in
 * `whoami` for whoever wants its history.
 */
function renewal(a: Agent): string {
  return [
    `You are ${a.name}, in a new session. Your earlier sessions have ended. Where things stand is in the program repository and the records of the work, not in this conversation: read the record before you act on anything that turns on it.`,
    ...(a.goal !== null && a.goal !== "" ? ["", `Your goal: ${a.goal}`] : []),
  ].join("\n");
}
