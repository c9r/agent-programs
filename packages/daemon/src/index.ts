import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import { WebSocketServer } from "ws";
import { LIVE, type Agent, type Backend } from "@ap/shared";
import type { SessionBackend } from "./backend.ts";
import { ProgramBrowser } from "./browser.ts";
import { findConnectors } from "./connectors.ts";
import {
  CONNECTOR_PATH,
  connectorApp,
  connectorName,
  connectorToken,
  forConnector,
} from "./connector.ts";
import { PLAYWRIGHT_VERSION, ProgramWebKit, versionRefusal } from "./webkit.ts";
import { CloudBackend } from "./backends/cloud.ts";
import { LeadBackend } from "./backends/lead.ts";
import { LocalBackend } from "./backends/local.ts";
import { ScriptedBackend, type Script } from "./backends/scripted.ts";
import { Daemon, QUIET_MS } from "./daemon.ts";
import { agentApp, listen, ownerApp } from "./http.ts";
import { MachineProcesses } from "./processes.ts";
import { Reader } from "./reader.ts";
import { linkRelay, type RelayConfig, type RelayLink } from "./relay.ts";
import { Store } from "./store.ts";
import { watchPushes } from "./pushes.ts";
import { Transcripts } from "./transcripts.ts";
import { Workspace, type Reach } from "./workspace.ts";

export { Daemon } from "./daemon.ts";
export { Store } from "./store.ts";
export { Workspace, git, type Reach } from "./workspace.ts";
export { TEMPLATE, createRepository, foundProgram } from "./found.ts";
export { readRelayConfig, type RelayConfig } from "./relay.ts";
export { CONNECTOR_PATH, connectorName } from "./connector.ts";
export { isOwnerConnector, pickConnectors } from "./connectors.ts";
export {
  Transcripts,
  keptTranscripts,
  projectFolder,
  promptOf,
  responseOf,
  typedByOwner,
  type Prompt,
} from "./transcripts.ts";
export type { Script, ScriptContext } from "./backends/scripted.ts";

export interface DaemonOptions {
  /** Where the program lives on disk: its event log, repositories and agents' clones. */
  root: string;
  /** Whether the owner's Claude chats reach the program through a connector on the relay (notebooks/owner-connector.md). Off unless the owner asks for it. */
  ownerConnector?: boolean;
  agentPort?: number;
  ownerPort?: number;
  /** Play every agent with a script instead of a model: the scripted runs. */
  scripts?: (agent: Agent) => Script | undefined;
  /** The Claude Code executable sessions run on. */
  claude?: string;
  /** What agents may reach beyond their own folders. */
  reach?: Reach;
  /** The repository whose `main` holds the program's roles, in `roles/`: the program repository, unless the program keeps them in a deliverable. */
  rolesRepo?: string;
  /** Whether the program lead's session takes Remote Control: on, unless no owner will use it. */
  remoteControl?: boolean;
  /**
   * The relay cloud agents reach the daemon through, such as
   * `readRelayConfig()` reads from ~/.agent-programs/relay.json. Without one
   * there are no cloud agents.
   */
  relay?: RelayConfig | null;
  /** Where Claude Code files sessions' transcripts, which the platform keeps a copy of: `~/.claude/projects` unless a test says otherwise. */
  transcripts?: string;
}

export interface RunningDaemon {
  daemon: Daemon;
  ownerToken: string;
  ownerUrl: string;
  mcpUrl: string;
  /** Where cloud agents reach the daemon, when it has a relay. */
  relayUrl: string | null;
  /** The owner's connector, which any of the owner's Claude chats adds by this URL and token, when the daemon has a relay. */
  connector: { url: string; token: string; name: string } | null;
  loginUrl(): string;
  /** The scripted backend, when the daemon plays agents from scripts. */
  scripted: ScriptedBackend | undefined;
  /** Copies what agents' transcripts gained now, rather than at the next pass. */
  keepTranscripts(): Promise<void>;
  close(): Promise<void>;
}

