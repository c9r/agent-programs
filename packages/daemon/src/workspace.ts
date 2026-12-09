import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Agent } from '@ap/shared';

/** The program-mod's plugin directory, which local sessions load directly. */
export const MOD_DIR = new URL('../../mcp/program-mod', import.meta.url).pathname;

export interface AgentDirs {
  /** Everything the agent may touch: its clones and its session files. */
  root: string;
  /** Its clone of the program repository, its working directory. */
  cwd: string;
  /** Its clones of the deliverable repositories. */
  extra: string[];
}

/**
 * The program's files on disk:
 *   repos/<name>.git     bare repositories; program.git is the program repository
 *   agents/<name>/...    each agent's clones and session files
 *
 * The root must sit outside any other project, or Claude Code would load
 * that project's CLAUDE.md into every agent.
 */
export class Workspace {
  readonly root: string;
  readonly repos: string;
  readonly agents: string;

  constructor(root: string) {
    this.root = root;
    this.repos = join(root, 'repos');
    this.agents = join(root, 'agents');
    mkdirSync(this.repos, { recursive: true });
    mkdirSync(this.agents, { recursive: true });
  }

  /** Where the repositories' hooks report pushes, for the daemon to read. */
  get pushLog(): string {
    return join(this.repos, '.pushes.log');
  }

  /**
   * Installs a post-receive hook in every bare repository. An agent's push runs
   * in its sandbox, with no network, so the hook reports through a file the
   * daemon reads. The pusher is the agent whose git config the push ran under.
   */
  installHooks(): void {
    const hook = `#!/bin/sh
# Installed by the agent-programs daemon: reports each updated ref.
repo=$(basename "$PWD" .git)
pusher=$(basename "$(dirname "$(dirname "\${GIT_CONFIG_GLOBAL:-/unknown/x/y}")")")
while read old new ref; do
  subject=$(git log -1 --format=%s "$new" 2>/dev/null | tr '\\t' ' ')
  printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$repo" "$ref" "$old" "$new" "$pusher" "$subject" >> '${this.pushLog}'
done
`;
    for (const f of readdirSync(this.repos)) {
      if (!f.endsWith('.git')) continue;
      writeFileSync(join(this.repos, f, 'hooks', 'post-receive'), hook, { mode: 0o755 });
    }
  }

  /** The deliverable repositories, every bare repository but the program's. */
  deliverables(): string[] {
    return readdirSync(this.repos).filter((f) => f.endsWith('.git') && f !== 'program.git').map((f) => f.slice(0, -4));
  }

  /** Clones the repositories an agent works in, once, and returns where they are. */
  prepare(agent: Agent): AgentDirs {
    const root = join(this.agents, agent.name);
    mkdirSync(join(root, '.session'), { recursive: true });
    const clone = (repo: string): string => {
      const dir = join(root, repo);
      if (!existsSync(dir)) {
        git(root, 'clone', '--quiet', join(this.repos, `${repo}.git`), dir);
        git(dir, 'config', 'user.name', agent.name);
        git(dir, 'config', 'user.email', `${agent.name}@agents.invalid`);
      }
      return dir;
    };
    return { root, cwd: clone('program'), extra: this.deliverables().map(clone) };
  }

  /**
   * The environment an agent's session gets: an allowlist, never the daemon's
   * own. Git reads no global or system config, which lives in the owner's home.
   */
  env(dirs: AgentDirs): Record<string, string> {
    const keep = ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TERM', 'TMPDIR'];
    const env: Record<string, string> = {};
    for (const k of keep) if (process.env[k]) env[k] = process.env[k]!;
    env.GIT_CONFIG_GLOBAL = join(dirs.root, '.session', 'gitconfig');
    env.GIT_CONFIG_NOSYSTEM = '1';
    // `wait` holds a tool call open for up to four minutes.
    env.MCP_TOOL_TIMEOUT = String(15 * 60 * 1000);
    env.XDG_CONFIG_HOME = join(dirs.root, '.session', 'config');
    if (!existsSync(env.GIT_CONFIG_GLOBAL)) writeFileSync(env.GIT_CONFIG_GLOBAL, '');
    return env;
  }

  /**
   * Claude Code settings for an agent's session: tools reach only its own
   * directory, Bash runs in the sandbox with no network, and anything not
   * allowed is denied rather than asked, because no one is there to answer.
   * Claude Code's own messaging is denied so every message takes the program's path.
   */
  settings(dirs: AgentDirs): Record<string, unknown> {
    const own = `/${dirs.root}/**`;
    return {
      permissions: {
        defaultMode: 'dontAsk',
        allow: [
          `Read(${own})`, `Edit(${own})`, `Write(${own})`, 'Glob', 'Grep', 'Bash',
          'mcp__program', 'ToolSearch', 'Task', 'Agent', 'TodoWrite', 'Skill',
          'CronCreate', 'CronDelete', 'CronList', 'Monitor',
        ],
        deny: ['SendMessage', 'ListAgents', 'RemoteTrigger', 'PushNotification', 'WebFetch'],
      },
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        autoAllowBashIfSandboxed: true,
        allowUnsandboxedCommands: false,
        filesystem: {
          denyRead: [homedir()],
          allowRead: [dirs.root, this.repos],
          allowWrite: [dirs.root, this.repos],
        },
        network: { allowedDomains: [] },
      },
    };
  }
}

/** Runs git in `cwd`; a trailing `{ env }` replaces the environment, as an agent's own. */
export function git(cwd: string, ...args: Array<string | { env: Record<string, string> }>): string {
  const last = args[args.length - 1];
  const env = typeof last === 'object' ? last.env : { ...process.env, GIT_CONFIG_NOSYSTEM: '1' };
  const argv = args.filter((a): a is string => typeof a === 'string');
  return execFileSync('git', argv, { cwd, encoding: 'utf8', env }).trim();
}
