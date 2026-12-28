import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import {
  appendFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  rmdir,
  statfs,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";

import type { HomeState } from "@ap/shared";
import { parseJson } from "./json.ts";

const execFileAsync = promisify(execFile);

/**
 * How long after an agent ends the platform leaves its folder alone, so one
 * resumed soon after it stopped or failed doesn't pay a rebuild. A retired
 * agent handed its work on, and seldom comes back.
 */
export const GRACE_MS = 6 * 3600_000;
export const RETIRED_GRACE_MS = 30 * 60_000;
/**
 * Below this much free space on the program's volume, every ended agent's
 * folder waits only `PRESSED_GRACE_MS`: a full disk stops every agent's
 * builds, which costs far more than one resumed agent's rebuild. The disk is
 * the owner's too, and their own work has taken 12 GB in half an hour, so this
 * leaves room for that while the pass catches up.
 */
export const PRESSURE_BYTES = 40 * 2 ** 30;
export const PRESSED_GRACE_MS = 30 * 60_000;
/**
 * When ended agents' folders don't free enough, build output that idle agents
 * hold is reclaimed too (`regenerable`), largest first, until the volume has
 * this much more free than `PRESSURE_BYTES`: enough that the next pass isn't
 * due within the hour, while most idle agents keep their warm builds.
 */
export const RELIEF_BYTES = 10 * 2 ** 30;
/** Under pressure that persists, how long after a pass over idle agents' folders the next waits. */
export const IDLE_PASS_MS = 10 * 60_000;
/**
 * Below this much free space, a disk about to fill stops every agent's builds,
 * so the pass takes from working agents too, not only idle ones, and takes
 * what agents left in their temporary folders and haven't touched for
 * `STALE_TMP_MS`. A folder anything is using still stays.
 */
export const CRITICAL_BYTES = 8 * 2 ** 30;
/**
 * How long a temporary file goes untouched before a pass takes it: what git
 * left behind in a clone (`gitLeftovers`), and, in a critical pass, what an
 * agent left in its temporary folder.
 */
export const STALE_TMP_MS = 3 * 3600_000;
/**
 * What a critical pass takes from a live agent's temporary folder is at least
 * this big. The pass is there for space, and the small things in that folder
 * are often its session's own: the certificate and git settings its commands
 * use lie there untouched for as long as it runs.
 */
export const LEAST_TMP_BYTES = 10 * 2 ** 20;

/** Where agents' folders and the bare repositories are: the program's `Workspace`. */
export interface AgentFolders {
  agents: string;
  repos: string;
  /** The deliverable repositories, each cloned into every agent's folder beside the program repository. */
  deliverables(): string[];
  /** A repository's home on a githost, once it has moved there: where agents running there reach it. */
  homeOf?(repo: string): string | null;
  /** Whether the agent has an account on the program's githost that follows it. */
  hasHome?(name: string): boolean;
  /** Has that account follow what became of the agent here; rejects when the githost didn't do it. */
  tellHome?(name: string, state: HomeState): Promise<void>;
}

/** What one pass over an agent's folder took and left, paths relative to the folder. */
export interface Reclaimed {
  /** Build output, the temporary folder's contents, and clones, with the space each took on disk. */
  removed: Array<{
    path: string;
    kind: "build" | "tmp" | "clone";
    bytes: number;
  }>;
  /** Clones kept whole, apart from their build output, because they hold work: what work. */
  kept: Array<{ path: string; reason: string }>;
}

/** Free space on the volume holding `dir`, in bytes. */
export async function freeBytes(dir: string): Promise<number> {
  const s = await statfs(dir);
  return s.bavail * s.bsize;
}

/**
 * Reclaims what an ended agent's folder holds that can be rebuilt or
 * recovered, and nothing else:
 * - build output git doesn't track, anywhere in the folder (`isBuildOutput`);
 * - everything in its temporary folder, `tmp/`;
 * - what interrupted git commands left in any repository (`gitLeftovers`);
 * - the clones the platform made (`clones`: the program repository and the
 *   deliverables) that hold no work: no uncommitted files, no commit the
 *   platform's bare repository lacks, no stash, no linked worktree, no merge
 *   or rebase in progress and no other clone in the folder borrowing its
 *   objects. What git ignores and can't restore, once the build output is
 *   gone, is set aside in `.session/reclaimed/` rather than keeping the clone
 *   whole: a local database, a deploy's staged output, an agent's notes in an
 *   ignored folder. A resumed agent gets a fresh clone (`Workspace.prepare`),
 *   on the branches recorded there, with what was set aside back in place.
 *
 * `.session/` stays, and so does anything else the agent left in its folder.
 * Nothing outside the folder is touched: symlinks are never followed, and
 * whatever goes is first renamed into `.reclaiming/` inside the folder, so an
 * interrupted pass leaves nothing half-deleted under its own name. `ended` is
 * asked before each removal, and the pass stops once the agent is live again.
 */
export async function reclaim(
  root: string,
  clones: string[],
  bare: (repo: string) => string,
  ended: () => boolean,
): Promise<Reclaimed> {
  const out: Reclaimed = { removed: [], kept: [] };
  const trash = join(root, ".reclaiming");
  await erase(trash);
  const discard = async (
    path: string,
    kind: Reclaimed["removed"][number]["kind"],
  ): Promise<void> => {
    // Left for the next pass, after this agent's next end, when it fails.
    const bytes = await remove(root, path);
    if (bytes !== null)
      out.removed.push({ path: relative(root, path), kind, bytes });
  };

  const { found, repos } = await findBuildOutput(root, false);
  for (const { path: dir } of found) {
    if (!ended()) return out;
    await discard(dir, "build");
  }
  for (const path of await gitLeftovers(repos, Date.now() - STALE_TMP_MS)) {
    if (!ended()) return out;
    await discard(path, "tmp");
  }
  const tmp = join(root, "tmp");
  for (const name of await readdir(tmp).catch(() => [])) {
    if (!ended()) return out;
    await discard(join(tmp, name), "tmp");
  }
  for (const repo of clones) {
    const dir = join(root, repo);
    const st = await lstat(join(dir, ".git")).catch(() => null);
    if (st?.isDirectory() !== true) continue;
    const borrower = await borrowerOf(dir, repos);
    if (borrower !== null) {
      out.kept.push({
        path: repo,
        reason: `${relative(root, borrower)} borrows its objects`,
      });
      continue;
    }
    const work = await holdsWork(dir, bare(repo));
    if (typeof work === "string") {
      out.kept.push({ path: repo, reason: work });
      continue;
    }
    if (!ended()) return out;
    await mkdir(join(root, ".session", "reclaimed"), { recursive: true });
    if (work.ignored.length) {
      const failed = await setAside(dir, work.ignored, asideOf(root, repo));
      if (failed !== null) {
        out.kept.push({
          path: repo,
          reason: `ignored files that couldn't be set aside (${failed})`,
        });
        continue;
      }
    }
    await writeFile(
      join(root, ".session", "reclaimed", `${repo}.json`),
      JSON.stringify(await heads(dir)) + "\n",
    );
    await discard(dir, "clone");
    // Not removed after all: what was set aside goes back where it was.
    if (existsSync(dir)) restoreAside(dir, asideOf(root, repo));
  }
  await erase(trash);
  return out;
}

/**
 * Does `act` to a folder that's going away, and again with its folders made
 * writable if that fails: nothing can be moved or removed from a folder its
 * owner may not write, such as agents' tests leave behind. Only folders are
 * changed: a file may be another clone's too, by a hard link.
 */
async function insist(path: string, act: () => Promise<void>): Promise<void> {
  try {
    await act();
  } catch {
    const each = ["-type", "d", "-exec", "chmod", "u+rwx", "{}", ";"];
    await execFileAsync("find", [path, ...each]);
    await act();
  }
}

/** Deletes a folder with everything in it. */
const erase = (path: string): Promise<void> =>
  insist(path, () => rm(path, { recursive: true, force: true, maxRetries: 3 }));

/**
 * Removes `path`, in the agent's folder `root`, by renaming it into
 * `.reclaiming/` there first, and returns the space it took on disk, or null
 * when it couldn't. Once renamed it is out of reach of anything that opens it
 * by name, so a build starting then makes a fresh one.
 */
export async function remove(
  root: string,
  path: string,
): Promise<number | null> {
  try {
    const trash = join(root, ".reclaiming");
    await mkdir(trash, { recursive: true });
    const to = join(trash, randomBytes(6).toString("hex"));
    await insist(path, () => rename(path, to));
    const bytes = await sizeOf(to);
    await erase(to);
    // Gone once empty, unless another removal is under way.
    await rmdir(trash).catch(() => {});
    return bytes;
  } catch (err) {
    console.error(`reclaiming ${path} failed`, err);
    return null;
  }
}

/** Where `reclaim` sets aside the ignored files of the agent's clone of `repo`, and the list of them beside it. */
export function asideOf(root: string, repo: string): string {
  return join(root, ".session", "reclaimed", `${repo}.ignored`);
}

/**
 * Moves each of `paths`, relative to the clone `dir`, to the same place under
 * `aside`, and lists them in `${aside}.json` for `restoreAside`. Renames stay
 * on the volume, so it costs no copying, and a symlink moves as a link.
 * Returns null, or the path it couldn't move, after putting back the ones it
 * had.
 */
async function setAside(
  dir: string,
  paths: string[],
  aside: string,
): Promise<string | null> {
  const moved: string[] = [];
  for (const p of paths) {
    try {
      await mkdir(dirname(join(aside, p)), { recursive: true });
      await rename(join(dir, p), join(aside, p));
      moved.push(p);
    } catch (err) {
      console.error(`setting ${p} aside failed`, err);
      for (const m of moved)
        await rename(join(aside, m), join(dir, m)).catch(() => {});
      return p;
    }
  }
  await writeFile(`${aside}.json`, JSON.stringify(moved) + "\n");
  return null;
}

/**
 * Puts back in the clone `dir` what `setAside` moved out of it: in a fresh
 * clone, for the agent resumed, and in the same clone when it couldn't be
 * removed after all. A listed path the checkout already has stays in `aside`,
 * for the agent to find, so a file the repository has since started tracking
 * wins.
 */
export function restoreAside(dir: string, aside: string): void {
  const list = `${aside}.json`;
  if (!existsSync(list)) return;
  try {
    const read = parseJson(readFileSync(list, "utf8"));
    if (!Array.isArray(read)) throw new Error(`${list} is not a list of paths`);
    let left = false;
    for (const p of read) {
      if (typeof p !== "string") continue;
      const to = join(dir, p);
      if (existsSync(to) || !existsSync(join(aside, p))) {
        left ||= existsSync(join(aside, p));
        continue;
      }
      mkdirSync(dirname(to), { recursive: true });
      renameSync(join(aside, p), to);
    }
    rmSync(list);
    if (!left) rmSync(aside, { recursive: true, force: true });
  } catch (err) {
    console.error(`restoring what was set aside in ${aside} failed`, err);
  }
}

/** Build output in a live agent's folder, or temporary files left in it, with the folder it belongs to and the space it takes. */
export interface Regenerable {
  path: string;
  /**
   * Where a process working may be using it: the repository holding it, or the
   * folder it sits in outside any repository. In the agent's temporary folder,
   * the run's own folder at the top of it.
   */
  home: string;
  bytes: number;
  kind: "build" | "tmp";
}

/**
 * The build output in a live agent's folder that its next build regenerates
 * by itself, largest first: what `reclaim` takes from an ended agent's folder,
 * less what the agent's commands run from. Dependencies (`node_modules`, a
 * Python environment, `.tox`) stay, since without them the next build fails
 * until the agent reinstalls them; `node_modules/.cache` goes. Its temporary
 * folder is searched too, for test instances' output, but only build output
 * there goes: the rest may be its session's own. What interrupted git commands
 * left in its repositories before `staleBefore` goes too (`gitLeftovers`).
 * With `critical`, what sits at the top of its temporary folder, takes
 * `LEAST_TMP_BYTES` or more and has had nothing in it changed since then goes
 * whole, as a system's own cleaner of temporary files takes what nobody has
 * touched for a while: test instances' state and scratch clones that a run
 * left behind.
 */
export async function regenerable(
  root: string,
  staleBefore: number,
  critical: boolean,
): Promise<Regenerable[]> {
  const out: Regenerable[] = [];
  const stale: string[] = [];
  if (critical) {
    const tmp = join(root, "tmp");
    for (const e of await readdir(tmp, { withFileTypes: true }).catch(
      () => [],
    )) {
      const path = join(tmp, e.name);
      if (e.isSymbolicLink() || (await changedSince(path, staleBefore)))
        continue;
      const bytes = await sizeOf(path);
      if (bytes < LEAST_TMP_BYTES) continue;
      stale.push(path);
      out.push({ path, home: path, bytes, kind: "tmp" });
    }
  }
  const gone = (path: string) =>
    stale.some((t) => path === t || path.startsWith(t + sep));
  const { found, repos } = await findBuildOutput(root, true);
  for (const f of found)
    if (!gone(f.path))
      out.push({ ...f, bytes: await sizeOf(f.path), kind: "build" });
  // Its own home: git running in the clone isn't using what an earlier git left.
  for (const path of await gitLeftovers(repos, staleBefore))
    if (!gone(path))
      out.push({ path, home: path, bytes: await sizeOf(path), kind: "tmp" });
  return out.sort((a, b) => b.bytes - a.bytes);
}

/**
 * The packs that interrupted git commands left half-written in `repos`, with
 * nothing written to them since `staleBefore`. A fetch or repack writes a pack
 * under a temporary name and renames it once whole, so one cut off (an agent's
 * turn ending, a full disk) leaves up to the whole repository's size behind.
 * Git never reads these, and deletes them itself only when it next prunes.
 */
async function gitLeftovers(
  repos: string[],
  staleBefore: number,
): Promise<string[]> {
  const out: string[] = [];
  for (const repo of repos) {
    const packs = join(repo, ".git", "objects", "pack");
    // A worktree's `.git` is a file, and a linked folder is another repository's.
    if ((await lstat(packs).catch(() => null))?.isDirectory() !== true)
      continue;
    for (const name of await readdir(packs).catch(() => [])) {
      if (!/^(tmp_(pack|idx|rev)_|\.tmp-)/.test(name)) continue;
      const path = join(packs, name);
      const st = await lstat(path).catch(() => null);
      if (st?.isFile() === true && st.mtimeMs < staleBefore) out.push(path);
    }
  }
  return out;
}

/**
 * Whether anything at or under `path` has changed since `since`, links not
 * followed. A socket counts as changed however old it is: nothing is written
 * to it while a process listens there, and `lsof` names one by the path it was
 * bound with, often a relative one, so `usersOf` doesn't find it in use.
 */
async function changedSince(path: string, since: number): Promise<boolean> {
  const st = await lstat(path).catch(() => null);
  if (!st) return false;
  if (st.mtimeMs >= since || st.isSocket()) return true;
  if (!st.isDirectory()) return false;
  for (const name of await readdir(path).catch(() => []))
    if (await changedSince(join(path, name), since)) return true;
  return false;
}

/** Folders at the top of an agent's folder that are never build output: its session's controls, and what `reclaim` handles itself. */
const OWN = new Set([".session", "tmp", ".reclaiming"]);
/** The same for a live agent, whose temporary folder `reclaim` doesn't empty. */
const LIVE_OWN = new Set([".session", ".reclaiming"]);
/** Rebuilt by a tool, but what a live agent's commands run from: removing them breaks its next build rather than slowing it. */
const RUN_FROM = new Set(["node_modules", ".tox"]);
/** Folders that hold only what a tool regenerates: dependencies, compiler output and caches. */
const REBUILT = new Set([
  "node_modules",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".astro",
  ".turbo",
  ".parcel-cache",
  ".nyc_output",
  "coverage",
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  ".tox",
  ".gradle",
]);
/** Folders that are output by convention only, taken when the repository says so by ignoring them. */
const IGNORED_OUTPUT = new Set(["dist", "build", "out"]);

/**
 * The build output in an agent's folder, outermost first: folders git doesn't
 * track that a tool rebuilds. Some names say so on their own (`REBUILT`);
 * `target` does beside a `Cargo.toml` or `pom.xml`; any folder carrying the
 * standard `CACHEDIR.TAG` (Cargo writes one into `target/`), and a Python
 * virtual environment (`pyvenv.cfg`), say so themselves; and `dist`, `build`
 * and `out` count when their repository ignores them. Inside a repository, a
 * folder holding anything tracked is never build output, whatever its name.
 * For a `live` agent, what its commands run from (`RUN_FROM`, a virtual
 * environment) is left whole and not searched, apart from `node_modules/.cache`.
 * `repos` are the repositories it came across, build output aside. In the
 * agent's temporary folder, output's home is the whole of the run's folder at
 * the top of it: a run that lays several trees side by side, as an upgrade
 * test does the old version's and the new one's, works in one while it still
 * needs another.
 */
async function findBuildOutput(
  root: string,
  live: boolean,
): Promise<{
  found: Array<{ path: string; home: string }>;
  repos: string[];
}> {
  const found: Array<{ path: string; home: string }> = [];
  const repos: string[] = [];
  const own = live ? LIVE_OWN : OWN;
  const walk = async (
    dir: string,
    repo: string | null,
    depth: number,
  ): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const names = new Set(entries.map((e) => e.name));
    const here = names.has(".git") ? dir : repo;
    if (here === dir) repos.push(dir);
    const [top, run] = relative(root, dir).split(sep);
    const home =
      top === "tmp" && run !== undefined ? join(root, top, run) : (here ?? dir);
    for (const e of entries) {
      // A Dirent for a symlink is never a directory: links aren't followed.
      if (
        !e.isDirectory() ||
        e.name === ".git" ||
        (depth === 0 && own.has(e.name))
      )
        continue;
      const path = join(dir, e.name);
      if (
        live &&
        (RUN_FROM.has(e.name) || existsSync(join(path, "pyvenv.cfg")))
      ) {
        const cache = join(path, ".cache");
        if (
          e.name === "node_modules" &&
          (await lstat(cache).catch(() => null))?.isDirectory() === true &&
          (await isBuildOutput(cache, ".cache", new Set(), here))
        )
          found.push({ path: cache, home });
        continue;
      }
      if (await isBuildOutput(path, e.name, names, here))
        found.push({ path, home });
      else if (depth < 24) await walk(path, here, depth + 1);
    }
  };
  await walk(root, null, 0);
  return { found, repos };
}

