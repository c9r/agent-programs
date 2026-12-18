// The owner's claude.ai connectors in agents' sessions: none unless the program
// names them, and then only those. Both session backends take their MCP
// servers from `Workspace.mcpServers` (the lead's `--mcp-config` file, the SDK's
// `mcpServers`) under a strict MCP config, and their permissions from
// `Workspace.settings` (E34).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { McpServerStatus } from "@anthropic-ai/claude-agent-sdk";
import {
  connectorRule,
  pickConnectors,
} from "../../packages/daemon/src/connectors.ts";
import { Workspace, type Reach } from "../../packages/daemon/src/workspace.ts";
import type { Agent } from "@ap/shared";
import { createFixture } from "../setup.ts";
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
      servers: ws.mcpServers("http://127.0.0.1:1/mcp", "tok", {
        root: join(root, "agents", "w1"),
        cwd: join(root, "agents", "w1", "program"),
        extra: [],
      }),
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

void test("an agent that has joined githost gets its githost server and plugin; one that hasn't gets neither", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-githost-"));
  try {
    // githost's plugin, in a folder no agent writes, with tests that stay behind.
    const plugin = join(root, "release", "plugins", "githost");
    mkdirSync(join(plugin, ".claude-plugin"), { recursive: true });
    mkdirSync(join(plugin, "hooks"), { recursive: true });
    mkdirSync(join(plugin, "test"), { recursive: true });
    writeFileSync(
      join(plugin, ".claude-plugin", "plugin.json"),
      '{"name":"githost"}',
    );
    writeFileSync(join(plugin, "hooks", "hooks.json"), "{}");
    writeFileSync(join(plugin, "test", "plugin.test.ts"), "");
    const ws = new Workspace(root, {
      githost: { mcp: "http://127.0.0.1:2/mcp", plugin },
    });
    const dirs = (name: string) => ({
      root: join(root, "agents", name),
      cwd: join(root, "agents", name, "program"),
      extra: [],
    });
    mkdirSync(join(root, "agents", "joined", ".githost"), { recursive: true });
    writeFileSync(
      join(root, "agents", "joined", ".githost", "token"),
      "ght_abc\n",
    );
    mkdirSync(join(root, "agents", "other"), { recursive: true });

    const joined = ws.mcpServers(
      "http://127.0.0.1:1/mcp",
      "tok",
      dirs("joined"),
    );
    assert.deepEqual(joined.githost, {
      type: "http",
      url: "http://127.0.0.1:2/mcp",
      headers: { Authorization: "Bearer ght_abc" },
    });
    const copied = ws.githostPlugin(dirs("joined"));
    assert.equal(
      copied,
      join(root, "agents", "joined", ".session", "program-plugins", "githost"),
    );
    assert.ok(existsSync(join(copied, "hooks", "hooks.json")));
    assert.ok(!existsSync(join(copied, "test")));
    assert.ok(
      strings(
        at(ws.settings(dirs("joined")), "permissions", "allow"),
        "allow",
      ).includes("mcp__githost"),
    );

    const other = ws.mcpServers("http://127.0.0.1:1/mcp", "tok", dirs("other"));
    assert.deepEqual(Object.keys(other), ["program"]);
    assert.equal(ws.githostPlugin(dirs("other")), null);

    // A program without a githost gives no one either, token or not.
    const plain = new Workspace(root, {});
    assert.deepEqual(Object.keys(plain.mcpServers("u", "t", dirs("joined"))), [
      "program",
    ]);
    assert.equal(plain.githostPlugin(dirs("joined")), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a program's public MCP servers reach every session, with their tools allowed", () => {
  const s = session(
    {
      mcp: {
        "cloudflare-docs": { url: "https://docs.mcp.cloudflare.com/mcp" },
      },
    },
    {},
  );
  assert.deepEqual(s.servers["cloudflare-docs"], {
    type: "http",
    url: "https://docs.mcp.cloudflare.com/mcp",
  });
  assert.ok(s.allow.includes("mcp__cloudflare-docs"));
});

void test("once githost is primary, an agent is enrolled and its program clone pushes there as itself", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-record-"));
  try {
    const base = createFixture(root);
    const enrolled: string[] = [];
    let primary: string | null = null;
    let codeHome: string | null = null;
    const ws = new Workspace(root, {
      githost: {
        mcp: "http://localhost:2/mcp",
        plugin: join(root, "none"),
        record: () => primary,
        home: (repo) => (repo === "pkg" ? codeHome : null),
        // Stands in for the githost's own enrollment: an account's credentials in .githost/.
        enroll: (name, lead) => {
          enrolled.push(`${name}${lead ? " (lead)" : ""}`);
          const dir = join(base.agents, name, ".githost");
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, "token"), "ght_x\n");
          writeFileSync(
            join(dir, "gitconfig"),
            "[credential]\n\thelper = store\n",
          );
        },
      },
    });
    ws.gitBase = "http://127.0.0.1:1/git";
    const agent = { id: "ag_1", name: "w1", role: "worker" } as Agent;
    const origin = (d: { cwd: string }) =>
      execFileSync("git", ["-C", d.cwd, "remote", "get-url", "origin"], {
        encoding: "utf8",
      }).trim();

    // While the daemon's copy is primary, nothing changes.
    let d = ws.prepare(agent, "tok");
    assert.equal(origin(d), "http://127.0.0.1:1/git/program.git");
    assert.deepEqual(enrolled, []);

    // Once githost is: enrolled at its session start, then pushing there as itself.
    primary = "http://127.0.0.1:7800/githost/program.git";
    d = ws.prepare(agent, "tok");
    assert.deepEqual(enrolled, ["w1"]);
    assert.equal(origin(d), primary);
    assert.match(
      readFileSync(join(d.root, ".session", "gitconfig"), "utf8"),
      /\[include\]\n\tpath = .*\/\.githost\/gitconfig/,
    );
    // And not enrolled twice.
    ws.prepare(agent, "tok");
    assert.deepEqual(enrolled, ["w1"]);

    // A deliverable follows when it moves too, and back when it moves back.
    const appOrigin = (d: { extra: string[] }) =>
      execFileSync(
        "git",
        ["-C", d.extra[0] ?? "", "remote", "get-url", "origin"],
        {
          encoding: "utf8",
        },
      ).trim();
    d = ws.prepare(agent, "tok");
    assert.equal(appOrigin(d), "http://127.0.0.1:1/git/pkg.git");
    codeHome = "http://127.0.0.1:7800/githost/pkg.git";
    d = ws.prepare(agent, "tok");
    assert.equal(appOrigin(d), codeHome);
    codeHome = null;
    d = ws.prepare(agent, "tok");
    assert.equal(appOrigin(d), "http://127.0.0.1:1/git/pkg.git");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("an agent can join a githost while its repositories stay here, and never sends it another githost's token", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-joins-"));
  try {
    const base = createFixture(root);
    const enrolled: string[] = [];
    const here = "http://127.0.0.1:1/git/program.git";
    const ws = new Workspace(root, {
      githost: {
        mcp: "http://localhost:2/mcp",
        plugin: join(root, "none"),
        joins: (_name, lead) => lead,
        ours: (agentRoot) => existsSync(join(agentRoot, ".githost", "new")),
        enroll: (name) => {
          enrolled.push(name);
          const dir = join(base.agents, name, ".githost");
          mkdirSync(dir, { recursive: true });
          for (const [file, text] of [
            ["token", "ght_new\n"],
            ["gitconfig", "[credential]\n\thelper = store\n"],
            ["new", ""],
          ] as const)
            writeFileSync(join(dir, file), text);
        },
      },
    });
    ws.gitBase = "http://127.0.0.1:1/git";
    // Both hold an identity from the githost the program used before.
    for (const name of ["l1", "w1"]) {
      const dir = join(base.agents, name, ".githost");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "token"), "ght_old\n");
      writeFileSync(join(dir, "gitconfig"), "[credential]\n");
    }
    const prepare = (name: string, role: string) =>
      ws.prepare({ id: `ag_${name}`, name, role } as Agent, "tok");

    const lead = prepare("l1", "project-lead");
    assert.deepEqual(enrolled, ["l1"]);
    assert.equal(ws.githostToken(lead), "ght_new");
    assert.equal(
      execFileSync("git", ["-C", lead.cwd, "remote", "get-url", "origin"], {
        encoding: "utf8",
      }).trim(),
      here,
    );
    assert.doesNotMatch(
      readFileSync(join(lead.root, ".session", "gitconfig"), "utf8"),
      /\[include\]/,
    );
    prepare("l1", "project-lead");
    assert.deepEqual(enrolled, ["l1"]);

    // One that doesn't join keeps its folder, and its old token goes nowhere.
    const worker = prepare("w1", "worker");
    assert.deepEqual(enrolled, ["l1"]);
    assert.equal(ws.githostToken(worker), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("an owner config folder a program shares is linked under each agent's XDG_CONFIG_HOME and open to it", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-config-"));
  try {
    createFixture(root);
    const shared = join(root, "owner-cloudflare");
    mkdirSync(shared);
    const ws = new Workspace(root, { config: { cloudflare: shared } });
    ws.gitBase = "http://127.0.0.1:1/git";
    const d = ws.prepare(
      { id: "ag_1", name: "w1", role: "worker" } as Agent,
      "tok",
    );
    const link = join(d.root, ".session", "config", "cloudflare");
    assert.equal(realpathSync(link), realpathSync(shared));
    const settings = JSON.stringify(
      ws.settings({ root: d.root, cwd: d.cwd, extra: [] }),
    );
    assert.ok(
      settings.includes(JSON.stringify(shared)),
      "the shared folder is open to the sandbox",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a folder shared with one agent reaches that agent alone, and stops when it's no longer shared", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-config-"));
  try {
    createFixture(root);
    const keys = join(root, "production-keys");
    mkdirSync(keys);
    const reached = (ws: Workspace, name: string) => {
      ws.gitBase = "http://127.0.0.1:1/git";
      const d = ws.prepare(
        { id: "ag_1", name, role: "worker" } as Agent,
        "tok",
      );
      const open = JSON.stringify(
        ws.settings({ root: d.root, cwd: d.cwd, extra: [] }),
      ).includes(JSON.stringify(keys));
      const linked = readdirSync(join(d.root, ".session", "config")).includes(
        "prod",
      );
      assert.equal(open, linked);
      return open;
    };
    const shared = new Workspace(root, {
      agentConfig: { deployer: { prod: keys } },
    });
    assert.equal(reached(shared, "deployer"), true);
    assert.equal(reached(shared, "w1"), false);
    assert.equal(reached(new Workspace(root, {}), "deployer"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("an agent the program runs unsandboxed is the only one outside the sandbox", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-config-"));
  try {
    createFixture(root);
    const sandboxed = (ws: Workspace, name: string) => {
      ws.gitBase = "http://127.0.0.1:1/git";
      const d = ws.prepare(
        { id: "ag_1", name, role: "worker" } as Agent,
        "tok",
      );
      return ws.settings({ root: d.root, cwd: d.cwd, extra: [] }).sandbox
        ?.enabled;
    };
    const ws = new Workspace(root, { unsandboxed: ["lead"] });
    assert.equal(sandboxed(ws, "lead"), false);
    assert.equal(sandboxed(ws, "w1"), true);
    assert.equal(sandboxed(new Workspace(root, {}), "lead"), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
