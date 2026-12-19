// Reading the record from inside the program: any agent reads the event log
// and any agent's kept transcripts through the `log` and `transcript` tools,
// as an evaluator must to judge what was said and done rather than only what
// was committed.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  keptTranscripts,
  startDaemon,
  type Script,
} from "../../packages/daemon/src/index.ts";
import { hideCredentials } from "../../packages/daemon/src/reading.ts";
import { browserKey, Store } from "../../packages/daemon/src/store.ts";
import { programServer } from "../../packages/mcp/src/index.ts";
import { programLead, type AgentId } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { toolResult } from "../live/read.ts";

/** A lead that does nothing but wait to be stopped. */
const idle: Script = (ctx) =>
  new Promise<void>((r) => ctx.signal.addEventListener("abort", () => r()));

async function program() {
  const root = mkdtempSync(join(tmpdir(), "ap-reading-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  d.daemon.createProgram(FIXTURE_SETTINGS);
  await d.daemon.startLead({
    name: "lead",
    brief: "Lead the program.",
    goal: "the test holds",
  });
  const lead = programLead(d.daemon.state)!.id;
  return { root, d, lead };
}

async function connect(
  platform: Parameters<typeof programServer>[0],
  caller: AgentId,
): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await programServer(platform, caller).connect(a);
  const client = new Client({ name: "reader", version: "0" });
  await client.connect(b);
  return client;
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<{ text: string; isError: boolean }> {
  const r = toolResult(await client.callTool({ name, arguments: args }));
  const first = r.content[0];
  return {
    text: first?.type === "text" ? first.text : "",
    isError: r.isError === true,
  };
}

void test("log: any agent reads the log by agent, type, text and number, with names for ids", async () => {
  const { root, d, lead } = await program();
  try {
    d.daemon.say("Please start with the parser.", "owner-side");
    d.daemon.send(lead, ["owner"], "Starting with the parser.");
    d.daemon.meter(lead, {
      usage: {
        model: "claude-opus-4-5",
        input_tokens: 10,
        output_tokens: 10,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    });
    const client = await connect(d.daemon, lead);

    const all = await call(client, "log", {});
    assert.equal(all.isError, false);
    assert.match(all.text, /matching events \(the log runs to #\d+\)/);
    assert.match(
      all.text,
      /#\d+ \S+Z owner message\.sent .*Please start with the parser/,
    );
    assert.match(all.text, /#\d+ \S+Z lead message\.sent .*"to":\["owner"\]/);
    // Names, not ids: the lead's session and goal name it by its name.
    assert.match(all.text, /agent\.session \{"id":"lead"/);
    assert.ok(
      !all.text.includes(`"${lead}"`),
      "no agent id where a name can stand",
    );
    // The platform's bookkeeping only when asked for.
    assert.ok(!all.text.includes("usage.metered"));
    const metered = await call(client, "log", { types: ["usage.metered"] });
    assert.match(metered.text, /^1 of 1 matching events/);

    const typed = await call(client, "log", { types: ["message.sent"] });
    assert.match(typed.text, /^2 of 2 matching events/);
    const prefix = await call(client, "log", { types: ["agent."] });
    assert.ok(!prefix.text.includes("message.sent"));
    assert.match(prefix.text, /agent\.spawned/);

    const text = await call(client, "log", { text: "PARSER" });
    assert.match(text.text, /^2 of 2 matching events/);

    // Paging: one at a time, forward and from the end.
    const first = await call(client, "log", {
      types: ["message.sent"],
      limit: 1,
    });
    assert.match(
      first.text,
      /^1 of 2 matching events.*\nLater matches: after=(\d+)\./,
    );
    const after = Number(/after=(\d+)/.exec(first.text)![1]);
    const next = await call(client, "log", { types: ["message.sent"], after });
    assert.match(next.text, /Starting with the parser/);
    assert.ok(!next.text.includes("Please start"));
    const lastOne = await call(client, "log", {
      types: ["message.sent"],
      limit: 1,
      last: true,
    });
    assert.match(lastOne.text, /Earlier matches: before=\d+\./);
    assert.match(lastOne.text, /Starting with the parser/);

    // By agent: what names it.
    const byOwner = await call(client, "log", {
      agent: "owner",
      types: ["message.sent"],
    });
    assert.match(byOwner.text, /^2 of 2 matching events/);

    const none = await call(client, "log", { text: "nothing like this" });
    assert.match(none.text, /^No events match/);
    const bad = await call(client, "log", { since: "yesterday-ish" });
    assert.equal(bad.isError, true);
    assert.match(bad.text, /isn't a time/);

    // Long texts are cut unless asked for whole.
    const long = "x".repeat(4000);
    d.daemon.send(lead, ["owner"], long);
    const cut = await call(client, "log", {
      types: ["message.sent"],
      last: true,
      limit: 1,
    });
    assert.match(cut.text, /\[… 2500 more; full=true/);
    const whole = await call(client, "log", {
      types: ["message.sent"],
      last: true,
      limit: 1,
      full: true,
    });
    assert.ok(whole.text.includes(long));
  } finally {
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

const line = (o: Record<string, unknown>) => JSON.stringify(o);

void test("transcript: any agent lists, reads and searches a kept transcript by line", async () => {
  const { root, d, lead } = await program();
  try {
    const dir = keptTranscripts(root, "lead");
    mkdirSync(dir, { recursive: true });
    const ts = (s: number) =>
      `2026-12-13T10:00:${String(s).padStart(2, "0")}.000Z`;
    writeFileSync(
      join(dir, "aaaa1111-old.jsonl"),
      line({
        type: "user",
        timestamp: ts(0),
        message: { content: "old session" },
      }) + "\n",
    );
    writeFileSync(
      join(dir, "bbbb2222-new.jsonl"),
      [
        line({
          type: "user",
          timestamp: ts(1),
          message: { content: "Lead the program." },
        }),
        line({ type: "summary", summary: "a summary entry" }),
        line({
          type: "assistant",
          timestamp: ts(2),
          message: {
            content: [
              { type: "thinking", thinking: "private" },
              { type: "text", text: "I'll read the charter first." },
              {
                type: "tool_use",
                name: "Read",
                input: { file_path: "CHARTER.md" },
              },
            ],
          },
        }),
        line({
          type: "user",
          timestamp: ts(3),
          message: {
            content: [{ type: "tool_result", content: "y".repeat(2000) }],
          },
        }),
        line({
          type: "attachment",
          timestamp: ts(4),
          attachment: {
            type: "queued_command",
            prompt: "Owner: also check the benchmark.",
          },
        }),
        line({
          type: "assistant",
          isSidechain: true,
          timestamp: ts(5),
          message: { content: [{ type: "text", text: "a subagent's text" }] },
        }),
      ].join("\n") + "\n",
    );
    // Oldest first by when each was last written.
    utimesSync(join(dir, "aaaa1111-old.jsonl"), 1_000, 1_000);
    utimesSync(join(dir, "bbbb2222-new.jsonl"), 2_000, 2_000);
    const client = await connect(d.daemon, lead);

    const list = await call(client, "transcript", { agent: "lead" });
    assert.match(
      list.text,
      /aaaa1111-old: 0 KB, 2026-12-13T10:00:00Z to 2026-12-13T10:00:00Z/,
    );
    assert.match(
      list.text,
      /bbbb2222-new: \d+ KB, 2026-12-13T10:00:01Z to 2026-12-13T10:00:05Z/,
    );
    assert.ok(list.text.indexOf("aaaa1111") < list.text.indexOf("bbbb2222"));

    // The latest session by default, by line, with what isn't a reader's left out.
    const read = await call(client, "transcript", { agent: "lead", from: 1 });
    assert.match(read.text, /^lead\/bbbb2222-new, lines 1–6 of 6\./);
    assert.match(read.text, /\n1 10:00:01 USER\nLead the program\./);
    assert.match(
      read.text,
      /\n3 10:00:02 ASSISTANT\nI'll read the charter first\./,
    );
    assert.match(
      read.text,
      /\n3 10:00:02 TOOL\nRead \{"file_path":"CHARTER.md"\}/,
    );
    assert.match(read.text, /\n4 10:00:03 RESULT\ny{600} \[… 1400 more\]/);
    assert.match(
      read.text,
      /\n5 10:00:04 QUEUED\nOwner: also check the benchmark\./,
    );
    assert.ok(!read.text.includes("private"), "no thinking");
    assert.ok(
      !read.text.includes("a subagent's text"),
      "no subagent's entries",
    );
    assert.ok(!read.text.includes("a summary entry"));

    const whole = await call(client, "transcript", {
      agent: "lead",
      from: 4,
      to: 4,
      full: true,
    });
    assert.ok(whole.text.includes("y".repeat(2000)));
    assert.match(whole.text, /lines 4–4 of 6; next: from=5\./);

    const old = await call(client, "transcript", {
      agent: "lead",
      session: "aaaa",
      from: 1,
    });
    assert.match(old.text, /^lead\/aaaa1111-old, lines 1–1 of 1\./);

    const found = await call(client, "transcript", {
      agent: "lead",
      search: "BENCHMARK",
    });
    assert.match(
      found.text,
      /^1 lines of lead\/bbbb2222-new \(6 lines\) contain it\./,
    );
    assert.match(found.text, /\n5 10:00:04 QUEUED .*check the benchmark/);

    const refusals = await Promise.all([
      call(client, "transcript", { agent: "lead", session: "cccc", from: 1 }),
      call(client, "transcript", { agent: "lead", from: 99 }),
      call(client, "transcript", { agent: "nobody" }),
    ]);
    assert.deepEqual(
      refusals.map((r) => r.isError),
      [true, true, true],
    );
    assert.match(refusals[0].text, /has no session cccc/);
    assert.match(refusals[1].text, /has 6 lines/);
    assert.match(refusals[2].text, /No agent is named nobody/);

    // An agent with no session on this machine yet has nothing kept.
    rmSync(dir, { recursive: true });
    const empty = await call(client, "transcript", { agent: "lead" });
    assert.equal(empty.isError, true);
    assert.match(empty.text, /No transcripts are kept for lead/);
  } finally {
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("transcript: a credential a session printed is hidden from its readers, and what's around it isn't", () => {
  // Put together here, so this file holds nothing shaped like a credential.
  const secret = "Ab3-".repeat(8);
  for (const [text, shown] of [
    [
      `ws://127.0.0.1:1/browser/apb_${secret}`,
      "ws://127.0.0.1:1/browser/apb_[hidden]",
    ],
    [
      `token ghp_${secret}.1797658.0123456789012345 ok`,
      "token ghp_[hidden] ok",
    ],
    [
      `Authorization: Basic ${"QWxh".repeat(8)}==`,
      "Authorization: Basic [hidden]",
    ],
    [
      `https://x:${secret}@githost.ai/a/b.git`,
      "https://x:[hidden]@githost.ai/a/b.git",
    ],
    [`key sk-ant-${secret}`, "key sk-ant-[hidden]"],
  ])
    assert.equal(hideCredentials(text!), shown);
  for (const text of [
    "commit 687415af3e0123456789abcdef0123456789abcd on fix/lease-what-is-used",
    "ghp_ is the prefix; see docs/api/rate-limits.md",
    "https://githost.ai/githost/githost#268 at 10:00:01",
    "Basic authentication is what git sends",
  ])
    assert.equal(hideCredentials(text), text);
});

void test("a browser key opens its agent's browsers while its session is current, and isn't its token", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-key-"));
  const store = new Store(join(root, "daemon.db"));
  try {
    const agent = "a_1" as AgentId; // An id the store takes as given.
    const first = browserKey(store.mintToken(agent));
    assert.equal(store.agentForBrowserKey(first), agent);
    assert.equal(store.agentForToken(first), undefined);
    store.mintToken(agent);
    assert.equal(store.agentForBrowserKey(first), undefined);
  } finally {
    store.close();
    rmSync(root, { recursive: true, force: true });
  }
});