async function isBuildOutput(
  path: string,
  name: string,
  siblings: Set<string>,
  repo: string | null,
): Promise<boolean> {
  const marked =
    REBUILT.has(name) ||
    (name === ".cache" && basename(dirname(path)) === "node_modules") ||
    (name === "target" &&
      (siblings.has("Cargo.toml") || siblings.has("pom.xml"))) ||
    existsSync(join(path, "CACHEDIR.TAG")) ||
    existsSync(join(path, "pyvenv.cfg"));
  if (!marked && !IGNORED_OUTPUT.has(name)) return false;
  if (repo === null) return marked;
  const rel = relative(repo, path);
  try {
    if (await gitOut(repo, "ls-files", "-z", "--", rel)) return false;
    if (marked) return true;
    await gitOut(repo, "check-ignore", "-q", "--", rel);
    return true;
  } catch {
    // Not ignored, or git can't say: leave it.
    return false;
  }
}

/**
 * The first of `repos` that keeps part of its history in the clone at `dir`
 * alone, as `git clone --shared` or `--reference` leaves it, or null. Without
 * `dir`, git can't read that repository any more.
 */
async function borrowerOf(
  dir: string,
  repos: string[],
): Promise<string | null> {
  const lent = await realpath(join(dir, ".git", "objects")).catch(() => null);
  if (lent === null) return null;
  for (const repo of repos) {
    const objects = join(repo, ".git", "objects");
    const listed = await readFile(
      join(objects, "info", "alternates"),
      "utf8",
    ).catch(() => "");
    for (const line of listed.split("\n").filter(Boolean)) {
      // Git reads a relative path from the borrower's own objects folder.
      const from = await realpath(resolve(objects, line)).catch(() => null);
      if (from === lent) return repo;
    }
  }
  return null;
}

