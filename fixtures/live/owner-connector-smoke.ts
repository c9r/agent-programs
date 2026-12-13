// A live check of the owner's connector (notebooks/owner-connector.md) on the
// test fixture, through the real relay: an MCP client plays claude.ai's side,
// as a custom connector with the connector's token, against a real program
// lead on Haiku.
//
// 1. A request without the token, or with the wrong one, is refused.
// 2. It initializes with the MCP Apps capability, lists the tools, reads the
//    status view's page and calls program_status.
// 3. ask_lead asks the idle lead a question and holds for its reply, matched
//    through the record.
// 4. ask_lead asks for something that takes the lead longer than the hold:
//    the call returns a handle, and lead_replies fetches the reply by it.
// 5. The event log shows the owner's messages as having come through a Claude
//    chat, and the replies as the lead's.
//
// Needs ~/.agent-programs/relay.json. Run it without CLAUDECODE, CLAUDE_CODE_*
// or AI_AGENT in the environment; the daemon starts sessions without them
// anyway. The run's record goes to fixtures/runs/owner-connector-smoke-<stamp>/.
//
//   node fixtures/live/owner-connector-smoke.ts
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  readRelayConfig,
  startDaemon,
} from "../../packages/daemon/src/index.ts";
import { STATUS_VIEW_URI, viewDomain } from "../../packages/mcp/src/index.ts";
import { agentByName, type EventOf } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, records, str, toolResult, toolText } from "./read.ts";

for (const k of Object.keys(process.env)) {
  if (k === "CLAUDECODE" || k === "AI_AGENT" || k.startsWith("CLAUDE_CODE_"))
    delete process.env[k];
}
const relayConfig = readRelayConfig();
if (!relayConfig) {
  console.error("no relay: ~/.agent-programs/relay.json");
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const name = `owner-connector-smoke-${stamp}`;
const root = join(homedir(), ".agent-programs", "runs", name);
const out = join(import.meta.dirname, "..", "runs", name);
mkdirSync(root, { recursive: true });
mkdirSync(out, { recursive: true });
createFixture(root);
const t0 = Date.now();
const lines: string[] = [];
const log = (s: string) => {
  const line = `${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s ${s}`;
  lines.push(line);
  console.log(line);
};
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 1000));
  return fn();
};

// No owner on claude.ai: the lead takes no Remote Control link.
const d = await startDaemon({
  root,
  remoteControl: false,
  reach: { browser: false },
  relay: relayConfig,
  ownerConnector: true,
});
const connector = d.connector!;
// The URL names the program's relay channel, which is no secret; the token
// never leaves this process's memory and the program's folder.
log(`connector ${connector.name} at ${connector.url}`);
const agentName = (id: string) => d.daemon.state.agents[id]?.name ?? id;
d.daemon.store.subscribe((e) => {
  if (
    e.type === "usage.metered" ||
    e.type === "agent.session" ||
    e.type === "transcript.kept" ||
    e.type === "whoami"
  )
    return;
  log(
    `${e.type} ${e.actor.startsWith("ag_") ? agentName(e.actor) : e.actor}${e.source ? ` ${JSON.stringify(e.source)}` : ""} ${JSON.stringify(e.data).slice(0, 220)}`,
  );
});

d.daemon.createProgram({ ...FIXTURE_SETTINGS, defaultModel: "haiku" });
await d.daemon.startLead({
  name: "lead",
  model: "haiku",
  brief: [
    "This is a live check of how the owner reaches you from a Claude chat. Start no agents and propose no projects.",
    "The owner will message you. Answer each message in your session, in plain text, in one or two sentences: not with send.",
    "Do exactly what each message asks, then end your turn. For now, end your turn.",
  ].join("\n"),
  goal: "You have answered every message the owner sent you.",
});
const lead = () => agentByName(d.daemon.state, "lead")!;
log(
  `lead idle after its first turn: ${await until(() => lead().state === "idle", 240_000)}`,
);

const result: Record<string, unknown> = {
  name,
  url: connector.url,
  connectorName: connector.name,
};

