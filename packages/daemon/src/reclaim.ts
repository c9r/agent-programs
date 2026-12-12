import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { lstat, mkdir, readdir, rename, rm, statfs, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';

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
 * builds, which costs far more than one resumed agent's rebuild.
 */
export const PRESSURE_BYTES = 20 * 2 ** 30;
export const PRESSED_GRACE_MS = 30 * 60_000;

/** Where agents' folders and the bare repositories are: the program's `Workspace`. */
export interface AgentFolders {
  agents: string;
  repos: string;
  /** The deliverable repositories, each cloned into every agent's folder beside the program repository. */
  deliverables(): string[];
}

/** What one pass over an agent's folder took and left, paths relative to the folder. */
export interface Reclaimed {
  /** Build output, the temporary folder's contents, and clones, with the space each took on disk. */
  removed: Array<{ path: string; kind: 'build' | 'tmp' | 'clone'; bytes: number }>;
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
 * - the clones the platform made (`clones`: the program repository and the
 *   deliverables) that hold no work: no uncommitted or ignored files once their
 *   build output is gone, no commit the platform's bare repository lacks, no
 *   stash, no linked worktree and no merge or rebase in progress. A resumed
 *   agent gets a fresh clone (`Workspace.prepare`), on the branches recorded
 *   in `.session/reclaimed/`.
 *
 * `.session/` stays, and so does anything else the agent left in its folder.
 * Nothing outside the folder is touched: symlinks are never followed, and
 * whatever goes is first renamed into `.reclaiming/` inside the folder, so an
 * interrupted pass leaves nothing half-deleted under its own name. `ended` is
 * asked before each removal, and the pass stops once the agent is live again.
 */
export async function reclaim(root: string, clones: string[], bare: (repo: string) => string, ended: () => boolean): Promise<Reclaimed> {
  const out: Reclaimed = { removed: [], kept: [] };
  const trash = join(root, '.reclaiming');
  await rm(trash, { recursive: true, force: true });
  const discard = async (path: string, kind: Reclaimed['removed'][number]['kind']): Promise<void> => {
    try {
      await mkdir(trash, { recursive: true });
      const to = join(trash, randomBytes(6).toString('hex'));
      await rename(path, to);
      const bytes = await sizeOf(to);
      await rm(to, { recursive: true, force: true, maxRetries: 3 });
      out.removed.push({ path: relative(root, path), kind, bytes });
    } catch (err) {
      // Left for the next pass, after this agent's next end.
      console.error(`reclaiming ${path} failed`, err);
    }
  };

  for (const dir of await findBuildOutput(root)) {
    if (!ended()) return out;
    await discard(dir, 'build');
  }
  const tmp = join(root, 'tmp');
  for (const name of await readdir(tmp).catch(() => [])) {
    if (!ended()) return out;
    await discard(join(tmp, name), 'tmp');
  }
  for (const repo of clones) {
    const dir = join(root, repo);
    const st = await lstat(join(dir, '.git')).catch(() => null);
    if (!st?.isDirectory()) continue;
    const work = await holdsWork(dir, bare(repo));
    if (work) {
      out.kept.push({ path: repo, reason: work });
      continue;
    }
    if (!ended()) return out;
    await mkdir(join(root, '.session', 'reclaimed'), { recursive: true });
    await writeFile(join(root, '.session', 'reclaimed', `${repo}.json`), JSON.stringify(await heads(dir)) + '\n');
    await discard(dir, 'clone');
  }
  await rm(trash, { recursive: true, force: true });
  return out;
}

/** Folders at the top of an agent's folder that are never build output: its session's controls, and what `reclaim` handles itself. */
const OWN = new Set(['.session', 'tmp', '.reclaiming']);
/** Folders that hold only what a tool regenerates: dependencies, compiler output and caches. */
const REBUILT = new Set([
  'node_modules', '.next', '.nuxt', '.svelte-kit', '.astro', '.turbo', '.parcel-cache', '.nyc_output', 'coverage',
  '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '.gradle',
]);
/** Folders that are output by convention only, taken when the repository says so by ignoring them. */
const IGNORED_OUTPUT = new Set(['dist', 'build', 'out']);

/**
 * The build output in an agent's folder, outermost first: folders git doesn't
 * track that a tool rebuilds. Some names say so on their own (`REBUILT`);
 * `target` does beside a `Cargo.toml` or `pom.xml`; any folder carrying the
 * standard `CACHEDIR.TAG` (Cargo writes one into `target/`), and a Python
 * virtual environment (`pyvenv.cfg`), say so themselves; and `dist`, `build`
 * and `out` count when their repository ignores them. Inside a repository, a
 * folder holding anything tracked is never build output, whatever its name.
 */
async function findBuildOutput(root: string): Promise<string[]> {
  const found: string[] = [];
  const walk = async (dir: string, repo: string | null, depth: number): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const names = new Set(entries.map((e) => e.name));
    const here = names.has('.git') ? dir : repo;
    for (const e of entries) {
      // A Dirent for a symlink is never a directory: links aren't followed.
      if (!e.isDirectory() || e.name === '.git' || (depth === 0 && OWN.has(e.name))) continue;
      const path = join(dir, e.name);
      if (await isBuildOutput(path, e.name, names, here)) found.push(path);
      else if (depth < 24) await walk(path, here, depth + 1);
    }
  };
  await walk(root, null, 0);
  return found;
}

async function isBuildOutput(path: string, name: string, siblings: Set<string>, repo: string | null): Promise<boolean> {
  const marked = REBUILT.has(name)
    || (name === 'target' && (siblings.has('Cargo.toml') || siblings.has('pom.xml')))
    || existsSync(join(path, 'CACHEDIR.TAG'))
    || existsSync(join(path, 'pyvenv.cfg'));
  if (!marked && !IGNORED_OUTPUT.has(name)) return false;
  if (!repo) return marked;
  const rel = relative(repo, path);
  try {
    if (await gitOut(repo, 'ls-files', '-z', '--', rel)) return false;
    if (marked) return true;
    await gitOut(repo, 'check-ignore', '-q', '--', rel);
    return true;
  } catch {
    // Not ignored, or git can't say: leave it.
    return false;
  }
}

/**
 * The work a clone holds that a fresh clone wouldn't have, or null when it
 * holds none. A commit counts as on the remote when the platform's bare
 * repository has it under any ref, `refs/archive/` included, which keeps every
 * tip a push rewound or deleted: the clone's own remote-tracking refs can be
 * stale, and the bare repository can't be.
 */
async function holdsWork(dir: string, bare: string): Promise<string | null> {
  try {
    for (const f of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply']) {
      if (existsSync(join(dir, '.git', f))) return 'a merge, rebase or bisect in progress';
    }
    if (await gitOut(dir, 'for-each-ref', '--count=1', 'refs/stash')) return 'stashed changes';
    const worktrees = (await gitOut(dir, 'worktree', 'list', '--porcelain')).split('\n\n').filter((w) => w.trim() && !/^prunable/m.test(w));
    if (worktrees.length > 1) return 'linked worktrees';
    const status = (await gitOut(dir, { raw: true }, 'status', '--porcelain=v1', '-z', '--untracked-files=normal', '--ignored=traditional')).split('\0').filter(Boolean);
    const changed = status.filter((l) => !l.startsWith('!! '));
    if (changed.length) return `uncommitted changes (${changed.slice(0, 3).map((l) => l.slice(3)).join(', ')}${changed.length > 3 ? ', …' : ''})`;
    const ignored = status.map((l) => l.slice(3));
    if (ignored.length) return `ignored files git can't restore (${ignored.slice(0, 3).join(', ')}${ignored.length > 3 ? ', …' : ''})`;
    const refs = (await gitOut(dir, 'for-each-ref', '--format=%(refname:short) %(objectname) %(*objectname)', 'refs/heads', 'refs/tags')).split('\n').filter(Boolean);
    const tips = new Map<string, string>();
    for (const line of refs) {
      const [name, obj, peeled] = line.split(' ');
      tips.set(peeled || obj!, name!);
    }
    const head = await gitOut(dir, 'rev-parse', '--verify', '--quiet', 'HEAD').catch(() => '');
    if (head && !tips.has(head)) tips.set(head, 'HEAD');
    const missing: string[] = [];
    for (const [sha, name] of tips) {
      const there = await gitOut(bare, 'for-each-ref', '--count=1', '--contains', sha).catch(() => '');
      if (!there) missing.push(name);
    }
    if (missing.length) return `commits not on the remote (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', …' : ''})`;
    return null;
  } catch (err) {
    return `a repository git couldn't read (${err instanceof Error ? err.message.split('\n')[0] : String(err)})`;
  }
}

/** What a clone had checked out and its local branches, which a fresh clone restores. */
export interface Heads {
  head: string | null;
  commit: string | null;
  branches: Record<string, string>;
}

async function heads(dir: string): Promise<Heads> {
  const head = await gitOut(dir, 'symbolic-ref', '--quiet', '--short', 'HEAD').catch(() => '');
  const commit = await gitOut(dir, 'rev-parse', '--verify', '--quiet', 'HEAD').catch(() => '');
  const branches: Record<string, string> = {};
  for (const line of (await gitOut(dir, 'for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads')).split('\n').filter(Boolean)) {
    const [name, sha] = line.split(' ');
    branches[name!] = sha!;
  }
  return { head: head || null, commit: commit || null, branches };
}

/** The space a tree takes on disk, as du counts it. */
async function sizeOf(path: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('du', ['-sk', path], { encoding: 'utf8' });
    return Number(stdout.split('\t')[0]) * 1024 || 0;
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
async function gitOut(cwd: string, ...argv: Array<string | { raw: true }>): Promise<string> {
  const raw = typeof argv[0] === 'object';
  const args = argv.filter((a): a is string => typeof a === 'string');
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' };
  const { stdout } = await execFileAsync('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8', env, maxBuffer: 256 << 20 });
  return raw ? stdout : stdout.trim();
}