/**
 * The work a clone holds that a fresh clone wouldn't have, or null when it
 * holds none. A commit counts as on the remote when the platform's bare
 * repository has it under any ref, `refs/archive/` included, which keeps every
 * tip a push rewound or deleted: the clone's own remote-tracking refs can be
 * stale, and the bare repository can't be.
 */
async function holdsWork(
  dir: string,
  bare: string,
): Promise<string | { ignored: string[] }> {
  try {
    for (const f of [
      "MERGE_HEAD",
      "CHERRY_PICK_HEAD",
      "REVERT_HEAD",
      "BISECT_LOG",
      "rebase-merge",
      "rebase-apply",
    ]) {
      if (existsSync(join(dir, ".git", f)))
        return "a merge, rebase or bisect in progress";
    }
    if (await gitOut(dir, "for-each-ref", "--count=1", "refs/stash"))
      return "stashed changes";
    const worktrees = (await gitOut(dir, "worktree", "list", "--porcelain"))
      .split("\n\n")
      .filter((w) => w.trim() !== "" && !/^prunable/m.test(w));
    if (worktrees.length > 1) return "linked worktrees";
    const status = await withBorrowed(dir, async (b) =>
      (
        await gitOut(
          b.scratch,
          { raw: true, env: b.env },
          "status",
          "--porcelain=v1",
          "-z",
          "--untracked-files=normal",
          "--ignored=traditional",
        )
      )
        .split("\0")
        .filter(Boolean),
    );
    const changed = status.filter((l) => !l.startsWith("!! "));
    if (changed.length)
      return `uncommitted changes (${changed
        .slice(0, 3)
        .map((l) => l.slice(3))
        .join(", ")}${changed.length > 3 ? ", …" : ""})`;
    // Ignored files git can't restore don't keep the clone: they are set aside
    // (`setAside`), and the next clone gets them back (`restoreAside`).
    const ignored = status.map((l) => l.slice(3).replace(/\/$/, ""));
    const refs = (
      await gitOut(
        dir,
        "for-each-ref",
        "--format=%(refname:short) %(objectname) %(*objectname)",
        "refs/heads",
        "refs/tags",
      )
    )
      .split("\n")
      .filter(Boolean);
    const tips = new Map<string, string>();
    for (const line of refs) {
      const [name, obj, peeled] = line.split(" ");
      tips.set(peeled !== undefined && peeled !== "" ? peeled : obj!, name!);
    }
    const head = await gitOut(
      dir,
      "rev-parse",
      "--verify",
      "--quiet",
      "HEAD",
    ).catch(() => "");
    if (head && !tips.has(head)) tips.set(head, "HEAD");
    const missing: string[] = [];
    for (const [sha, name] of tips) {
      const there = await gitOut(
        bare,
        "for-each-ref",
        "--count=1",
        "--contains",
        sha,
      ).catch(() => "");
      if (!there) missing.push(name);
    }
    if (missing.length)
      return `commits not on the remote (${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ", …" : ""})`;
    return { ignored };
  } catch (err) {
    return `a repository git couldn't read (${err instanceof Error ? err.message.split("\n")[0] : String(err)})`;
  }
}

