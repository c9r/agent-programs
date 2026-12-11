import { execFile, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Agent } from '@ap/shared';
import type { Reporter, SessionBackend, SessionSpec } from '../backend.ts';
import { programPlugins } from '../program-plugin.ts';
import { MOD_DIR, type Workspace } from '../workspace.ts';

const run = promisify(execFile);

/**
 * The program lead as a Claude Code background session with Remote Control: the
 * owner can open it from a phone, or with `claude attach` in a terminal, and
 * the daemon needs no terminal of its own. An Agent SDK session refuses Remote
 * Control, so the lead can't share the local backend.
 *
 * Claude Code refuses a background session in a folder it hasn't been told to
 * trust, so the daemon accepts the trust prompt once for each lead's clone: a
 * folder the platform made itself.
 */
export class LeadBackend implements SessionBackend {
  private readonly ws: Workspace;
  private readonly mcpUrl: string;
  private readonly reporter: Reporter;
  private readonly claude: string;
  private readonly program: () => string;
  private readonly remoteControl: boolean;

  constructor(ws: Workspace, mcpUrl: string, reporter: Reporter, claudePath: string, program: () => string, remoteControl = true) {
    this.ws = ws;
    this.mcpUrl = mcpUrl;
    this.reporter = reporter;
    this.claude = claudePath;
    this.program = program;
    this.remoteControl = remoteControl;
  }

  async start(spec: SessionSpec): Promise<void> {
    const { agent } = spec;
    const dirs = this.ws.prepare(agent, spec.token);
    const session = join(dirs.root, '.session');
    const settingsFile = join(session, 'settings.json');
    const mcpFile = join(session, 'mcp.json');
    const program = programPlugins(dirs);
    writeFileSync(settingsFile, JSON.stringify(this.ws.settings(dirs), null, 2));
    writeFileSync(mcpFile, JSON.stringify({
      mcpServers: { program: { type: 'http', url: this.mcpUrl, headers: { Authorization: `Bearer ${spec.token}` }, timeout: 15 * 60 * 1000 } },
    }), { mode: 0o600 });
    const env = { ...this.ws.env(dirs) };
    for (const dir of [dirs.cwd, ...dirs.extra]) ensureTrusted(this.claude, dir, env);

    // A background session outlives the daemon, but it is cut off from the new
    // one for good: Claude Code doesn't reconnect an MCP server that went away,
    // and its environment predates the daemon's. Stop it, and resume its
    // conversation in a new session below, so it never runs twice.
    if (spec.resume && agent.sessionId) await this.halt(agent.sessionId);

    const label = `${this.program()}-${agent.name}`;
    const resume = spec.resume && agent.sessionId;
    const args = [
      // Remote Control is how the owner reaches the lead; an automated run has
      // no owner to reach, and leaves it off.
      '--bg', '-n', label, ...(this.remoteControl ? ['--remote-control', label] : []),
      '--model', agent.model,
      // Claude in Chrome drives the owner's own browser, and the owner's
      // config may turn it on for every session (E29). The program's browser
      // is $PROGRAM_BROWSER.
      '--no-chrome',
      '--permission-mode', 'dontAsk',
      // Nothing from the clone, as for every session on this machine: see
      // LocalBackend.
      '--setting-sources', '',
      '--settings', settingsFile,
      '--mcp-config', mcpFile, '--strict-mcp-config',
      '--plugin-dir', MOD_DIR, ...program.flatMap((d) => ['--plugin-dir', d]),
      ...(dirs.extra.length ? ['--add-dir', ...dirs.extra] : []),
      ...(resume ? ['--resume', agent.sessionId!] : ['--', agent.brief]),
    ];
    const { stdout, stderr } = await run(this.claude, args, { cwd: dirs.cwd, env });
    // A background session takes an id of its own (it ignores --session-id);
    // its short id is the prefix.
    const short = (stdout + stderr).match(/backgrounded · ([0-9a-f]{8})/)?.[1];
    if (!short) throw new Error(`claude --bg said: ${(stdout + stderr).trim()}`);
    let sessionId: string;
    try {
      sessionId = await this.sessionIdOf(short, env);
    } catch (err) {
      // Unrecorded, the session would run on with nobody to stop it.
      await run(this.claude, ['stop', short], { env }).catch(() => {});
      throw err;
    }
    this.reporter.session(agent.id, sessionId, null);
    if (this.remoteControl) void this.findUrl(agent.id, sessionId, env);
  }

