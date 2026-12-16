// Views: the `program` server's MCP Apps view of the program, as a host such as
// Remote Control reads it. The tool names its `ui://` resource, the resource is
// one self-contained page, and the result carries the same data as structured
// content and as text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  Refusal,
  STATUS_VIEW_URI,
  VIEW_MIME,
  programServer,
  type Platform,
  type TeamStatus,
  type WhoAmI,
} from "../../packages/mcp/src/index.ts";
import { startDaemon, type Script } from "../../packages/daemon/src/index.ts";
import type { Agent } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, list, record, string, strings, text, tool } from "./read.ts";

const ME: WhoAmI = {
  name: "lead",
  role: "program-lead",
  project: null,
  supervisor: "owner",
  goal: "ship the thing",
  model: "opus",
  budget: { total: 100, spent: 12.5, delegated: 30, headroom: 57.5 },
  peers: [],
  reports: [],
};
const STATUS: TeamStatus = {
  reports: [
    {
      name: "core-lead",
      role: "project-lead",
      project: "core",
      state: "working",
      model: "opus",
      goal: "g",
      budget: 20,
      spent: 4,
      delegated: 6,
      reports: ["w1", "w2"],
      lastActed: null,
    },
    {
      name: "scout",
      role: "worker",
      project: null,
      state: "idle",
      model: "haiku",
      goal: null,
      budget: 10,
      spent: 1,
      delegated: 0,
      reports: [],
      lastActed: null,
    },
  ],
  program: { budget: 100, spent: 12.5, delegated: 30, headroom: 57.5 },
  projects: [
    {
      name: "core",
      budget: 20,
      approved: true,
      purpose: "Grow pkg",
      unallocated: 0,
    },
    {
      name: "docs",
      budget: 5,
      approved: false,
      purpose: "Write the docs",
      unallocated: 5,
    },
  ],
};

function fake(over: Partial<Platform> = {}): Platform {
  const no = () => {
    throw new Error("not in this test");
  };
  return {
    whoami: () => ME,
    status: () => STATUS,
    spawn: no,
    goal: no,
    stop: no,
    fund: no,
    resume: no,
    renew: no,
    reassign: no,
    retire: no,
    send: no,
    project: no,
    inbox: no,
    log: no,
    transcript: no,
    ack: no,
    guide: no,
    meter: no,
    ...over,
  };
}

async function connect(
  platform: Platform,
  ownerUrl?: () => string | null,
): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await programServer(
    platform,
    "a_lead",
    ownerUrl === undefined ? {} : { ownerUrl },
  ).connect(a);
  const client = new Client({ name: "host", version: "0" });
  await client.connect(b);
  return client;
}