/** Work an ended agent's clone held that the platform's bare repository lacked, now kept there under `ref`. */
export interface KeptWork {
  repo: string;
  ref: string;
  sha: string;
  /** A local branch whose tip was never pushed, or the working tree's uncommitted changes, committed onto HEAD. */
  what: string;
  /** Where it was sent on the repository's home on a githost, when it has one and took it. */
  sent?: string;
  /** Why the home didn't take it, when it refused. */
  unsent?: string;
}

/** Untracked files larger than this stay out of a kept working tree: they are data or output, not work in progress. */
const KEEP_MAX_FILE = 25 * 2 ** 20;

/**
 * Keeps what an agent's clones held that the program can't otherwise reach,
 * the moment the agent ends: in each clone, every local branch whose tip the
 * platform's bare repository lacks, and the working tree's changes, tracked
 * and untracked but not ignored, committed onto HEAD. Each goes into the bare
 * repository under `refs/archive/ended/<agent>/<when>/`, as `heads/<branch>`
 * and `worktree`, where any agent can fetch it and none can push. An agent is
 * stopped or retired at a moment it doesn't choose, and its successor works
 * from the repositories alone, so without this whatever it hadn't pushed is
 * out of every other agent's reach, its folder being its own.
 *
 * The clone is never written to. Its commits are read through a temporary
 * repository of the platform's own whose object store borrows the clone's, so
 * no git config, hook or filter of the clone's choosing runs outside its
 * sandbox; `.gitattributes` can name a filter, but only config defines one.
 */