// 1. Refusals, through the relay.
const raw = (url: string, headers: Record<string, string>) =>
  fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    }),
  });
const refusals = {
  noToken: (await raw(connector.url, {})).status,
  wrongToken: (
    await raw(connector.url, {
      authorization: "Bearer apc_0000000000000000000000000000000000",
    })
  ).status,
  ownerUiToken: (
    await raw(connector.url, { authorization: `Bearer ${d.ownerToken}` })
  ).status,
  otherPath: (await raw(connector.url.replace(/\/mcp$/, "/state"), {})).status,
  withToken: (
    await raw(connector.url, { authorization: `Bearer ${connector.token}` })
  ).status,
};
log(`refusals through the relay: ${JSON.stringify(refusals)}`);
result.refusals = refusals;

// 2. claude.ai's side: initialize with the MCP Apps capability, then the view.
const client = new Client(
  { name: "claude-ai", version: "0" },
  {
    capabilities: {
      extensions: {
        "io.modelcontextprotocol/ui": {
          mimeTypes: ["text/html;profile=mcp-app"],
        },
      },
    },
  },
);
await client.connect(
  new StreamableHTTPClientTransport(new URL(connector.url), {
    requestInit: { headers: { authorization: `Bearer ${connector.token}` } },
  }),
);
const tools = (await client.listTools()).tools;
log(
  `tools: ${tools.map((t) => t.name).join(", ")}; server: ${JSON.stringify(client.getServerVersion())}`,
);
const page = (await client.readResource({ uri: STATUS_VIEW_URI })).contents[0];
if (page === undefined || !("text" in page))
  throw new Error("the status view's page has no text");
const view = {
  mimeType: page.mimeType,
  bytes: page.text.length,
  domain: at(page._meta, "ui", "domain"),
  expectedDomain: viewDomain(connector.url),
  refreshesWith: /name: "program_status"/.test(page.text),
};
log(`status view page: ${JSON.stringify(view)}`);
const status = toolResult(
  await client.callTool({
    name: "program_status",
    arguments: {},
  }),
);
log(
  `program_status: isError ${status.isError === true}, structured ${status.structuredContent !== undefined}, lead ${str(at(status.structuredContent, "agent", "name"))}, text ${toolText(status).length} chars`,
);
result.tools = tools.map((t) => ({
  name: t.name,
  annotations: t.annotations,
  ui: at(t._meta, "ui") ?? null,
}));
result.view = view;
result.status = status.structuredContent;

/** An ask's record: its timing and text, with the tool's structured answer. */
type Answer = Record<string, unknown> & {
  seconds: number;
  isError: boolean;
  text: string;
};

// 3. A question the idle lead answers inside the hold.
let t = Date.now();
const asked = toolResult(
  await client.callTool(
    {
      name: "ask_lead",
      arguments: {
        text: "Owner here, through a Claude chat. In one sentence: what is your goal? Include the word MANGO.",
      },
    },
    undefined,
    { timeout: 240_000 },
  ),
);
const first: Answer = {
  seconds: Math.round((Date.now() - t) / 1000),
  isError: asked.isError === true,
  ...asked.structuredContent,
  text: toolText(asked),
};
log(`ask_lead (idle lead): ${JSON.stringify(first)}`);
result.ask = first;

// 4. One that outlasts the hold: the reply comes by handle.
await until(() => lead().state === "idle", 120_000);
t = Date.now();
const long = toolResult(
  await client.callTool(
    {
      name: "ask_lead",
      arguments: {
        text: "Owner here again. First run this with Bash in the foreground, not in the background, with the Bash timeout set to 300000: node -e \"setTimeout(() => console.log('waited'), 215000)\". When it prints waited, tell me in one sentence that it finished, with the word PAPAYA.",
      },
    },
    undefined,
    { timeout: 240_000 },
  ),
);
const second: Answer = {
  seconds: Math.round((Date.now() - t) / 1000),
  isError: long.isError === true,
  ...long.structuredContent,
  text: toolText(long),
};
log(`ask_lead (busy lead): ${JSON.stringify(second)}`);
result.askLong = second;
t = Date.now();
const byHandle = async () =>
  toolResult(
    await client.callTool(
      {
        name: "lead_replies",
        arguments: { after: second.message, wait_seconds: 180 },
      },
      undefined,
      { timeout: 240_000 },
    ),
  );
