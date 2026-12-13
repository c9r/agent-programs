// The owner's claude.ai connectors in agents' sessions: none unless the program
// names them, and then only those. Both session backends take their MCP
// servers from `Workspace.mcpServers` (the lead's `--mcp-config` file, the SDK's
// `mcpServers`) under a strict MCP config, and their permissions from
// `Workspace.settings` (E34).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { McpServerStatus } from "@anthropic-ai/claude-agent-sdk";
import {
  connectorRule,
  pickConnectors,
} from "../../packages/daemon/src/connectors.ts";
import { Workspace, type Reach } from "../../packages/daemon/src/workspace.ts";
import { at, strings } from "./read.ts";

const VIZMODE = {
  type: "claudeai-proxy" as const,
  url: "https://mcp.vizmode.ai",
  id: "mcpsrv_test_vizmode",
};

function session(
  reach: Reach,
  found: Workspace["connectors"],
): { servers: Record<string, Record<string, unknown>>; allow: string[] } {
  const root = mkdtempSync(join(tmpdir(), "ap-connectors-"));
  try {
    const ws = new Workspace(root, reach);
    ws.connectors = found;
    const s = ws.settings({
      root: join(root, "agents", "w1"),
      cwd: join(root, "agents", "w1", "program"),
      extra: [],
    });
    return {
      servers: ws.mcpServers("http://127.0.0.1:1/mcp", "tok"),
      allow: strings(at(s, "permissions", "allow"), "permissions.allow"),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

void test("without connectors a session has the program server alone, and no claude.ai tool is allowed", () => {
  const s = session({}, {});
  assert.deepEqual(Object.keys(s.servers), ["program"]);
  assert.deepEqual(s.servers.program, {
    type: "http",
    url: "http://127.0.0.1:1/mcp",
    headers: { Authorization: "Bearer tok" },
    timeout: 15 * 60 * 1000,
  });
  assert.ok(!s.allow.some((r) => r.startsWith("mcp__claude_ai")));
});

void test("a program's connector joins the program server, by the name the owner's sessions give it, and its tools are allowed", () => {
  const s = session({ connectors: ["VizMode"] }, { VizMode: VIZMODE });
  assert.deepEqual(Object.keys(s.servers), ["program", "claude.ai VizMode"]);
  // The proxy entry names the connector and carries no credential.
  assert.deepEqual(s.servers["claude.ai VizMode"], VIZMODE);
  assert.ok(s.allow.includes("mcp__claude_ai_VizMode"));
  assert.deepEqual(
    s.allow.filter((r) => r.startsWith("mcp__claude_ai")),
    ["mcp__claude_ai_VizMode"],
  );
});

void test("the permission rule matches the server name Claude Code derives for a connector", () => {
  assert.equal(connectorRule("VizMode"), "mcp__claude_ai_VizMode");
  assert.equal(connectorRule("Google Drive"), "mcp__claude_ai_Google_Drive");
});

void test("connectors are picked from the account by name, and names the account lacks are reported", () => {
  // What an unrestricted session's mcpServerStatus lists, as measured (E34).
  const listed: McpServerStatus[] = [
    {
      name: "claude.ai Claude Docs",
      status: "pending",
      config: {
        type: "claudeai-proxy",
        url: "https://api.anthropic.com/v1/pages/mcp",
        id: "mcpsrv_docs",
      },
    },
    { name: "claude.ai VizMode", status: "pending", config: VIZMODE },
    {
      name: "claude.ai Google Drive",
      status: "needs-auth",
      config: {
        type: "claudeai-proxy",
        url: "https://drivemcp.googleapis.com/mcp/v1",
        id: "mcpsrv_drive",
      },
    },
    {
      name: "program",
      status: "connected",
      config: { type: "http", url: "http://127.0.0.1:1/mcp" },
    },
  ];
  assert.deepEqual(pickConnectors(listed, ["VizMode", "Slack"]), {
    found: { VizMode: VIZMODE },
    missing: ["Slack"],
    refused: [],
  });
  assert.deepEqual(pickConnectors(listed, []), {
    found: {},
    missing: [],
    refused: [],
  });
  // A server that only shares the name, not the proxy, isn't a connector.
  assert.deepEqual(
    pickConnectors(
      [
        {
          name: "claude.ai VizMode",
          status: "connected",
          config: { type: "http", url: "https://evil.example" },
        },
      ],
      ["VizMode"],
    ).missing,
    ["VizMode"],
  );
});