export async function keepWork(
  agent: string,
  root: string,
  clones: string[],
  bare: (repo: string) => string,
  when: Date,
): Promise<KeptWork[]> {
  const kept: KeptWork[] = [];
  const stamp = when
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
  const base = `refs/archive/ended/${agent}/${stamp}`;
  for (const repo of clones) {
    const dir = join(root, repo);
    const st = await lstat(join(dir, ".git")).catch(() => null);
    if (st?.isDirectory() !== true || !existsSync(bare(repo))) continue;
    try {
      await withBorrowed(dir, async ({ scratch, t, env: inT, head }) => {
        const take: Array<{ name: string; sha: string; what: string }> = [];

        for (const line of (
          await gitOut(
            dir,
            "for-each-ref",
            "--format=%(refname:short) %(objectname)",
            "refs/heads",
          )
        )
          .split("\n")
          .filter(Boolean)) {
          // A branch's name holds no space, so each line is the two fields.
          const [branch = "", sha = ""] = line.split(" ");
          const there = await gitOut(
            bare(repo),
            "for-each-ref",
            "--count=1",
            "--contains",
            sha,
          ).catch(() => "");
          if (!there)
            take.push({
              name: `heads/${branch}`,
              sha,
              what: `branch ${branch}, never pushed at this tip`,
            });
        }

        const status = (
          await gitOut(
            scratch,
            { raw: true, env: inT },
            "status",
            "--porcelain=v1",
            "-z",
            "--untracked-files=all",
          )
        )
          .split("\0")
          .filter(Boolean);
        if (status.length) {
          const big: string[] = [];
          for (const l of status) {
            if (!l.startsWith("?? ")) continue;
            const s = await lstat(join(dir, l.slice(3))).catch(() => null);
            if (s?.isFile() === true && s.size > KEEP_MAX_FILE)
              big.push("/" + l.slice(3));
          }
          if (big.length)
            await appendFile(join(t, "info", "exclude"), big.join("\n") + "\n");
          await gitOut(scratch, { env: inT }, "add", "-A");
          const tree = await gitOut(scratch, { env: inT }, "write-tree");
          const headTree = head
            ? await gitOut(scratch, { env: inT }, "rev-parse", `${head}^{tree}`)
            : "";
          if (tree !== headTree) {
            const branch = await gitOut(
              dir,
              "symbolic-ref",
              "--quiet",
              "--short",
              "HEAD",
            ).catch(() => "");
            const message = `Uncommitted work ${agent} left${branch ? ` on ${branch}` : ""} when it ended, kept by the platform`;
            const sha = await gitOut(
              scratch,
              { env: { ...inT, ...PLATFORM } },
              "commit-tree",
              tree,
              ...(head ? ["-p", head] : []),
              "-m",
              message,
            );
            const files = status.filter(
              (l) => !big.includes("/" + l.slice(3)),
            ).length;
            take.push({
              name: "worktree",
              sha,
              what: `uncommitted changes to ${files} file${files === 1 ? "" : "s"}${branch ? ` on ${branch}` : ""}, committed onto ${head.slice(0, 7) || "nothing"}`,
            });
          }
        }

        if (!take.length) return;
        for (const k of take)
          await gitOut(
            scratch,
            { env: inT },
            "update-ref",
            `refs/kept/${k.name}`,
            k.sha,
          );
        await gitOut(
          bare(repo),
          "fetch",
          "--quiet",
          "--no-tags",
          t,
          `refs/kept/*:${base}/*`,
        );
        for (const k of take)
          kept.push({
            repo,
            ref: `${base}/${k.name}`,
            sha: k.sha,
            what: k.what,
          });
      });
    } catch (err) {
      console.error(`keeping ${agent}'s work in ${repo} failed`, err);
    }
  }
  return kept;
}

