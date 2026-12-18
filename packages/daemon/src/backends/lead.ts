import { execFile, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Agent } from "@ap/shared";
import type { Reporter, SessionBackend, SessionSpec } from "../backend.ts";
import { programPlugins } from "../program-plugin.ts";
import { arrayOf, field, stringField } from "../json.ts";
import { MOD_DIR, effortOf, ownerEnv, type Workspace } from "../workspace.ts";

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

  constructor(
    ws: Workspace,
    mcpUrl: string,
    reporter: Reporter,
    claudePath: string,
    program: () => string,
    remoteControl = true,
  ) {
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
    const session = join(dirs.root, ".session");
    const settingsFile = join(session, "settings.json");
    const mcpFile = join(session, "mcp.json");
    const launchFile = join(session, "launch.json");
    // Built afresh, into one folder of plugins whatever the program shares, so
    // the session's options stay the same when that changes.
    programPlugins(dirs);
    this.ws.githostPlugin(dirs);
    const plugins = join(session, "program-plugins");
    mkdirSync(plugins, { recursive: true });
    writeFileSync(
      settingsFile,
      JSON.stringify(
        { ...this.ws.settings(dirs), ...effortOf(agent) },
        null,
        2,
      ),
    );
    writeFileSync(
      mcpFile,
      JSON.stringify({
        mcpServers: this.ws.mcpServers(this.mcpUrl, spec.token, dirs),
      }),
      { mode: 0o600 },
    );
    // The owner's plain environment, never the agent's. `claude --bg` hands
    // the session to Claude Code's shared daemon, whose environment is that of
    // whoever started it first: started from here with the lead's, it gave
    // every background session on the machine the lead's temporary folder,
    // git config and browser link, the owner's own and other runners'
    // included. The lead's variables reach its session through its settings,
    // which a background session reads its environment from (E18).
    const env = ownerEnv();
    // Remote Control works only on the machine's own login. A token here would
    // also become the credential of Claude Code's background service, if this
    // is what starts it, and no session in it could connect.
    if (this.remoteControl) delete env["CLAUDE_CODE_OAUTH_TOKEN"];
    for (const dir of [dirs.cwd, ...dirs.extra])
      ensureTrusted(this.claude, dir, env);

    const label = `${this.program()}-${agent.name}`;
    // What Claude Code keeps with a background session and starts it with
    // again. Everything that changes from one start to the next lives in the
    // files these name, never in the options themselves.
    const options = [
      // Remote Control is how the owner reaches the lead; an automated run has
      // no owner to reach, and leaves it off.
      "-n",
      label,
      ...(this.remoteControl ? ["--remote-control", label] : []),
      "--model",
      agent.model,
      // Claude in Chrome drives the owner's own browser, and the owner's
      // config may turn it on for every session (E29). The program's browser
      // is $PROGRAM_BROWSER.
      "--no-chrome",
      "--permission-mode",
      "dontAsk",
      // Nothing from the clone, as for every session on this machine: see
      // LocalBackend.
      "--setting-sources",
      "",
      "--settings",
      settingsFile,
      "--mcp-config",
      mcpFile,
      "--strict-mcp-config",
      "--plugin-dir",
      MOD_DIR,
      "--plugin-dir",
      plugins,
      ...(dirs.extra.length ? ["--add-dir", ...dirs.extra] : []),
    ];

    let resume =
      spec.resume && agent.sessionId !== null ? agent.sessionId : null;
    if (resume !== null) {
      // A background session outlives the daemon, but it is cut off from the
      // new one for good: Claude Code doesn't reconnect an MCP server that went
      // away. Restarting it in place, with the options it keeps, reconnects it
      // with its memory, under the same id and the same Remote Control session,
      // so the owner's link and thread carry on (E36). Starting it with
      // options of any kind makes a copy, with a link of its own.
      if (
        sameLaunch(launchFile, resume, options) &&
        (await this.respawn(resume, env))
      ) {
        if (this.remoteControl) void this.findUrl(agent.id, resume, env);
        return;
      }
      // Its options changed, or Claude Code no longer has it: resume its
      // conversation in a copy. Stop the old one first, so it never runs twice.
      const now = await this.conversationOf(resume, env);
      await this.halt(resume);
      resume = now;
    }

    const args = [
      "--bg",
      ...options,
      ...(resume !== null
        ? ["--resume", resume]
        : ["--", spec.first ?? agent.brief]),
    ];
    const { stdout, stderr } = await run(this.claude, args, {
      cwd: dirs.cwd,
      env,
    });
    // A background session takes an id of its own (it ignores --session-id);
    // its short id is the prefix.
    const short = (stdout + stderr).match(/backgrounded · ([0-9a-f]{8})/)?.[1];
    if (short === undefined)
      throw new Error(`claude --bg said: ${(stdout + stderr).trim()}`);
    let sessionId: string;
    try {
      sessionId = await this.sessionIdOf(short, env);
    } catch (err) {
      // Unrecorded, the session would run on with nobody to stop it.
      await run(this.claude, ["stop", short], { env }).catch(() => {});
      throw err;
    }
    writeFileSync(
      launchFile,
      JSON.stringify({ sessionId, options } satisfies Launch, null, 2),
    );
    this.reporter.session(agent.id, sessionId, null);
    if (this.remoteControl) void this.findUrl(agent.id, sessionId, env);
  }

  /**
   * Restarts a background session in place with `claude respawn`, running or
   * stopped, and waits until it runs. False when Claude Code has no record of
   * it, or it can't be seen to run, so the caller starts a copy instead.
   */
  private async respawn(
    sessionId: string,
    env: Record<string, string>,
  ): Promise<boolean> {
    try {
      await run(this.claude, ["respawn", sessionId.slice(0, 8)], { env });
    } catch {
      return false;
    }
    for (let i = 0; i < 20; i++) {
      if ((await this.running(sessionId, env)) === true) return true;
      await new Promise((r) => setTimeout(r, 500));
    }
    return false;
  }

  /** Whether a background session is still running, by `claude agents`; undefined when that can't say. */
  private async running(
    sessionId: string,
    env: Record<string, string>,
  ): Promise<boolean | undefined> {
    try {
      const { stdout } = await run(this.claude, ["agents", "--json"], { env });
      // A conversation copied in place, as when the owner's account changes,
      // has a new session id; the background session keeps its short one.
      const short = sessionId.slice(0, 8);
      const found = listed(stdout).find(
        (a) => a.id === short || a.sessionId === sessionId,
      );
      return (found?.status ?? "") !== "";
    } catch {
      return undefined;
    }
  }

  /**
   * The session id a background session's conversation has now. Copied in
   * place, as when the owner's account changes, it goes on under a new one, and
   * the one the daemon recorded names the copy that stopped there.
   */
  private async conversationOf(
    sessionId: string,
    env: Record<string, string>,
  ): Promise<string> {
    const { stdout } = await run(this.claude, ["agents", "--json", "--all"], {
      env,
    });
    const short = sessionId.slice(0, 8);
    return listed(stdout).find((a) => a.id === short)?.sessionId ?? sessionId;
  }

  private async sessionIdOf(
    short: string,
    env: Record<string, string>,
  ): Promise<string> {
    for (let i = 0; i < 10; i++) {
      const { stdout } = await run(this.claude, ["agents", "--json"], { env });
      const found = listed(stdout).find((a) => a.id === short);
      if (found) return found.sessionId;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(
      `background session ${short} doesn't appear in claude agents`,
    );
  }

  /**
   * The Remote Control link appears in the session's terminal output a few
   * seconds after it starts; the last one there is the session's now.
   */
  private async findUrl(
    id: string,
    sessionId: string,
    env: Record<string, string>,
  ): Promise<void> {
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const { stdout } = await run(
          this.claude,
          ["logs", sessionId.slice(0, 8)],
          { env },
        );
        const url = stdout
          .match(/https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+/g)
          ?.at(-1);
        if (url !== undefined) {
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
   * off from the program for good. Restarting it restores the connection with
   * its memory, and its Remote Control link.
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
    await run(this.claude, ["stop", sessionId.slice(0, 8)], { env }).catch(
      () => {},
    );
    for (let i = 0; i < 20; i++) {
      if ((await this.running(sessionId, env)) === false) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(
      `session ${sessionId.slice(0, 8)} is still running after claude stop`,
    );
  }

  async stop(agent: Agent): Promise<void> {
    if (agent.sessionId === null) return;
    await run(this.claude, ["stop", agent.sessionId.slice(0, 8)], {
      env: scrubbed(),
    }).catch(() => {});
  }
}

/** A background session as `claude agents --json` lists it. */
interface Listed {
  id: string | undefined;
  sessionId: string;
  status: string | undefined;
}

/** The background sessions `claude agents --json` printed. */
function listed(stdout: string): Listed[] {
  const value: unknown = JSON.parse(stdout);
  const list = arrayOf(value);
  if (list === undefined)
    throw new Error(`claude agents --json printed no list: ${stdout}`);
  return list.flatMap((a) => {
    const sessionId = stringField(a, "sessionId");
    return sessionId === undefined
      ? []
      : [
          {
            id: stringField(a, "id"),
            sessionId,
            status: stringField(a, "status"),
          },
        ];
  });
}

/** How the daemon last started a lead's background session: its id, and the options Claude Code keeps with it. */
interface Launch {
  sessionId: string;
  options: string[];
}

/**
 * Whether `sessionId` was last started with exactly `options`, so restarting
 * it as Claude Code kept it is the same as starting it now.
 */
function sameLaunch(
  file: string,
  sessionId: string,
  options: string[],
): boolean {
  try {
    const last: unknown = JSON.parse(readFileSync(file, "utf8"));
    return (
      field(last, "sessionId") === sessionId &&
      JSON.stringify(field(last, "options")) === JSON.stringify(options)
    );
  } catch {
    return false;
  }
}

/** The daemon's environment without the variables that make a child believe it is nested in a session. */
export function scrubbed(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (
      v === undefined ||
      k === "CLAUDECODE" ||
      k === "AI_AGENT" ||
      (k.startsWith("CLAUDE_CODE_") && k !== "CLAUDE_CODE_OAUTH_TOKEN")
    )
      continue;
    env[k] = v;
  }
  return env;
}

function isTrusted(dir: string): boolean {
  try {
    const config: unknown = JSON.parse(
      readFileSync(join(homedir(), ".claude.json"), "utf8"),
    );
    return (
      field(field(field(config, "projects"), dir), "hasTrustDialogAccepted") ===
      true
    );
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
export function ensureTrusted(
  claude: string,
  dir: string,
  env: Record<string, string>,
): void {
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
  spawnSync("expect", ["-c", script], { env, encoding: "utf8" });
  if (!isTrusted(dir))
    throw new Error(`could not mark ${dir} trusted for a background session`);
}
