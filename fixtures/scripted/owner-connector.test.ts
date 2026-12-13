// The owner's connector: the MCP endpoint any of the owner's Claude chats
// reaches the program through (notebooks/owner-connector.md). Nothing answers
// without its token; its tools return the status view, the lead's reply to the
// owner's message as the record matches it, and replies that came later by
// handle; every act through it is recorded as the owner's, through a Claude
// chat; and no agent's session may have it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { McpServerStatus } from "@anthropic-ai/claude-agent-sdk";
import {
  STATUS_VIEW_URI,
  VIEW_MIME,
  viewDomain,
} from "../../packages/mcp/src/index.ts";
import { startDaemon, type Script } from "../../packages/daemon/src/index.ts";
import {
  CONNECTOR_PATH,
  connectorApp,
  connectorName,
  connectorToken,
  forConnector,
} from "../../packages/daemon/src/connector.ts";
import {
  connectorRule,
  isOwnerConnector,
  pickConnectors,
} from "../../packages/daemon/src/connectors.ts";
import {
  Workspace,
  denying,
  git,
} from "../../packages/daemon/src/workspace.ts";
import {
  programLead,
  repliesTo,
  type AgentId,
  type EventBody,
  type EventOf,
  type ProgramEvent,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, isRecord, list, string, strings, text, tool } from "./read.ts";

/** A lead that does nothing but wait to be stopped: the test plays its session's side. */
const idle: Script = (ctx) =>
  new Promise<void>((r) => ctx.signal.addEventListener("abort", () => r()));
const URL_ = "https://relay.example/p-test/owner/mcp";

async function program(hold = { holdMs: 3000, pollMs: 50 }) {
  const root = mkdtempSync(join(tmpdir(), "ap-connector-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  d.daemon.createProgram(FIXTURE_SETTINGS);
  await d.daemon.startLead({
    name: "lead",
    brief: "Lead the program.",
    goal: "the test holds",
  });
  const token = connectorToken(root);
  const c = connectorApp(d.daemon, {
    token,
    url: URL_,
    keep: async () => {},
    ownerUrl: () => "http://127.0.0.1:7999",
    ...hold,
  });
  const fetchApp = (input: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(c.app.fetch(new Request(input, init)));
  const lead = () => programLead(d.daemon.state)!;
  const close = async () => {
    c.close();
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  };
  return { root, d, token, app: c.app, fetchApp, lead, close };
}

async function client(
  fetchApp: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>,
  token: string,
): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://relay${CONNECTOR_PATH}`),
    {
      fetch: fetchApp,
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    },
  );
  const c = new Client({ name: "claude-ai", version: "0" });
  await c.connect(transport);
  return c;
}

/**
 * Plays the lead's session taking in the owner's message `m` and answering:
 * what the program-mod and the transcript keeper report. `late` records the
 * model's response before the mod's acknowledgement, as happens live.
 */
function answer(
  d: Awaited<ReturnType<typeof program>>["d"],
  leadId: AgentId,
  m: string,
  text: string,
  reply: string,
  opts: { late?: boolean; uuid?: string } = {},
) {
  const ts = new Date().toISOString();
  const ref = { sessionId: "s1", uuid: opts.uuid ?? "r1", ts };
  d.daemon.setState(leadId, "working");
  if (opts.late !== true) d.daemon.ack(leadId, [m]);
  d.daemon.seenInSession(leadId, [{ by: "platform", text, uuid: "p1" }], ref);
  d.daemon.saidInSession(leadId, reply, { ...ref, uuid: `${ref.uuid}-text` });
  if (opts.late === true) d.daemon.ack(leadId, [m]);
  d.daemon.setState(leadId, "idle");
}

void test("nothing is reachable without the connector token", async () => {
  const p = await program();
  try {
    const call = (
      path: string,
      headers: Record<string, string> = {},
      method = "POST",
    ) =>
      p.app.fetch(
        new Request(`http://relay${path}`, {
          method,
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            ...headers,
          },
          ...(method === "POST"
            ? {
                body: JSON.stringify({
                  jsonrpc: "2.0",
                  id: 1,
                  method: "tools/list",
                  params: {},
                }),
              }
            : {}),
        }),
      );
    const refusedHeaders: Array<Record<string, string>> = [
      {},
      { authorization: "Bearer apc_wrong" },
      { authorization: `Bearer ${p.token}x` },
      { authorization: p.token },
      { "x-api-key": "nope" },
    ];
    for (const headers of refusedHeaders) {
      const r = await call(CONNECTOR_PATH, headers);
      assert.equal(r.status, 401, JSON.stringify(headers));
      assert.match(r.headers.get("www-authenticate") ?? "", /^Bearer/);
      assert.deepEqual(await r.json(), {
        error: "the connector token is required",
      });
    }
    // Any path, any method: a 401 before anything else.
    assert.equal((await call("/owner/anything", {}, "GET")).status, 401);
    assert.equal((await call("/owner/mcp", {}, "GET")).status, 401);
    // The owner UI's token is not the connector's.
    assert.equal(
      (
        await call(CONNECTOR_PATH, {
          authorization: `Bearer ${p.d.ownerToken}`,
        })
      ).status,
      401,
    );
    // With it, as a bearer token or as an API key header.
    assert.equal(
      (await call(CONNECTOR_PATH, { authorization: `Bearer ${p.token}` }))
        .status,
      200,
    );
    assert.equal(
      (await call(CONNECTOR_PATH, { "x-api-key": p.token })).status,
      200,
    );
    assert.equal(
      (await call("/owner/other", { authorization: `Bearer ${p.token}` }))
        .status,
      404,
    );
    // Nothing of the program in a refusal.
    const refused = await (await call(CONNECTOR_PATH)).text();
    assert.doesNotMatch(refused, /lead|program/);
  } finally {
    await p.close();
  }
});