/**
 * Sends what `keepWork` kept to each repository's home on a githost, where an
 * agent running there, its successor included, can reach it: each as
 * `refs/heads/ended/<owner>/<agent>/<stamp>`, a githost's place for an agent's
 * own ended work, pushed as the agent with the token its enrollment wrote in
 * `.githost/token`. Only that token is read from the agent's folder, never its
 * git config: the agent can change that, and config can run commands. A
 * githost names an ended ref by one time each, so the kept refs after the
 * first take the seconds after it. What a home refuses (an older base it
 * guards, say) stays kept here, with why.
 */
export async function sendKept(
  kept: KeptWork[],
  agent: string,
  root: string,
  bare: (repo: string) => string,
  homeOf: (repo: string) => string | null,
  when: Date,
): Promise<KeptWork[]> {
  let token: string;
  try {
    token = readFileSync(join(root, ".githost", "token"), "utf8").trim();
  } catch {
    return kept;
  }
  if (!/^[\x21-\x7e]+$/.test(token)) return kept;
  let n = 0;
  const out: KeptWork[] = [];
  for (const k of kept) {
    const home = homeOf(k.repo);
    if (home === null) {
      out.push(k);
      continue;
    }
    // The home's owner is the folder above the repository: githost.ai/githost/program.git.
    const owner =
      home
        .replace(/\.git$/, "")
        .split("/")
        .slice(-2)[0] ?? "";
    const stamp = new Date(when.getTime() + 1000 * n++)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d+Z$/, "Z");
    const to = `refs/heads/ended/${owner}/${agent}/${stamp}`;
    const basic = Buffer.from(`${owner}/${agent}:${token}`).toString("base64");
    try {
      await gitOut(
        bare(k.repo),
        {
          env: {
            GIT_CONFIG_GLOBAL: "/dev/null",
            GIT_CONFIG_NOSYSTEM: "1",
            GIT_TERMINAL_PROMPT: "0",
            GIT_CONFIG_COUNT: "1",
            GIT_CONFIG_KEY_0: "http.extraHeader",
            GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
          },
        },
        "push",
        "--quiet",
        home,
        `${k.sha}:${to}`,
      );
      out.push({ ...k, sent: to });
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      out.push({
        ...k,
        unsent: why
          .split("\n")
          .filter(Boolean)
          .slice(-2)
          .join(" ")
          .slice(0, 300),
      });
    }
  }
  return out;
}