// Up to four holds, until the turn that took the message in has ended.
let later = await byHandle();
for (let i = 1; i < 4 && at(later.structuredContent, "done") !== true; i++)
  later = await byHandle();
const third: Answer = {
  seconds: Math.round((Date.now() - t) / 1000),
  isError: later.isError === true,
  ...later.structuredContent,
  text: toolText(later),
};
log(`lead_replies by handle: ${JSON.stringify(third)}`);
result.repliesByHandle = third;
const latest = toolResult(
  await client.callTool({
    name: "lead_replies",
    arguments: {},
  }),
);
result.latest = latest.structuredContent;
log(
  `lead_replies (latest): ${records(at(latest.structuredContent, "replies")).length} messages`,
);
await client.close();

// 5. The record.
await d.keepTranscripts();
const events = d.daemon.store.events();
const owners = events
  .filter(
    (e): e is EventOf<"message.sent"> =>
      e.type === "message.sent" && e.actor === "owner",
  )
  .map((e) => ({
    id: e.data.id,
    source: e.source,
    via: e.data.via,
    text: e.data.text.slice(0, 80),
  }));
const leads = events
  .filter(
    (e): e is EventOf<"message.sent"> =>
      e.type === "message.sent" &&
      e.actor === lead().id &&
      e.data.to.includes("owner"),
  )
  .map((e) => ({
    id: e.data.id,
    from: agentName(e.actor),
    inSession: !!e.data.inSession,
    sentAt: e.data.sentAt,
    text: e.data.text.slice(0, 120),
  }));
const seen = events
  .filter((e): e is EventOf<"inbox.seen"> => e.type === "inbox.seen")
  .map((e) => ({ items: e.data.items, at: e.data.inSession.ts }));
result.record = { owners, leads, seen };
log(`record: ${JSON.stringify(result.record)}`);

const checks = {
  refusedWithoutToken:
    refusals.noToken === 401 &&
    refusals.wrongToken === 401 &&
    refusals.ownerUiToken === 401 &&
    refusals.otherPath === 401,
  servedWithToken: refusals.withToken === 200,
  threeTools:
    tools.map((t) => t.name).join() === "program_status,ask_lead,lead_replies",
  viewDomain: view.domain === view.expectedDomain,
  statusView:
    status.isError !== true &&
    at(status.structuredContent, "view") === "status",
  replyMatchedInHold:
    first.done === true &&
    records(first.replies).some((r) => /MANGO/i.test(str(r.text) ?? "")),
  holdReturnedHandle:
    second.done === false &&
    typeof second.message === "string" &&
    second.seconds >= 195,
  replyByHandle:
    third.done === true &&
    records(third.replies).some((r) => /PAPAYA/i.test(str(r.text) ?? "")),
  ownerActsRecorded:
    owners.length === 2 &&
    owners.every(
      (o) =>
        o.source?.channel === "connector" &&
        o.source?.name === "Claude chat" &&
        o.via === "Claude chat",
    ),
};
result.checks = checks;
log(`checks: ${JSON.stringify(checks)}`);

await d.daemon.stopAll("owner connector smoke finished");
await d.close();
writeFileSync(
  join(out, "events.jsonl"),
  events.map((e) => JSON.stringify(e)).join("\n") + "\n",
);
writeFileSync(
  join(out, "summary.json"),
  JSON.stringify(result, null, 2) + "\n",
);
writeFileSync(join(out, "output.txt"), lines.join("\n") + "\n");
// The program's folder held the run's clones, transcripts and token; its
// record is kept in the repository.
rmSync(root, { recursive: true, force: true });
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
