import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Agent, InboxItem } from '@ap/shared';
import type { Reporter, SessionBackend, SessionSpec } from '../backend.ts';
import { git, type Workspace } from '../workspace.ts';

/** What a scripted agent can do: call its tools, and wait for its inbox, as a model would through the mod. */
export interface ScriptContext {
  agent: Agent;
  call(tool: string, args?: Record<string, unknown>, signal?: AbortSignal): Promise<{ text: string; isError: boolean; json(): any }>;
  /** Waits until an inbox item matches, and returns it. Everything pulled before it is kept for later waits. */
  receive(match?: (item: InboxItem) => boolean, timeoutMs?: number): Promise<InboxItem>;
  /** Runs git in the agent's clone of `repo`, as the agent: its pushes are attributed to it. */
  git(repo: string, ...args: string[]): string;
  /** Set when the agent is stopped; long scripts check it. */
  readonly signal: AbortSignal;
}

export type Script = (ctx: ScriptContext) => Promise<void>;

/**
 * Agents played by scripts instead of models, through the same MCP server,
 * gate and repositories as live agents. A scripted run is the regression
 * suite: it drives every flow at no cost.
 */
export class ScriptedBackend implements SessionBackend {
  private readonly runs = new Map<string, AbortController>();
  /** Scripts that threw, by agent name, so a test can fail loudly on them. */
  readonly errors: Array<{ agent: string; error: unknown }> = [];
  private readonly scripts: (agent: Agent) => Script | undefined;
  private readonly mcpUrl: string;
  private readonly reporter: Reporter;
  private readonly ws: Workspace;

  constructor(scripts: (agent: Agent) => Script | undefined, mcpUrl: string, reporter: Reporter, ws: Workspace) {
    this.scripts = scripts;
    this.mcpUrl = mcpUrl;
    this.reporter = reporter;
    this.ws = ws;
  }

  async start(spec: SessionSpec): Promise<void> {
    const script = this.scripts(spec.agent);
    if (!script) throw new Error(`no script for ${spec.agent.name}`);
    const abort = new AbortController();
    this.runs.set(spec.agent.id, abort);
    const client = new Client({ name: `scripted-${spec.agent.name}`, version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(this.mcpUrl), {
      requestInit: { headers: { Authorization: `Bearer ${spec.token}` } },
    }));
    this.reporter.session(spec.agent.id, `scripted-${spec.agent.id}`, null);

    const held: InboxItem[] = [];
    const call: ScriptContext['call'] = async (tool, args = {}, signal) => {
      const r: any = await client.callTool({ name: tool, arguments: args }, undefined, signal ? { signal } : undefined);
      const text = r.content?.[0]?.text ?? '';
      return { text, isError: Boolean(r.isError), json: () => JSON.parse(text) };
    };
    const receive: ScriptContext['receive'] = async (match = () => true, timeoutMs = 10_000) => {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const i = held.findIndex(match);
        if (i >= 0) return held.splice(i, 1)[0]!;
        if (abort.signal.aborted) throw new Error('stopped');
        if (Date.now() > deadline) throw new Error(`${spec.agent.name}: nothing matching arrived within ${timeoutMs} ms; held ${JSON.stringify(held)}`);
        const items: InboxItem[] = (await call('inbox')).json().items;
        held.push(...items);
        // A script takes in what it pulls at once, as the mod reports a message entering the session.
        const entered = items.filter((i) => i.kind === 'message').map((i) => i.id);
        if (entered.length) await call('meter', { entered });
        await new Promise((r) => setTimeout(r, 20));
      }
    };
    const dirs = this.ws.prepare(spec.agent);
    const env = this.ws.env(dirs);
    const inRepo: ScriptContext['git'] = (repo, ...args) =>
      git(repo === 'program' ? dirs.cwd : dirs.extra.find((d) => d.endsWith(`/${repo}`))!, ...args, { env });
    const ctx: ScriptContext = { agent: spec.agent, call, receive, git: inRepo, signal: abort.signal };

    void (async () => {
      this.reporter.state(spec.agent.id, 'working');
      try {
        await script(ctx);
        if (!abort.signal.aborted) this.reporter.state(spec.agent.id, 'idle');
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
}