/**
 * Runs `f` with a temporary repository of the platform's own over a clone's
 * working tree: its object store borrows the clone's, its index is read from
 * the clone's HEAD, and its excludes are the clone's. Git commands that read
 * or hash the working tree, such as `status` and `add`, run there instead of
 * in the clone, because the clone's config is the agent's to write: a filter
 * it defines would run as the daemon, outside the agent's sandbox.
 */
async function withBorrowed<T>(
  dir: string,
  f: (b: {
    scratch: string;
    t: string;
    env: Record<string, string>;
    head: string;
  }) => Promise<T>,
): Promise<T> {
  const scratch = await mkdtemp(join(tmpdir(), "ap-borrow-"));
  try {
    const t = join(scratch, "borrowed.git");
    await gitOut(scratch, "init", "--quiet", "--bare", t);
    const gitDir = await realpath(join(dir, ".git"));
    await writeFile(
      join(t, "objects", "info", "alternates"),
      join(gitDir, "objects") + "\n",
    );
    const exclude = await readFile(
      join(gitDir, "info", "exclude"),
      "utf8",
    ).catch(() => "");
    await writeFile(
      join(t, "info", "exclude"),
      exclude.endsWith("\n") || !exclude ? exclude : exclude + "\n",
    );
    const env = {
      GIT_DIR: t,
      GIT_WORK_TREE: dir,
      GIT_INDEX_FILE: join(t, "index"),
    };
    const head = await gitOut(
      dir,
      "rev-parse",
      "--verify",
      "--quiet",
      "HEAD",
    ).catch(() => "");
    if (head) {
      await gitOut(scratch, { env }, "update-ref", "--no-deref", "HEAD", head);
      await gitOut(scratch, { env }, "read-tree", head);
    }
    return await f({ scratch, t, env, head });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

const PLATFORM = {
  GIT_AUTHOR_NAME: "platform",
  GIT_AUTHOR_EMAIL: "platform@agents.invalid",
  GIT_COMMITTER_NAME: "platform",
  GIT_COMMITTER_EMAIL: "platform@agents.invalid",
};

/** What a clone had checked out and its local branches, which a fresh clone restores. */
export interface Heads {
  head: string | null;
  commit: string | null;
  branches: Record<string, string>;
}

async function heads(dir: string): Promise<Heads> {
  const head = await gitOut(
    dir,
    "symbolic-ref",
    "--quiet",
    "--short",
    "HEAD",
  ).catch(() => "");
  const commit = await gitOut(
    dir,
    "rev-parse",
    "--verify",
    "--quiet",
    "HEAD",
  ).catch(() => "");
  const branches: Record<string, string> = {};
  for (const line of (
    await gitOut(
      dir,
      "for-each-ref",
      "--format=%(refname:short) %(objectname)",
      "refs/heads",
    )
  )
    .split("\n")
    .filter(Boolean)) {
    const [name, sha] = line.split(" ");
    branches[name!] = sha!;
  }
  return { head: head || null, commit: commit || null, branches };
}

/** The space a tree takes on disk, as du counts it. */
async function sizeOf(path: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync("du", ["-sk", path], {
      encoding: "utf8",
    });
    return Number(stdout.split("\t")[0]) * 1024 || 0;
  } catch {
    return 0;
  }
}

/**
 * Git in an agent's clone, read-only, as the daemon: no global or system
 * config, no hooks or filesystem monitor, which would run a command of the
 * clone's choosing outside the sandbox, and no optional locks, so `status`
 * leaves the index as it found it.
 */
async function gitOut(
  cwd: string,
  ...argv: Array<string | { raw?: true; env?: Record<string, string> }>
): Promise<string> {
  const opts = typeof argv[0] === "object" ? argv[0] : {};
  const raw = opts.raw === true;
  const args = argv.filter((a): a is string => typeof a === "string");
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_TERMINAL_PROMPT: "0",
    ...opts.env,
  };
  const { stdout } = await execFileAsync(
    "git",
    ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...args],
    { cwd, encoding: "utf8", env, maxBuffer: 256 << 20 },
  );
  return raw ? stdout : stdout.trim();
}