  /** Whether a background session is still running, by `claude agents`; undefined when that can't say. */
  private async running(sessionId: string, env: Record<string, string>): Promise<boolean | undefined> {
    try {
      const { stdout } = await run(this.claude, ['agents', '--json'], { env });
      const found = (JSON.parse(stdout) as Array<{ sessionId: string; status?: string | null }>).find((a) => a.sessionId === sessionId);
      return !!found?.status;
    } catch {
      return undefined;
    }
  }

  private async sessionIdOf(short: string, env: Record<string, string>): Promise<string> {
    for (let i = 0; i < 10; i++) {
      const { stdout } = await run(this.claude, ['agents', '--json'], { env });
      const found = (JSON.parse(stdout) as Array<{ id?: string; sessionId: string }>).find((a) => a.id === short);
      if (found) return found.sessionId;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`background session ${short} doesn't appear in claude agents`);
  }

  /** The Remote Control link appears in the session's terminal output a few seconds after it starts. */
  private async findUrl(id: string, sessionId: string, env: Record<string, string>): Promise<void> {
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const { stdout } = await run(this.claude, ['logs', sessionId.slice(0, 8)], { env });
        const url = stdout.match(/https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+/)?.[0];
        if (url) {
          this.reporter.session(id, sessionId, url);
          return;
        }
      } catch {
        // Not up yet.
      }
    }
  }

  /**
   * A background session keeps running when the daemon goes away, but Claude
   * Code doesn't reconnect an MCP server that refused it, so the session is cut
   * off from the program for good. Stopping it and resuming its conversation in
   * a new session restores the connection with its memory.
   */
  async revive(spec: SessionSpec): Promise<void> {
    await this.start({ ...spec, resume: true });
  }

  /**
   * Stops a background session, if it runs, and waits until it has. Throws if
   * it can't be seen to stop: starting another would run the conversation
   * twice.
   */
  private async halt(sessionId: string): Promise<void> {
    const env = scrubbed();
    if ((await this.running(sessionId, env)) === false) return;
    await run(this.claude, ['stop', sessionId.slice(0, 8)], { env }).catch(() => {});
    for (let i = 0; i < 20; i++) {
      if ((await this.running(sessionId, env)) === false) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`session ${sessionId.slice(0, 8)} is still running after claude stop`);
  }

  async stop(agent: Agent): Promise<void> {
    if (!agent.sessionId) return;
    await run(this.claude, ['stop', agent.sessionId.slice(0, 8)], { env: scrubbed() }).catch(() => {});
  }
}

/** The daemon's environment without the variables that make a child believe it is nested in a session. */
export function scrubbed(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined || k === 'CLAUDECODE' || k === 'AI_AGENT' || k.startsWith('CLAUDE_CODE_')) continue;
    env[k] = v;
  }
  return env;
}

function isTrusted(dir: string): boolean {
  try {
    const config = JSON.parse(readFileSync(join(homedir(), '.claude.json'), 'utf8'));
    return config.projects?.[dir]?.hasTrustDialogAccepted === true;
  } catch {
    return false;
  }
}

/**
 * Answers Claude Code's trust prompt for `dir` in a throwaway interactive
 * session, under expect. The session loads no settings, plugins or MCP servers
 * from anywhere: `dir` is a clone of what agents commit, and a hook there would
 * run outside the sandbox as the owner.
 */
export function ensureTrusted(claude: string, dir: string, env: Record<string, string>): void {
  if (isTrusted(dir)) return;
  const script = `
    set timeout 20
    cd {${dir}}
    spawn {${claude}} --model haiku --setting-sources {} --strict-mcp-config
    expect {
      -re "confirm" { sleep 0.5; send "\\033\\[B"; sleep 0.5; send "\\r" }
      timeout { exit 1 }
      eof { exit 1 }
    }
    sleep 3
    send "/exit\\r"
    set timeout 10
    expect eof
  `;
  spawnSync('expect', ['-c', script], { env, encoding: 'utf8' });
  if (!isTrusted(dir)) throw new Error(`could not mark ${dir} trusted for a background session`);
}