void test("show_status names its view, and the view is one self-contained page", async () => {
  const client = await connect(fake());
  const tool = (await client.listTools()).tools.find(
    (t) => t.name === "show_status",
  );
  assert.ok(tool, "show_status is listed");
  const ui = at(tool._meta, "ui");
  assert.equal(at(ui, "resourceUri"), STATUS_VIEW_URI);
  // Both audiences: the model calls it, and the view calls it to refresh.
  assert.deepEqual(strings(at(ui, "visibility")).sort(), ["app", "model"]);
  assert.equal(at(tool._meta, "ui/resourceUri"), STATUS_VIEW_URI);

  const listed = (await client.listResources()).resources.find(
    (r) => r.uri === STATUS_VIEW_URI,
  );
  assert.equal(listed?.mimeType, VIEW_MIME);
  assert.equal(VIEW_MIME, "text/html;profile=mcp-app");

  const [page] = (await client.readResource({ uri: STATUS_VIEW_URI })).contents;
  assert.ok(page !== undefined && "text" in page, "the view is text");
  assert.equal(page.uri, STATUS_VIEW_URI);
  assert.equal(page.mimeType, VIEW_MIME);
  assert.equal(at(page._meta, "ui", "prefersBorder"), true);
  const html = page.text;
  assert.match(html, /^<!doctype html>/i);
  // Nothing loaded from anywhere: no scripts, styles, fonts or images by
  // address, so the host's sandbox needs no CSP domains.
  assert.doesNotMatch(html, /\ssrc=|<link\b|@import|url\(/i);
  assert.doesNotMatch(html, /https?:\/\//);
  // It speaks MCP Apps' handshake and takes the tool's result.
  for (const m of [
    "ui/initialize",
    "ui/notifications/initialized",
    "ui/notifications/tool-result",
    "ui/open-link",
    "ui/notifications/size-changed",
  ]) {
    assert.ok(html.includes(`'${m}'`), `the view uses ${m}`);
  }
  // Its script parses.
  const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1];
  assert.ok(script !== undefined && script !== "");
  assert.doesNotThrow(() => new vm.Script(script));
  await client.close();
});

void test("show_status returns the program as structured content and the same as text, with links to the owner UI", async () => {
  const client = await connect(fake(), () => "http://127.0.0.1:7999");
  const r = await tool(client.callTool({ name: "show_status", arguments: {} }));
  assert.notEqual(r.isError, true);
  const v = r.structuredContent;
  assert.equal(at(v, "view"), "status");
  assert.deepEqual(JSON.parse(text(r)), v);
  assert.ok(!Number.isNaN(Date.parse(string(at(v, "at")))));
  assert.equal(at(v, "agent", "name"), "lead");
  assert.deepEqual(at(v, "program"), STATUS.program);
  assert.deepEqual(
    list(at(v, "projects")).map((p) => [
      at(p, "name"),
      at(p, "approved"),
      at(p, "lead"),
    ]),
    [
      ["core", true, "core-lead"],
      ["docs", false, null],
    ],
  );
  assert.deepEqual(
    list(at(v, "reports")).map((a) => [at(a, "name"), at(a, "state")]),
    [
      ["core-lead", "working"],
      ["scout", "idle"],
    ],
  );
  assert.equal(at(v, "links", "program"), "http://127.0.0.1:7999/");
  assert.equal(at(v, "links", "org"), "http://127.0.0.1:7999/org");
  // Every agent the view names links to its page in the org chart, its
  // reports' reports included.
  assert.deepEqual(Object.keys(record(at(v, "links", "agents"))).sort(), [
    "core-lead",
    "lead",
    "scout",
    "w1",
    "w2",
  ]);
  assert.equal(
    at(v, "links", "agents", "core-lead"),
    "http://127.0.0.1:7999/org/core-lead",
  );
  await client.close();

  // Without the owner UI's address, no links, and the view still draws.
  const bare = await connect(fake());
  const b = await tool(bare.callTool({ name: "show_status", arguments: {} }));
  assert.deepEqual(at(b.structuredContent, "links"), {});
  await bare.close();
});

void test("a refused status is an error the caller reads, not a broken view", async () => {
  const client = await connect(
    fake({
      status: () => {
        throw new Refusal("This session was replaced.");
      },
    }),
  );
  const r = await tool(client.callTool({ name: "show_status", arguments: {} }));
  assert.equal(r.isError, true);
  assert.match(text(r), /replaced/);
  assert.equal(r.structuredContent, undefined);
  await client.close();
});

async function waitFor(fn: () => boolean, ms = 120_000): Promise<void> {
  const deadline = Date.now() + ms;
  for (;;) {
    if (fn()) return;
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}

void test("through the daemon, the program lead's view shows its projects, their leads, and links to the running owner UI", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-views-"));
  createFixture(root);
  let seen: unknown = null;
  const idle: Script = async (ctx) => {
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  };
  const lead: Script = async (ctx) => {
    await ctx.call("project", { name: "core", budget: 6, purpose: "Grow pkg" });
    await ctx.receive((i) => i.kind === "message" && i.from === "owner");
    await ctx.call("spawn", {
      name: "core-lead",
      project: "core",
      brief: "b",
      goal: "g",
    });
    const r = await ctx.call("show_status");
    assert.equal(r.isError, false, r.text);
    seen = r.json();
    await ctx.call("send", { to: ["owner"], text: "done" });
  };
  const d = await startDaemon({
    root,
    scripts: (a: Agent) => (a.name === "lead" ? lead : idle),
  });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    await waitFor(() => d.daemon.state.projects.core !== undefined);
    d.daemon.approveProject("core");
    await fetch(`${d.ownerUrl}/api/lead/say`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${d.ownerToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ text: "Approved core." }),
    });
    await waitFor(
      () =>
        d.daemon.state.messages.some(
          (m) => m.from !== "owner" && m.to.includes("owner"),
        ) || d.scripted!.errors.length > 0,
    );
    assert.deepEqual(d.scripted!.errors, []);
    const v = seen;
    assert.ok(v !== null);
    assert.equal(at(v, "agent", "role"), "program-lead");
    assert.deepEqual(
      list(at(v, "projects")).map((p) => [
        at(p, "name"),
        at(p, "approved"),
        at(p, "lead"),
      ]),
      [["core", true, "core-lead"]],
    );
    assert.deepEqual(
      list(at(v, "reports")).map((a) => at(a, "name")),
      ["core-lead"],
    );
    assert.equal(
      at(v, "links", "agents", "core-lead"),
      `${d.ownerUrl}/org/core-lead`,
    );
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});
