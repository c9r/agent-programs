import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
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
 * The root must sit outside any other project, or Claude Code would load that
 * project's CLAUDE.md into every agent.
 */
/** What a program's agents may reach beyond their own folders: toolchains, data, hosts. */
export interface Reach {
  /** Folders agents may read, such as a toolchain or a test suite. */
  readable?: string[];
  /** Folders agents may write, such as a shared package cache. */
  writable?: string[];
  /** Hosts Bash may reach through the sandbox, such as a package registry. */
  domains?: string[];
  /** Variables every agent's session gets. */
  env?: Record<string, string>;
  /** Whether agents may read the web, through WebFetch and WebSearch: documentation, for work on fast-moving platforms. */
  web?: boolean;
  /** Whether servers agents run may listen on this machine's loopback, as a local dev server does. */
  localBinding?: boolean;
}

export class Workspace {
  readonly root: string;
  readonly repos: string;
  readonly agents: string;
  readonly reach: Reach;

  constructor(root: string, reach: Reach = {}) {
    this.root = root;
    this.reach = reach;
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
# The pusher: the agent its clone names in a push option, else its git config's
# folder.
pusher=$(basename "$(dirname "$(dirname "\${GIT_CONFIG_GLOBAL:-/unknown/x/y}")")")
i=0
while [ "$i" -lt "\${GIT_PUSH_OPTION_COUNT:-0}" ]; do
  eval "opt=\\$GIT_PUSH_OPTION_$i"
  case "$opt" in agent=*) pusher="\${opt#agent=}" ;; esac
  i=$((i + 1))
done
# Over HTTP the daemon has identified the agent itself; that outranks anything
# the push says.
[ -n "\${REMOTE_USER:-}" ] && pusher="$REMOTE_USER"
while read old new ref; do
  subject=$(git log -1 --format=%s "$new" 2>/dev/null | tr '\\t' ' ')
  printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$repo" "$ref" "$old" "$new" "$pusher" "$subject" >> '${this.pushLog}'
done
`;
    for (const f of readdirSync(this.repos)) {
      if (!f.endsWith('.git')) continue;
      writeFileSync(join(this.repos, f, 'hooks', 'post-receive'), hook, { mode: 0o755 });
      git(join(this.repos, f), 'config', 'receive.advertisePushOptions', 'true');
    }
  }

  /**
   * Points the program repository's cloud agents at the daemon: its `.mcp.json`
   * names the relay channel, and the session's id identifies the agent (E21).
   * Local agents and the lead use their own MCP config only, so it doesn't
   * touch them. Committed to `main` by the platform when it changes.
   */
  connectCloud(base: string): void {
    const mcp = JSON.stringify({
      mcpServers: { program: { type: 'http', url: `${base}/mcp`, headers: { 'X-Agent-Session': '${CLAUDE_CODE_REMOTE_SESSION_ID}' } } },
    }, null, 2) + '\n';
    const bare = join(this.repos, 'program.git');
    const there = git(bare, 'ls-tree', '--name-only', 'main', '.mcp.json') !== '';
    const current = there ? git(bare, 'show', 'main:.mcp.json') : '';
    if (current.trim() === mcp.trim()) return;
    const work = mkdtempSync(join(tmpdir(), 'ap-connect-'));
    try {
      git(work, 'clone', '--quiet', bare, '.');
      writeFileSync(join(work, '.mcp.json'), mcp);
      git(work, 'add', '.mcp.json');
      git(work, '-c', 'user.name=platform', '-c', 'user.email=platform@agents.invalid', 'commit', '--quiet', '-m', 'platform: connect cloud agents to the program');
      git(work, 'push', '--quiet', 'origin', 'main');
    } finally {
      rmSync(work, { recursive: true, force: true });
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
        // Every push names its agent; the sandbox keeps the agent from
        // rewriting .git/config.
        git(dir, 'config', 'push.pushOption', `agent=${agent.name}`);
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
    return { ...env, ...this.sessionEnv(dirs) };
  }

  /** The variables that are the agent's own: its git config, and the MCP timeout. */
  sessionEnv(dirs: AgentDirs): Record<string, string> {
    const gitconfig = join(dirs.root, '.session', 'gitconfig');
    // Clones the agent makes itself name it in their pushes too.
    if (!existsSync(gitconfig)) writeFileSync(gitconfig, `[push]\n\tpushOption = agent=${basename(dirs.root)}\n`);
    return {
      ...this.reach.env,
      GIT_CONFIG_GLOBAL: gitconfig,
      GIT_CONFIG_NOSYSTEM: '1',
      XDG_CONFIG_HOME: join(dirs.root, '.session', 'config'),
      // `wait` holds a tool call open for up to four minutes.
      MCP_TOOL_TIMEOUT: String(15 * 60 * 1000),
    };
  }

  /**
   * Claude Code settings for an agent's session: tools reach only its own
   * directory, Bash runs in the sandbox with only the network its program
   * reaches, and anything not allowed is denied rather than asked, because no
   * one is there to answer. Claude Code's own messaging is denied so every
   * message takes the program's path.
   */
  settings(dirs: AgentDirs): Record<string, unknown> {
    const own = `/${dirs.root}/**`;
    return {
      // Also here, not only in the process environment: a background session
      // (the program lead's) runs in Claude Code's service, whose environment
      // is its own (E18).
      env: this.sessionEnv(dirs),
      permissions: {
        defaultMode: 'dontAsk',
        allow: [
          `Read(${own})`, `Edit(${own})`, `Write(${own})`, 'Glob', 'Grep', 'Bash',
          ...(this.reach.readable ?? []).map((d) => `Read(/${d}/**)`),
          'mcp__program', 'ToolSearch', 'Task', 'Agent', 'TodoWrite', 'Skill',
          'CronCreate', 'CronDelete', 'CronList', 'Monitor',
          ...(this.reach.web ? ['WebFetch', 'WebSearch'] : []),
        ],
        deny: ['SendMessage', 'ListAgents', 'RemoteTrigger', 'PushNotification', ...(this.reach.web ? [] : ['WebFetch', 'WebSearch'])],
      },
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        autoAllowBashIfSandboxed: true,
        allowUnsandboxedCommands: false,
        filesystem: {
          denyRead: [homedir()],
          allowRead: [dirs.root, this.repos, ...(this.reach.readable ?? []), ...(this.reach.writable ?? [])],
          allowWrite: [dirs.root, this.repos, ...(this.reach.writable ?? [])],
        },
        network: { allowedDomains: this.reach.domains ?? [], ...(this.reach.localBinding ? { allowLocalBinding: true } : {}) },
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

const execFileAsync = promisify(execFile);

/** `git`, without blocking the process: for anything that may call back into the daemon. */
export async function gitAsync(cwd: string, ...args: Array<string | { env: Record<string, string> }>): Promise<string> {
  const last = args[args.length - 1];
  const env = typeof last === 'object' ? last.env : { ...process.env, GIT_CONFIG_NOSYSTEM: '1' };
  const argv = args.filter((a): a is string => typeof a === 'string');
  return (await execFileAsync('git', argv, { cwd, encoding: 'utf8', env, maxBuffer: 64 << 20 })).stdout.trim();
}
