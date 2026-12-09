import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { Agent, Backend } from '@ap/shared';
import type { SessionBackend } from './backend.ts';
import { LeadBackend } from './backends/lead.ts';
import { LocalBackend } from './backends/local.ts';
import { ScriptedBackend, type Script } from './backends/scripted.ts';
import { Daemon } from './daemon.ts';
import { agentApp, listen, ownerApp } from './http.ts';
import { Store } from './store.ts';
import { watchPushes } from './pushes.ts';
import { Workspace, type Reach } from './workspace.ts';

export { Daemon } from './daemon.ts';
export { Store } from './store.ts';
export { Workspace, git, type Reach } from './workspace.ts';
export type { Script, ScriptContext } from './backends/scripted.ts';

export interface DaemonOptions {
  /** Where the program lives on disk: its event log, repositories and agents' clones. */
  root: string;
  agentPort?: number;
  ownerPort?: number;
  /** Play every agent with a script instead of a model: the scripted runs. */
  scripts?: (agent: Agent) => Script | undefined;
  /** The Claude Code executable sessions run on. */
  claude?: string;
  /** What agents may reach beyond their own folders. */
  reach?: Reach;
  /** Whether the program lead's session takes Remote Control: on, unless no owner will use it. */
  remoteControl?: boolean;
}

export interface RunningDaemon {
  daemon: Daemon;
  ownerToken: string;
  ownerUrl: string;
  mcpUrl: string;
  loginUrl(): string;
  scripted?: ScriptedBackend;
  close(): Promise<void>;
}

export async function startDaemon(opts: DaemonOptions): Promise<RunningDaemon> {
  const ws = new Workspace(opts.root, opts.reach);
  const store = new Store(join(opts.root, 'daemon.db'));
  const ownerToken = 'apo_' + randomBytes(24).toString('base64url');
  const claude = opts.claude ?? execFileSync('which', ['claude'], { encoding: 'utf8' }).trim();

  // The daemon and its backends refer to each other: backends report into the daemon.
  const backends: Partial<Record<Backend, SessionBackend>> = {};
  const daemon = new Daemon(store, backends, opts.scripts ? 'scripted' : undefined);

  const agents = await listen(agentApp(daemon), opts.agentPort ?? 0);
  const mcpUrl = `http://127.0.0.1:${agents.port}/mcp`;
  const owner = ownerApp(store, opts.root, daemon, ownerToken);
  const ownerServer = await listen(owner.app, opts.ownerPort ?? 0);
  const ownerUrl = `http://127.0.0.1:${ownerServer.port}`;

  let scripted: ScriptedBackend | undefined;
  if (opts.scripts) {
    scripted = new ScriptedBackend(opts.scripts, mcpUrl, daemon.reporter, ws);
    backends.scripted = scripted;
  } else {
    backends.local = new LocalBackend(ws, mcpUrl, daemon.reporter, claude);
    backends.lead = new LeadBackend(ws, mcpUrl, daemon.reporter, claude, () => daemon.state.settings?.name ?? 'program', opts.remoteControl ?? true);
  }

  ws.installHooks();
  const stopWatching = watchPushes(store, ws.pushLog, ws.agents);
  await daemon.resumeAll();

  return {
    daemon, ownerToken, ownerUrl, mcpUrl, scripted,
    loginUrl: () => `${ownerUrl}/login/${owner.loginCode()}`,
    async close() {
      stopWatching();
      for (const b of Object.values(backends)) await b.detach?.();
      agents.close();
      ownerServer.close();
      store.close();
    },
  };
}
