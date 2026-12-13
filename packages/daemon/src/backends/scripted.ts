import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Agent, InboxItem } from "@ap/shared";
import type { Reporter, SessionBackend, SessionSpec } from "../backend.ts";
import { arrayOf, field, isRecord, stringField } from "../json.ts";
import { gitAsync as git, type Workspace } from "../workspace.ts";

/** What a scripted agent can do: call its tools, and wait for its inbox, as a model would through the mod. */
export interface ScriptContext {
  agent: Agent;
  call(
    tool: string,
    args?: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<{ text: string; isError: boolean; json(): unknown }>;
  /** Waits until an inbox item matches, and returns it. Everything pulled before it is kept for later waits. */
  receive(
    match?: (item: InboxItem) => boolean,
    timeoutMs?: number,
  ): Promise<InboxItem>;
  /**
   * Runs git in the agent's clone of `repo`, as the agent: its pushes are
   * attributed to it. Asynchronous: scripts run in the daemon's process, and a
   * cloud agent's git goes through the relay back into it.
   */
  git(repo: string, ...args: string[]): Promise<string>;
  /** Set when the agent is stopped; long scripts check it. */
  readonly signal: AbortSignal;
}

export type Script = (ctx: ScriptContext) => Promise<void>;

/** Whether a value is an inbox item, as the `inbox` tool lists one. */
function isInboxItem(value: unknown): value is InboxItem {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.from !== "string"
  )
    return false;
  if (value.kind === "goal") return typeof value.condition === "string";
  return (
    value.kind === "message" &&
    typeof value.text === "string" &&
    (value.asUser === undefined || typeof value.asUser === "boolean")
  );
}

/**
 * Agents played by scripts instead of models, through the same MCP server, gate
 * and repositories as live agents. A scripted run is the regression suite: it
 * drives every flow at no cost.
 */
export class ScriptedBackend implements SessionBackend {
  private readonly runs = new Map<string, AbortController>();
  /** Scripts that threw, by agent name, so a test can fail loudly on them. */
  readonly errors: Array<{ agent: string; error: unknown }> = [];
  private readonly scripts: (agent: Agent) => Script | undefined;
  private readonly mcpUrl: string;
  private readonly reporter: Reporter;
  private readonly ws: Workspace;
  /** The relay, when the daemon has one: scripted cloud agents reach the daemon only through it. */
  private readonly relay: string | null;

  constructor(
    scripts: (agent: Agent) => Script | undefined,
    mcpUrl: string,
    reporter: Reporter,
    ws: Workspace,
    relay: string | null = null,
  ) {
    this.scripts = scripts;
    this.mcpUrl = mcpUrl;
    this.reporter = reporter;
    this.ws = ws;
    this.relay = relay;
  }

  async start(spec: SessionSpec): Promise<void> {
    const script = this.scripts(spec.agent);
    if (!script) throw new Error(`no script for ${spec.agent.name}`);
    const abort = new AbortController();
    this.runs.set(spec.agent.id, abort);
    // A scripted cloud agent stands where a container does: it has a session id
    // and the relay's address, no token and no path to the daemon's disk.
    const cloud = spec.agent.backend === "cloud" && this.relay !== null;
    const key = randomBytes(12).toString("hex");
    const identity: Record<string, string> = cloud
      ? { "X-Agent-Session": `cse_${key}` }
      : { Authorization: `Bearer ${spec.token}` };
    this.reporter.session(
      spec.agent.id,
      cloud ? `session_${key}` : `scripted-${spec.agent.id}`,
      null,
    );
    const client = new Client({
      name: `scripted-${spec.agent.name}`,
      version: "0",
    });
    await client.connect(
      new StreamableHTTPClientTransport(
        new URL(cloud ? `${this.relay}/mcp` : this.mcpUrl),
        {
          requestInit: { headers: identity },
        },
      ),
    );

    const held: InboxItem[] = [];
    const call: ScriptContext["call"] = async (tool, args = {}, signal) => {
      const r: unknown = await client.callTool(
        { name: tool, arguments: args },
        undefined,
        signal ? { signal } : undefined,
      );
      const text = stringField(arrayOf(field(r, "content"))?.[0], "text") ?? "";
      return {
        text,
        isError: field(r, "isError") === true,
        json: () => {
          const value: unknown = JSON.parse(text);
          return value;
        },
      };
    };
    // A deadline for a script that is already failing: one that passes is
    // done long before it. Generous, because a loaded machine (a live program
    // building beside the suite) stretches every step.
    const receive: ScriptContext["receive"] = async (
      match = () => true,
      timeoutMs = 60_000,
    ) => {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const i = held.findIndex(match);
        if (i >= 0) return held.splice(i, 1)[0]!;
        if (abort.signal.aborted) throw new Error("stopped");
        if (Date.now() > deadline)
          throw new Error(
            `${spec.agent.name}: nothing matching arrived within ${timeoutMs} ms; held ${JSON.stringify(held)}`,
          );
        const items = arrayOf(field((await call("inbox")).json(), "items"));
        if (items === undefined || !items.every(isInboxItem))
          throw new Error(
            `${spec.agent.name}: the inbox replied with something other than items`,
          );
        held.push(...items);
        if (items.length) await call("ack", { items: items.map((i) => i.id) });
        await new Promise((r) => setTimeout(r, 20));
      }
    };
    let inRepo: ScriptContext["git"];
    if (cloud) {
      // As the cloud setup script does: clone over HTTP through the relay, the
      // session id as a header.
      const root = join(this.ws.agents, spec.agent.name);
      mkdirSync(root, { recursive: true });
      const env = {
        PATH: process.env.PATH ?? "",
        HOME: root,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
        GIT_TERMINAL_PROMPT: "0",
      };
      await git(
        root,
        "config",
        "--global",
        `http.${this.relay}/.extraHeader`,
        `X-Agent-Session: cse_${key}`,
        { env },
      );
      await git(root, "config", "--global", "user.name", spec.agent.name, {
        env,
      });
      await git(
        root,
        "config",
        "--global",
        "user.email",
        `${spec.agent.name}@agents.invalid`,
        { env },
      );
      inRepo = async (repo, ...args) => {
        const dir = join(root, repo);
        if (!existsSync(dir))
          await git(
            root,
            "clone",
            "--quiet",
            `${this.relay}/git/${repo}.git`,
            dir,
            { env },
          );
        return git(dir, ...args, { env });
      };
    } else {
      const dirs = this.ws.prepare(spec.agent, spec.token);
      const env = this.ws.env(dirs);
      inRepo = (repo, ...args) =>
        git(
          repo === "program"
            ? dirs.cwd
            : dirs.extra.find((d) => d.endsWith(`/${repo}`))!,
          ...args,
          { env },
        );
    }
    const ctx: ScriptContext = {
      agent: spec.agent,
      call,
      receive,
      git: inRepo,
      signal: abort.signal,
    };

    void (async () => {
      this.reporter.state(spec.agent.id, "working");
      try {
        await script(ctx);
        if (!abort.signal.aborted) this.reporter.state(spec.agent.id, "idle");
      } catch (error) {
        if (!abort.signal.aborted) {
          this.errors.push({ agent: spec.agent.name, error });
          this.reporter.ended(spec.agent.id, `script failed: ${String(error)}`);
        }
      } finally {
        await client.close().catch(() => {});
      }
    })();
  }

  async stop(agent: Agent): Promise<void> {
    this.runs.get(agent.id)?.abort();
    this.runs.delete(agent.id);
  }

  async detach(): Promise<void> {
    for (const abort of this.runs.values()) abort.abort();
    this.runs.clear();
  }
}
