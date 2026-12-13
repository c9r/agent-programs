import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  query,
  type McpServerStatus,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { ownerEnv } from "./workspace.ts";

/**
 * How a session reaches one of the owner's claude.ai connectors: through
 * Anthropic's proxy, with the session's own subscription login. It names the
 * connector and carries no credential (E34).
 */
export interface ConnectorConfig {
  type: "claudeai-proxy";
  url: string;
  id: string;
}

/** The MCP server name Claude Code gives a claude.ai connector, so its tools read `mcp__claude_ai_<name>__*` as they do in the owner's own sessions. */
export function connectorServer(name: string): string {
  return `claude.ai ${name}`;
}

/** The permission rule that allows every tool of a connector's server. */
export function connectorRule(name: string): string {
  return `mcp__${connectorServer(name).replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

/**
 * Whether a connector's URL is an owner's connector of any program: the path
 * every program's ends in (`connector.ts`). No program may hand one to its
 * agents, whatever the owner named it on claude.ai, since it acts as the owner.
 */
export function isOwnerConnector(url: string): boolean {
  try {
    return /\/owner\/mcp\/?$/.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

export interface PickedConnectors {
  found: Record<string, ConnectorConfig>;
  /** Names the account has no connector by. */
  missing: string[];
  /** Names of an owner's connector, which acts as the owner, and which no program may give its agents. */
  refused: string[];
}

/**
 * The named connectors among a session's MCP servers, the names that aren't
 * there, and the names refused: an owner's connector of any program, known by
 * its URL whatever the owner named it, or by `owner`, the name this program's
 * own is given.
 */
export function pickConnectors(
  servers: McpServerStatus[],
  names: string[],
  owner?: string,
): PickedConnectors {
  const found: Record<string, ConnectorConfig> = {};
  const refused: string[] = [];
  for (const name of names) {
    if (
      owner !== undefined &&
      owner !== "" &&
      connectorRule(name) === connectorRule(owner)
    ) {
      refused.push(name);
      continue;
    }
    const c = servers.find((x) => x.name === connectorServer(name))?.config;
    if (c?.type !== "claudeai-proxy") continue;
    if (isOwnerConnector(c.url)) refused.push(name);
    else found[name] = { type: "claudeai-proxy", url: c.url, id: c.id };
  }
  return {
    found,
    missing: names.filter((n) => !found[n] && !refused.includes(n)),
    refused,
  };
}

/**
 * Looks up the owner's claude.ai connectors by name. A session started with a
 * strict MCP config gets none of them, and one without it gets all of them
 * (E34), so each agent's session names the ones its program uses explicitly,
 * and this finds what to name: an SDK session with no MCP config of its own
 * lists the account's connectors as it starts, before any of them connects.
 * It is sent no message, so it makes no model request, and it is closed as
 * soon as the list arrives.
 */
export async function findConnectors(
  claude: string,
  names: string[],
  owner?: string,
  timeoutMs = 30_000,
): Promise<PickedConnectors> {
  if (!names.length) return { found: {}, missing: [], refused: [] };
  const cwd = mkdtempSync(join(tmpdir(), "ap-connectors-"));
  let release!: () => void;
  const closed = new Promise<void>((r) => (release = r));
  async function* input(): AsyncGenerator<SDKUserMessage> {
    await closed;
  }
  const q = query({
    prompt: input(),
    options: {
      pathToClaudeCodeExecutable: claude,
      cwd,
      env: { ...ownerEnv(), CLAUDE_CODE_TMPDIR: cwd },
      settingSources: [],
      permissionMode: "dontAsk",
      // Nothing but the account's connectors: no plugins, no tools.
      tools: [],
    },
  });
  try {
    const end = Date.now() + timeoutMs;
    let servers: McpServerStatus[] = [];
    while (Date.now() < end) {
      servers = await q.mcpServerStatus();
      // The account's list arrives whole.
      if (servers.some((s) => s.config?.type === "claudeai-proxy")) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    return pickConnectors(servers, names, owner);
  } catch (err) {
    // Not signed in to claude.ai, or Claude Code failed to start: no
    // connectors, which the caller reports.
    console.error("looking up claude.ai connectors failed", err);
    return { found: {}, missing: names, refused: [] };
  } finally {
    release();
    q.close();
    rmSync(cwd, { recursive: true, force: true });
  }
}
