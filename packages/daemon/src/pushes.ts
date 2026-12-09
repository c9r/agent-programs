import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { agentByName } from '@ap/shared';
import type { Store } from './store.ts';

/**
 * Git repositories under an agent's folder, two levels down: its clones, and
 * any it made itself. Agents don't always push from the clone the daemon made.
 */
function clonesOf(agentDir: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (existsSync(join(dir, '.git'))) out.push(dir);
    if (depth === 0) return;
    let names: string[] = [];
    try { names = readdirSync(dir); } catch { return; }
    for (const n of names) {
      if (n === '.git' || n === 'node_modules' || n === '.session') continue;
      const p = join(dir, n);
      try { if (statSync(p).isDirectory()) walk(p, depth - 1); } catch { /* gone */ }
    }
  };
  walk(agentDir, 2);
  return out;
}

function git(dir: string, ...args: string[]): string {
  try {
    return execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', GIT_CONFIG_NOSYSTEM: '1', HOME: process.env.HOME ?? '' } }).trim();
  } catch {
    return '';
  }
}

/** When a clone last moved one of its local refs (or HEAD) to `sha`, in seconds, or 0 if none points there. */
function movedTo(clone: string, sha: string): number {
  const refs = git(clone, 'for-each-ref', '--points-at', sha, '--format=%(refname)', 'refs/heads').split('\n').filter(Boolean);
  if (git(clone, 'rev-parse', 'HEAD') === sha) refs.push('HEAD');
  let latest = 0;
  for (const ref of refs) {
    const when = Number(git(clone, 'reflog', 'show', '--date=unix', '--format=%gd', '-n1', ref).match(/@\{(\d+)\}/)?.[1] ?? 0);
    latest = Math.max(latest, when);
  }
  return latest;
}

/**
 * Who pushed a commit: the agent whose own clone most recently moved a local
 * branch or HEAD to it. An agent that only fetched it holds it under
 * refs/remotes. After a fast-forward merge the author's branch points there
 * too, but moved there earlier. This needs nothing from the push's environment,
 * which the agent controls; the hook's hint only breaks ties among candidates.
 */
function pusherOf(agentsDir: string, sha: string, hint: string): string | null {
  if (!existsSync(agentsDir) || /^0+$/.test(sha)) return null;
  const now = Date.now() / 1000;
  const candidates: Array<{ name: string; when: number }> = [];
  for (const name of readdirSync(agentsDir)) {
    const when = Math.max(0, ...clonesOf(join(agentsDir, name)).map((c) => movedTo(c, sha)));
    if (when > now - 15 * 60) candidates.push({ name, when });
  }
  if (candidates.some((c) => c.name === hint)) return hint;
  candidates.sort((a, b) => b.when - a.when);
  return candidates[0]?.name ?? null;
}

/**
 * Turns the lines the repositories' post-receive hooks write into
 * `repo.updated` events. Each line becomes one event, so the number of such
 * events in the log says how many lines have been read, across restarts.
 */
export function watchPushes(store: Store, file: string, agentsDir: string, everyMs = 500): () => void {
  let consumed = store.events().filter((e) => e.type === 'repo.updated').length;
  const read = () => {
    if (!existsSync(file)) return;
    const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
    for (const line of lines.slice(consumed)) {
      consumed++;
      const [repo = '', ref = '', before = '', after = '', hinted = '', subject = ''] = line.split('\t');
      // The hook names the agent from the push's own option; the clones'
      // evidence covers a push without one.
      const name = agentByName(store.state, hinted) ? hinted : pusherOf(agentsDir, after, hinted);
      const agent = name ? agentByName(store.state, name) : undefined;
      store.append(agent?.id ?? 'daemon', {
        type: 'repo.updated',
        data: { repo, ref, before, after, pusher: agent ? agent.name : null, subject: subject || null },
      });
    }
  };
  read();
  const timer = setInterval(read, everyMs);
  return () => clearInterval(timer);
}