export async function startDaemon(opts: DaemonOptions): Promise<RunningDaemon> {
  const ws = new Workspace(opts.root, opts.reach, opts.rolesRepo);
  // Browsers for the program's agents, one for each connection. Scripted runs
  // play agents without one.
  const browser =
    !opts.scripts && (opts.reach?.browser ?? true) && ProgramBrowser.available()
      ? new ProgramBrowser(opts.root, { web: opts.reach?.web ?? true })
      : null;
  // And Safari's engine, for a program that reaches the web: WebKit's network
  // process runs in WebKit's own sandbox, which reaches any host (webkit.ts).
  const webkit =
    !opts.scripts &&
    (opts.reach?.browser ?? true) &&
    (opts.reach?.web ?? true) &&
    ProgramWebKit.available()
      ? new ProgramWebKit(opts.root)
      : null;
  const store = new Store(join(opts.root, "daemon.db"));
  // The owner token outlives the daemon, so a browser signed in once stays
  // signed in across restarts. It lives in a file readable by the owner alone,
  // outside every agent's sandbox and the program's browser, which is also how
  // the owner's own tools on this machine sign in. Deleting the file revokes
  // it: the next start mints another.
  const tokenFile = join(opts.root, "owner-token");
  const kept = existsSync(tokenFile)
    ? readFileSync(tokenFile, "utf8").trim()
    : "";
  const ownerToken = /^apo_[A-Za-z0-9_-]{32}$/.test(kept)
    ? kept
    : "apo_" + randomBytes(24).toString("base64url");
  writeFileSync(tokenFile, ownerToken + "\n", { mode: 0o600 });
  chmodSync(tokenFile, 0o600);
  const claude =
    opts.claude ??
    execFileSync("which", ["claude"], { encoding: "utf8" }).trim();

  // The daemon and its backends refer to each other: backends report into the
  // daemon.
  const backends: Partial<Record<Backend, SessionBackend>> = {};
  let local: LocalBackend | undefined;
  const daemon = new Daemon(
    store,
    backends,
    opts.scripts ? "scripted" : undefined,
  );

  // The owner UI starts after the agents' port; views link to it once it has.
  let ownerBase: string | null = null;
  const agentsApp = agentApp(daemon, ws, () => ownerBase);
  const agents = await listen(agentsApp, opts.agentPort ?? 0);
  const mcpUrl = `http://127.0.0.1:${agents.port}/mcp`;
  ws.gitBase = `http://127.0.0.1:${agents.port}/git`;
  if (browser || webkit) {
    // An agent's browsers, on the agents' port with its current browser key in
    // the path, before any session starts, so each gets its endpoints.
    const sockets = new WebSocketServer({
      noServer: true,
      maxPayload: 256 * 1024 * 1024,
    });
    agents.on(
      "upgrade",
      (req: IncomingMessage, socket: Duplex, head: Buffer) => {
        const [, kind, key] =
          req.url?.match(/^\/(browser|webkit)\/([A-Za-z0-9_-]+)$/) ?? [];
        const serving =
          kind === "browser" ? browser : kind === "webkit" ? webkit : null;
        const who =
          key !== undefined ? store.agentForBrowserKey(key) : undefined;
        const a = who !== undefined ? daemon.state.agents[who] : undefined;
        if (!serving || !a || !LIVE.has(a.state)) {
          socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
          return;
        }
        // Refused before a WebKit starts, in words that say which version to use.
        const refusal =
          kind === "webkit" ? versionRefusal(req.headers["user-agent"]) : null;
        if (refusal !== null) {
          socket.end(
            `HTTP/1.1 428 Precondition Required\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n${refusal}\n`,
          );
          return;
        }
        sockets.handleUpgrade(req, socket, head, (conn) =>
          serving.connect(join(ws.agents, a.name), conn),
        );
      },
    );
    if (browser) ws.browser = `ws://127.0.0.1:${agents.port}/browser`;
    if (webkit)
      ws.webkit = {
        base: `ws://127.0.0.1:${agents.port}/webkit`,
        version: PLAYWRIGHT_VERSION,
      };
  }
  const owner = ownerApp(daemon, opts.root, ownerToken);
  const ownerServer = await listen(owner.app, opts.ownerPort ?? 0);
  const ownerUrl = `http://127.0.0.1:${ownerServer.port}`;
  ownerBase = ownerUrl;
  // Where `pnpm ui` finds the UI.
  writeFileSync(join(opts.root, "owner-url"), ownerUrl + "\n");

  // Cloud agents reach the agents' port through the relay, on a channel this
  // program keeps; and the owner's Claude chats reach the owner's connector
  // through the same channel, under /owner, with a token of its own.
  let relay: RelayLink | null = null;
  let connector: RunningDaemon["connector"] = null;
  let closeConnector = () => {};
  // Bound once transcripts are kept, below.
  let keepNow: () => Promise<void> = async () => {};
  // The connector's tools are the owner's: no agent's session may have them,
  // whatever the program names (`Reach.connectors`), and local or cloud.
  ws.ownerConnector =
    opts.ownerConnector === true ? connectorName(opts.root) : null;
  if (opts.relay) {
    const channel = channelOf(opts.root);
    const url = `${opts.relay.url}/${channel}${CONNECTOR_PATH}`;
    const owner =
      opts.ownerConnector === true
        ? connectorApp(daemon, {
            token: connectorToken(opts.root),
            url,
            keep: () => keepNow(),
            ownerUrl: () => ownerBase,
          })
        : null;
    if (owner) {
      closeConnector = owner.close;
      connector = {
        url,
        token: connectorToken(opts.root),
        name: ws.ownerConnector!,
      };
    }
    relay = linkRelay(opts.relay, channel, (req) =>
      Promise.resolve(
        owner && forConnector(new URL(req.url).pathname)
          ? owner.app.fetch(req)
          : agentsApp.fetch(req),
      ),
    );
    try {
      await relay.ready;
      ws.connectCloud(relay.base);
      // Where `pnpm connector` finds it.
      if (owner) writeFileSync(join(opts.root, "connector-url"), url + "\n");
    } catch (err) {
      closeConnector();
      relay.close();
      agents.close();
      ownerServer.close();
      owner?.close();
      await browser?.close();
      await webkit?.close();
      store.close();
      throw err;
    }
  }

  let scripted: ScriptedBackend | undefined;
  if (opts.scripts) {
    scripted = new ScriptedBackend(
      opts.scripts,
      mcpUrl,
      daemon.reporter,
      ws,
      relay?.base ?? null,
    );
    backends.scripted = scripted;
  } else {
    // The owner's connectors the program names, found once, before any
    // session starts or resumes. One that isn't there leaves the program
    // without it, not stopped.
    const { found, missing, refused } = await findConnectors(
      claude,
      opts.reach?.connectors ?? [],
      ws.ownerConnector ?? undefined,
    );
    ws.connectors = found;
    if (missing.length)
      console.error(
        `no claude.ai connector named ${missing.join(", ")} on the owner's account; the program's agents go without it`,
      );
    if (refused.length)
      console.error(
        `${refused.join(", ")} is an owner's connector, which acts as the owner; no program's agents get one`,
      );
    local = new LocalBackend(ws, mcpUrl, daemon.reporter, claude);
    backends.local = local;
    backends.lead = new LeadBackend(
      ws,
      mcpUrl,
      daemon.reporter,
      claude,
      () => daemon.state.settings?.name ?? "program",
      opts.remoteControl ?? true,
    );
    if (relay) backends.cloud = new CloudBackend(ws, daemon.reporter, claude);
  }

  daemon.repository = ws;
  ws.installHooks();
  const stopWatching = watchPushes(store, ws.pushLog);
  await daemon.resumeAll();
  // Sessions that lose their connection to the platform are restarted: a
  // program-mod polls every few seconds, so two quiet minutes mean it's gone.
  const watchedSince = performance.now();
  // One whose mod still polls can have lost the tools alone: those are
  // reconnected in place, with nothing of its work interrupted.
  const liveness = setInterval(() => {
    void daemon.reviveQuiet(QUIET_MS, watchedSince);
    void local?.reconnect().then((ids) => {
      for (const id of ids)
        console.log(
          `reconnected ${daemon.state.agents[id]?.name ?? id} to the program's tools`,
        );
    });
  }, 30_000);
  // What agents' commands leave running, which only the platform can see and
  // stop. Scripted runs start no agent processes.
  // And, once an agent has ended and nothing of its runs, the disk its folder
  // holds that can be rebuilt or recovered.
  if (!opts.scripts) daemon.processes = new MachineProcesses(ws.agents);
  daemon.folders = ws;
  daemon.programRoot = opts.root;
  const reader = new Reader(join(opts.root, "daemon.db"));
  daemon.reader = reader;
  let sweeping = false;
  const sweeper = setInterval(() => {
    if (sweeping) return;
    sweeping = true;
    daemon
      .sweepProcesses(STRAY_MS)
      .catch((err: unknown) => console.error("process sweep failed", err))
      .finally(() => (sweeping = false));
  }, 60_000);
  // Agents' transcripts, kept with the program as they grow, and what the
  // owner typed straight into a session, brought into the log from them.
  const transcripts = new Transcripts(
    opts.root,
    {
      kept: (a, sessionId, path) =>
        daemon.transcriptKept(a.id, sessionId, path),
      typed: (a, text, at, sentAt) =>
        daemon.typedInSession(a.id, text, at, sentAt),
      said: (a, text, at) => daemon.saidInSession(a.id, text, at),
      seen: (a, prompts, reply) => daemon.seenInSession(a.id, prompts, reply),
    },
    opts.transcripts === undefined ? {} : { projects: opts.transcripts },
  );
  const keepTranscripts = () =>
    transcripts
      .keep(Object.values(daemon.state.agents))
      .catch((err: unknown) =>
        console.error("keeping transcripts failed", err),
      );
  keepNow = keepTranscripts;
  void keepTranscripts();
  const keeper = setInterval(() => void keepTranscripts(), TRANSCRIPT_MS);

  return {
    daemon,
    ownerToken,
    ownerUrl,
    mcpUrl,
    scripted,
    relayUrl: relay?.base ?? null,
    connector,
    loginUrl: () => `${ownerUrl}/login/${owner.loginCode()}`,
    keepTranscripts,
    async close() {
      stopWatching();
      clearInterval(liveness);
      clearInterval(sweeper);
      clearInterval(keeper);
      relay?.close();
      closeConnector();
      for (const b of Object.values(backends)) await b.detach?.();
      for (const server of [agents, ownerServer]) {
        server.close();
        // A held request, such as the UI's event stream, would keep
        // the port open.
        if ("closeAllConnections" in server) server.closeAllConnections();
      }
      owner.close();
      await browser?.close();
      await webkit?.close();
      // What the transcripts gained since the last pass, before the log closes.
      await keepTranscripts();
      await reader.close();
      store.close();
    },
  };
}

/**
 * How often agents' transcripts are copied, and what the owner typed into a
 * session reaches the log: often enough that the owner's side of a
 * conversation shows beside the platform's messages while it is current.
 */
const TRANSCRIPT_MS = 30_000;

/**
 * How long a live agent's process may run on after the command that started
 * it ended. Long enough for a server an agent starts and uses over a few
 * commands; short enough that a forgotten one doesn't hold the machine for
 * hours, as orphaned gate servers did in the githost run (notebooks/lessons.md).
 */
const STRAY_MS = 30 * 60_000;

/** The program's relay channel: random, made once, kept with the program. */
function channelOf(root: string): string {
  const file = join(root, "relay-channel");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const channel = "p-" + randomBytes(12).toString("hex");
  writeFileSync(file, channel + "\n");
  return channel;
}