void test("the relay hands the daemon only /owner paths for the connector, and the token is kept for the owner alone", () => {
  assert.ok(forConnector("/owner/mcp"));
  assert.ok(forConnector("/owner"));
  assert.ok(!forConnector("/mcp"));
  assert.ok(!forConnector("/ownership"));
  assert.ok(!forConnector("/git/program.git/info/refs"));
  const root = mkdtempSync(join(tmpdir(), "ap-connector-token-"));
  try {
    const t = connectorToken(root);
    assert.match(t, /^apc_[A-Za-z0-9_-]{32}$/);
    assert.equal(connectorToken(root), t, "kept across restarts");
    assert.equal(statSync(join(root, "connector-token")).mode & 0o777, 0o600);
    assert.equal(readFileSync(join(root, "connector-token"), "utf8").trim(), t);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("the tools, in order, and the status view with its data as text too", async () => {
  const p = await program();
  try {
    const c = await client(p.fetchApp, p.token);
    const tools = (await c.listTools()).tools;
    assert.deepEqual(
      tools.map((t) => t.name),
      ["program_status", "ask_lead", "lead_replies"],
    );
    const status = tools[0]!;
    assert.equal(at(status._meta, "ui", "resourceUri"), STATUS_VIEW_URI);
    assert.equal(status.annotations?.readOnlyHint, true);
    assert.equal(tools[1]!.annotations?.readOnlyHint, false);
    assert.equal(tools[2]!.annotations?.readOnlyHint, true);
    // None of the program server's tools.
    assert.ok(
      !tools.some((t) =>
        ["spawn", "send", "inbox", "show_status"].includes(t.name),
      ),
    );

    const [page] = (await c.readResource({ uri: STATUS_VIEW_URI })).contents;
    assert.ok(page !== undefined && "text" in page, "the view is text");
    assert.equal(page.mimeType, VIEW_MIME);
    // claude.ai's sandbox origin for this server's views.
    assert.equal(at(page._meta, "ui", "domain"), viewDomain(URL_));
    assert.match(
      string(at(page._meta, "ui", "domain")),
      /^[0-9a-f]{32}\.claudemcpcontent\.com$/,
    );
    // The view refreshes through this server's tool, not the agents'.
    assert.ok(page.text.includes(`name: "program_status"`));
    assert.ok(!page.text.includes(`'show_status'`));

    const r = await tool(c.callTool({ name: "program_status", arguments: {} }));
    assert.notEqual(r.isError, true);
    const v = r.structuredContent;
    assert.equal(at(v, "view"), "status");
    assert.deepEqual(JSON.parse(text(r)), v);
    assert.equal(at(v, "agent", "name"), "lead");
    assert.equal(at(v, "agent", "role"), "program-lead");
    assert.ok(isRecord(at(v, "program")));
    assert.equal(at(v, "links", "program"), "http://127.0.0.1:7999/");
    // Reading the status is no act of the lead's.
    assert.ok(!p.d.daemon.store.events().some((e) => e.type === "whoami"));
    await c.close();
  } finally {
    await p.close();
  }
});

void test("ask_lead sends as the owner through a Claude chat and holds for the reply the record matches", async () => {
  const p = await program({ holdMs: 5000, pollMs: 50 });
  try {
    const c = await client(p.fetchApp, p.token);
    // Something the lead said to the owner before: not the reply.
    p.d.daemon.saidInSession(p.lead().id, "an earlier word to the owner", {
      sessionId: "s1",
      uuid: "r0",
      ts: new Date(Date.now() - 60_000).toISOString(),
    });
    const off = p.d.daemon.store.subscribe((e) => {
      if (e.type === "message.sent" && e.actor === "owner") {
        // The lead answers a moment later, its response read before the mod's
        // acknowledgement, as live.
        setTimeout(
          () =>
            answer(
              p.d,
              p.lead().id,
              e.data.id,
              e.data.text,
              "Two projects are running; nothing waits on you.",
              { late: true },
            ),
          300,
        );
      }
    });
    const r = await tool(
      c.callTool({
        name: "ask_lead",
        arguments: { text: "How do things stand?" },
      }),
    );
    off();
    assert.notEqual(r.isError, true, text(r));
    const s = r.structuredContent;
    const message = string(at(s, "message"));
    assert.match(message, /^m_/);
    assert.equal(at(s, "lead"), "lead");
    assert.equal(at(s, "done"), true);
    assert.ok(typeof at(s, "seen") === "string" && at(s, "seen") !== "");
    assert.deepEqual(
      list(at(s, "replies")).map((x) => [at(x, "text"), at(x, "how")]),
      [["Two projects are running; nothing waits on you.", "session"]],
    );
    assert.match(text(r), /^lead replied:\n\nTwo projects are running/);

    // The record: the owner's message, through a Claude chat, and the lead's reply as the lead's.
    const events = p.d.daemon.store.events();
    const sent = events.find(
      (e): e is EventOf<"message.sent"> =>
        e.type === "message.sent" && e.data.id === message,
    )!;
    assert.equal(sent.actor, "owner");
    assert.deepEqual(sent.source, {
      channel: "connector",
      name: "Claude chat",
    });
    assert.equal(sent.data.via, "Claude chat");
    assert.equal(sent.data.asUser, true);
    assert.deepEqual(sent.data.to, ["lead"]);
    const m = p.d.daemon.state.messages.find((x) => x.id === message)!;
    assert.equal(m.channel, "connector");
    const reply = events.find(
      (e): e is EventOf<"message.sent"> =>
        e.type === "message.sent" && e.data.id === at(s, "replies", 0, "id"),
    )!;
    assert.equal(reply.actor, p.lead().id);
    await c.close();
  } finally {
    await p.close();
  }
});

void test("a reply after the hold is fetched by handle, and lead_replies lists what the lead said unasked", async () => {
  const p = await program({ holdMs: 400, pollMs: 50 });
  try {
    const c = await client(p.fetchApp, p.token);
    const r = await tool(
      c.callTool({
        name: "ask_lead",
        arguments: { text: "Is the release ready?" },
      }),
    );
    const s = r.structuredContent;
    const message = string(at(s, "message"));
    assert.equal(at(s, "seen"), null);
    assert.equal(at(s, "done"), false);
    assert.deepEqual(at(s, "replies"), []);
    assert.match(text(r), new RegExp(`lead_replies with after: "${message}"`));

    // Not yet: an answer at once says so.
    const early = await tool(
      c.callTool({
        name: "lead_replies",
        arguments: { after: message },
      }),
    );
    assert.equal(at(early.structuredContent, "done"), false);

    answer(
      p.d,
      p.lead().id,
      message,
      "Is the release ready?",
      "Yes: tagged and green.",
    );
    const later = await tool(
      c.callTool({
        name: "lead_replies",
        arguments: { after: message },
      }),
    );
    assert.equal(at(later.structuredContent, "done"), true);
    assert.deepEqual(
      list(at(later.structuredContent, "replies")).map((x) => at(x, "text")),
      ["Yes: tagged and green."],
    );

    // A message the lead sends the owner unasked, with its own tool.
    p.d.daemon.send(
      p.lead().id,
      ["owner"],
      "A decision for you: the deploy window.",
    );
    const all = await tool(c.callTool({ name: "lead_replies", arguments: {} }));
    assert.deepEqual(
      list(at(all.structuredContent, "replies")).map((x) => [
        at(x, "text"),
        at(x, "how"),
      ]),
      [
        ["Yes: tagged and green.", "session"],
        ["A decision for you: the deploy window.", "send"],
      ],
    );
    const since = await tool(
      c.callTool({
        name: "lead_replies",
        arguments: {
          after: string(at(later.structuredContent, "replies", 0, "id")),
        },
      }),
    );
    assert.deepEqual(
      list(at(since.structuredContent, "replies")).map((x) => at(x, "text")),
      ["A decision for you: the deploy window."],
    );
    assert.equal(
      at(since.structuredContent, "latest"),
      at(since.structuredContent, "replies", 0, "id"),
    );

    const unknown = await tool(
      c.callTool({
        name: "lead_replies",
        arguments: { after: "m_nothing" },
      }),
    );
    assert.equal(unknown.isError, true);

    // A lead that isn't running is refused in words.
    await p.d.daemon.stopAll("the lead is down");
    const down = await tool(
      c.callTool({
        name: "ask_lead",
        arguments: { text: "Anyone there?" },
      }),
    );
    assert.equal(down.isError, true);
    assert.match(text(down), /not running/);
    await c.close();
  } finally {
    await p.close();
  }
});

void test("the reply is what the lead said from the response that took the message in, and the turn ends when it is idle", () => {
  const leads = new Set(["ag_lead"]);
  let seq = 0;
  const ev = (
    actor: string,
    body: EventBody,
    ts = "2026-12-12T10:00:00.000Z",
  ): ProgramEvent => ({ seq: ++seq, ts, actor, ...body });
  const said = (id: string, text: string, at: string) =>
    ev("ag_lead", {
      type: "message.sent",
      data: {
        id,
        to: ["owner"],
        text,
        inSession: { sessionId: "s", uuid: id, ts: at },
        sentAt: at,
      },
    });
  const events: ProgramEvent[] = [
    ev("owner", {
      type: "message.sent",
      data: { id: "m1", to: ["lead"], text: "q", asUser: true },
    }),
    // Mid-turn: the lead goes on saying things about something else first.
    said("a", "still on the earlier task", "2026-12-12T10:00:01.000Z"),
  ];
  assert.deepEqual(repliesTo(events, "m1", leads), {
    message: "m1",
    seen: null,
    done: false,
    replies: [],
  });
  events.push(said("b", "the answer", "2026-12-12T10:00:05.000Z"));
  // Recorded after the text it names: matched by time in the session.
  events.push(
    ev("daemon", {
      type: "inbox.seen",
      data: {
        to: "ag_lead",
        items: ["m1"],
        inSession: {
          sessionId: "s",
          uuid: "b",
          ts: "2026-12-12T10:00:05.000Z",
        },
      },
    }),
  );
  let r = repliesTo(events, "m1", leads)!;
  assert.deepEqual(
    r.replies.map((x) => x.id),
    ["b"],
  );
  assert.equal(r.done, false);
  events.push(
    ev(
      "ag_lead",
      {
        type: "message.sent",
        data: { id: "c", to: ["owner", "w1"], text: "sent with the tool" },
      },
      "2026-12-12T10:00:07.000Z",
    ),
  );
  events.push(
    ev(
      "ag_w1",
      {
        type: "message.sent",
        data: { id: "d", to: ["owner"], text: "not the lead" },
      },
      "2026-12-12T10:00:08.000Z",
    ),
  );
  events.push(
    ev("daemon", {
      type: "agent.state",
      data: { id: "ag_lead", state: "idle" },
    }),
  );
  r = repliesTo(events, "m1", leads)!;
  assert.deepEqual(
    r.replies.map((x) => [x.id, x.how]),
    [
      ["b", "session"],
      ["c", "send"],
    ],
  );
  assert.equal(r.done, true);
  // Only the owner's messages are handles.
  assert.equal(repliesTo(events, "b", leads), null);
  assert.equal(repliesTo(events, "m9", leads), null);
});

void test("no agent's session may have the owner's connector: refused by URL and by name, and denied in local and cloud settings", () => {
  assert.ok(
    isOwnerConnector(
      "https://agent-programs-relay.vizmodeai.workers.dev/p-0123456789abcdef01234567/owner/mcp",
    ),
  );
  assert.ok(!isOwnerConnector("https://mcp.vizmode.ai"));
  assert.ok(!isOwnerConnector("not a url"));
  const listed: McpServerStatus[] = [
    {
      name: "claude.ai VizMode",
      status: "pending",
      config: {
        type: "claudeai-proxy",
        url: "https://mcp.vizmode.ai",
        id: "v",
      },
    },
    {
      name: "claude.ai My program",
      status: "pending",
      config: {
        type: "claudeai-proxy",
        url: "https://relay.example/p-abcdefgh/owner/mcp",
        id: "o",
      },
    },
    {
      name: "claude.ai githost owner",
      status: "pending",
      config: {
        type: "claudeai-proxy",
        url: "https://relay.example/p-other/x",
        id: "g",
      },
    },
  ];
  const picked = pickConnectors(
    listed,
    ["VizMode", "My program", "githost owner"],
    "githost owner",
  );
  assert.deepEqual(Object.keys(picked.found), ["VizMode"]);
  assert.deepEqual(picked.refused, ["My program", "githost owner"]);
  assert.deepEqual(picked.missing, []);

  const root = mkdtempSync(join(tmpdir(), "githost-"));
  try {
    assert.equal(connectorName("/x/.agent-programs/githost"), "githost owner");
    const ws = new Workspace(root, { connectors: ["githost owner"] });
    ws.ownerConnector = "githost owner";
    const s = ws.settings({
      root: join(root, "agents", "w1"),
      cwd: join(root, "agents", "w1", "program"),
      extra: [],
    });
    assert.ok(
      strings(at(s, "permissions", "deny")).includes(
        "mcp__claude_ai_githost_owner",
      ),
    );
    assert.equal(
      connectorRule("githost owner"),
      "mcp__claude_ai_githost_owner",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  // The program repository's settings, which cloud sessions load.
  const base =
    JSON.stringify(
      {
        enabledPlugins: { x: true },
        permissions: { deny: ["SendMessage"], allow: ["mcp__program"] },
      },
      null,
      2,
    ) + "\n";
  const out: unknown = JSON.parse(
    denying(base, "mcp__claude_ai_githost_owner")!,
  );
  assert.deepEqual(at(out, "permissions", "deny"), [
    "SendMessage",
    "mcp__claude_ai_githost_owner",
  ]);
  assert.deepEqual(at(out, "enabledPlugins"), { x: true });
  assert.equal(denying(denying(base, "r")!, "r"), denying(base, "r"), "once");
  assert.deepEqual(JSON.parse(denying("", "r")!), {
    permissions: { deny: ["r"] },
  });
  assert.equal(denying("{ not json", "r"), null);
});

void test("a program linked to the relay denies its connector in the settings its cloud agents load", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-cloud-settings-"));
  try {
    createFixture(root);
    const ws = new Workspace(root);
    ws.ownerConnector = "fixture owner";
    ws.connectCloud("https://relay.example/p-abcdefgh");
    const bare = join(root, "repos", "program.git");
    const settings: unknown = JSON.parse(
      git(bare, "show", "main:.claude/settings.json"),
    );
    assert.ok(
      strings(at(settings, "permissions", "deny")).includes(
        "mcp__claude_ai_fixture_owner",
      ),
    );
    // What the platform installed is kept.
    assert.equal(
      at(settings, "enabledPlugins", "program-mod@agent-programs"),
      true,
    );
    assert.match(git(bare, "show", "main:.mcp.json"), /p-abcdefgh\/mcp/);
    // A restart changes nothing.
    const head = git(bare, "rev-parse", "main");
    ws.connectCloud("https://relay.example/p-abcdefgh");
    assert.equal(git(bare, "rev-parse", "main"), head);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
