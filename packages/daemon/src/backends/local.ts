import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  query,
  type Query,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import type { Agent } from "@ap/shared";
import type { Reporter, SessionBackend, SessionSpec } from "../backend.ts";
import { programPlugins } from "../program-plugin.ts";
import { MOD_DIR, effortOf, type Workspace } from "../workspace.ts";

interface Running {
  query: Query;
  /** Ends the session's input, which ends the session. */
  close(): void;
}

/**
 * Local agents as Agent SDK sessions on the owner's subscription login (E1). A
 * session stays live, holding its input open, until its supervisor stops it: a
 * closed session can't be reached (E9). Its brief is its first message; every
 * later message and goal arrives through its program-mod (E13).
 */
export class LocalBackend implements SessionBackend {
  private readonly running = new Map<string, Running>();
  private readonly ws: Workspace;
  private readonly mcpUrl: string;
  private readonly reporter: Reporter;
  private readonly claude: string;

  constructor(
    ws: Workspace,
    mcpUrl: string,
    reporter: Reporter,
    claudePath: string,
  ) {
    this.ws = ws;
    this.mcpUrl = mcpUrl;
    this.reporter = reporter;
    this.claude = claudePath;
  }

  async start(spec: SessionSpec): Promise<void> {
    const { agent } = spec;
    const dirs = this.ws.prepare(agent, spec.token);
    const settings = { ...this.ws.settings(dirs), ...effortOf(agent) };
    const program = programPlugins(dirs);
    const githost = this.ws.githostPlugin(dirs);
    if (githost !== null) program.push(githost);
    const log = join(dirs.root, ".session", "sdk.log");
    writeFileSync(
      join(dirs.root, ".session", "settings.json"),
      JSON.stringify(settings, null, 2),
    );

    let closeInput!: () => void;
    const closed = new Promise<void>((r) => (closeInput = r));
    async function* input(): AsyncGenerator<SDKUserMessage> {
      if (!spec.resume) {
        yield {
          type: "user",
          message: { role: "user", content: spec.first ?? agent.brief },
          parent_tool_use_id: null,
          session_id: "",
        };
      }
      await closed;
    }

    const q = query({
      prompt: input(),
      options: {
        pathToClaudeCodeExecutable: this.claude,
        cwd: dirs.cwd,
        additionalDirectories: dirs.extra,
        model: agent.model,
        env: this.ws.env(dirs),
        // No settings from the clone: they could carry hooks, which run
        // outside the sandbox. The program's CLAUDE.md arrives with the guide,
        // and its skills, subagents and commands as a plugin without them.
        settingSources: [],
        systemPrompt: { type: "preset", preset: "claude_code" },
        settings,
        ...(settings.sandbox === undefined
          ? {}
          : { sandbox: settings.sandbox }),
        permissionMode: "dontAsk",
        plugins: [
          { type: "local", path: MOD_DIR },
          ...program.map((path) => ({ type: "local" as const, path })),
        ],
        mcpServers: this.ws.mcpServers(this.mcpUrl, spec.token, dirs),
        strictMcpConfig: true,
        ...(spec.resume && agent.sessionId !== null
          ? { resume: agent.sessionId }
          : {}),
        stderr: (d: string) => appendFileSync(log, d),
      },
    });
    const run: Running = { query: q, close: closeInput };
    this.running.set(agent.id, run);

    // The session id arrives with the first message; spawn returns once it has.
    let started!: () => void;
    let failed!: (e: unknown) => void;
    const ready = new Promise<void>((res, rej) => {
      started = res;
      failed = rej;
    });
    void (async () => {
      try {
        for await (const m of q) {
          if (m.type === "system" && m.subtype === "init") {
            this.reporter.session(agent.id, m.session_id, null);
            started();
          } else if (m.type === "result") {
            // The SDK's own cost, which the live smoke checks the mod's metering against.
            appendFileSync(
              log,
              `[result] ${m.subtype} sdk_cost=${m.total_cost_usd}\n`,
            );
          }
        }
        // A session that ends before it starts fails the start, not hangs it
        // (a no-op once it started).
        failed(new Error("the session ended before it started"));
        if (this.running.get(agent.id) === run)
          this.reporter.ended(agent.id, "its session ended");
      } catch (err) {
        failed(err);
        if (this.running.get(agent.id) === run)
          this.reporter.ended(agent.id, `its session failed: ${String(err)}`);
      } finally {
        if (this.running.get(agent.id) === run) this.running.delete(agent.id);
      }
    })();
    // A resumed session sends nothing until its mod delivers something, so
    // don't wait for init. Nothing awaits its start then, and one stopped
    // before it starts must not end the daemon with an unhandled rejection:
    // its end is reported above.
    if (spec.resume) ready.catch(() => {});
    else await ready;
  }

  /**
   * Reconnects the sessions that lost the platform's tools. Claude Code gives a
   * server up for good after a few failed tries, and asks a server that connected
   * for its tools only once, so a session that met the daemon while it was slow
   * would otherwise go on working, unable to send, report or be reached.
   * Returns the agents reconnected.
   */
  async reconnect(): Promise<string[]> {
    const back = await Promise.all(
      [...this.running].map(async ([id, { query: q }]) => {
        try {
          const servers = await q.mcpServerStatus();
          const program = servers.find((s) => s.name === "program");
          if (
            program?.status !== "failed" &&
            !(program?.status === "connected" && program.tools?.length === 0)
          )
            return null;
          await q.reconnectMcpServer("program");
          return id;
        } catch {
          // Not started yet, ending, or still refused: the next round asks again.
          return null;
        }
      }),
    );
    return back.filter((id) => id !== null);
  }

  async stop(agent: Agent): Promise<void> {
    const run = this.running.get(agent.id);
    if (!run) return;
    this.running.delete(agent.id);
    run.close();
    await run.query.interrupt().catch(() => {});
    run.query.close?.();
  }

  async detach(): Promise<void> {
    for (const [id, run] of this.running) {
      this.running.delete(id);
      run.close();
      run.query.close?.();
    }
  }
}
