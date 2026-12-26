// A live check of who gets an agent's goal (E43): the agent itself, as a
// message and again after a compaction, and never the subagents it starts. One
// Haiku session with the program-mod runs against a stand-in `program` server
// that hands out one goal and then another. Subagents say what goal they were
// given before the change, after it, and after a compaction, and the agent says
// its own at the end.
//
//   node fixtures/live/goal-smoke.ts [folder of another program-mod]
import {
  globSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isRecord, parseJson } from "./read.ts";

// The SDK is the daemon's dependency, not the fixtures'.
const { query } = (await import(
  createRequire(resolve("packages/daemon/src/index.ts")).resolve(
    "@anthropic-ai/claude-agent-sdk",
  )
)) as typeof import("../../packages/daemon/node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts"); // a path resolved at run time has no type of its own

const mod = resolve(process.argv[2] ?? "packages/mcp/program-mod");
const OLD = "The WALNUT page loads in under a second.";
const NEW = "The CEDAR page loads in under a second.";

let goal = OLD;
const inbox: Record<string, unknown>[] = [
  { kind: "goal", id: "g_1", from: "probe-lead", condition: OLD },
];
const acked = new Set<unknown>();
const answer = (tool: unknown, args: unknown): unknown => {
  if (tool === "inbox")
    return { items: inbox.splice(0), exhausted: false, goal };
  if (tool === "ack" && isRecord(args) && Array.isArray(args.items))
    for (const id of args.items) acked.add(id);
  return tool === "meter" ? { exhausted: false } : {};
};
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c: Buffer) => (body += c.toString()));
  req.on("end", () => {
    const m = body === "" ? null : parseJson(body);
    if (!isRecord(m) || m.id === undefined) {
      res.writeHead(req.method === "POST" ? 202 : 405).end();
      return;
    }
    const p = isRecord(m.params) ? m.params : {};
    const result =
      m.method === "initialize"
        ? {
            protocolVersion: p.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: "program", version: "0" },
          }
        : m.method === "tools/list"
          ? {
              tools: ["inbox", "ack", "guide", "meter"].map((name) => ({
                name,
                description: name,
                inputSchema: { type: "object" },
              })),
            }
          : {
              content: [
                {
                  type: "text",
                  text:
                    p.name === "guide"
                      ? "You are an agent in a program."
                      : JSON.stringify(answer(p.name, p.arguments)),
                },
              ],
            };
    res
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
  });
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const address = server.address();
if (address === null || typeof address === "string") throw new Error("no port");

const cwd = realpathSync(mkdtempSync(join(tmpdir(), "goal-smoke-")));
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) => !/^(CLAUDECODE$|CLAUDE_CODE_|AI_AGENT$)/.test(k),
  ),
);

const say: ((text: string) => void)[] = [];
const lines: string[] = [];
async function* input() {
  for (;;) {
    const text =
      lines.shift() ?? (await new Promise<string>((r) => say.push(r)));
    if (text === "") return;
    yield {
      type: "user" as const,
      message: { role: "user" as const, content: text },
      parent_tool_use_id: null,
      session_id: "",
    };
  }
}
const send = (text: string) => {
  const waiting = say.shift();
  if (waiting) waiting(text);
  else lines.push(text);
};

const helpers: string[] = [];
let session = "";
let last = "";
let compactions = 0;
let turns = 0;
const q = query({
  prompt: input(),
  options: {
    cwd,
    env,
    model: "haiku",
    settingSources: [],
    systemPrompt: { type: "preset", preset: "claude_code" },
    permissionMode: "dontAsk",
    allowedTools: ["Agent", "Task"],
    plugins: [{ type: "local", path: mod }],
    mcpServers: {
      program: { type: "http", url: `http://127.0.0.1:${address.port}/mcp` },
    },
    strictMcpConfig: true,
  },
});
const done = (async () => {
  for await (const m of q) {
    if (m.type === "system" && m.subtype === "init") session = m.session_id;
    if (m.type === "system" && m.subtype === "compact_boundary") compactions++;
    if (m.type === "result") {
      turns++;
      last = m.subtype === "success" ? m.result : m.subtype;
    }
    if (m.type === "user" && Array.isArray(m.message.content))
      for (const b of m.message.content)
        // Only a subagent's report: the session may run tools of its own as well.
        if (b.type === "tool_result" && m.parent_tool_use_id === null) {
          const report = /The report follows:\\n(.*?)\\nagentId:/.exec(
            JSON.stringify(b.content),
          )?.[1];
          if (report !== undefined) helpers.push(report.trim());
        }
  }
})();

const until = async (fn: () => boolean, what: string) => {
  const end = Date.now() + 90_000;
  while (!fn()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 200));
  }
};
const turn = async (text: string) => {
  const n = turns;
  send(text);
  await until(() => turns > n, text.slice(0, 40));
  await new Promise((r) => setTimeout(r, 1500)); // a goal held for the turn's end arrives now
};
const ask =
  "Start one general-purpose subagent in the foreground with exactly this prompt, and then repeat its answer: " +
  '"Use no tools. If anything you were given before this message states a goal, quote it word for word. Otherwise answer NONE."';

let failed = "";
try {
  await turn(ask);
  await until(() => acked.has("g_1"), "the first goal");
  goal = NEW;
  inbox.push({ kind: "goal", id: "g_2", from: "probe-lead", condition: NEW });
  await until(() => acked.has("g_2"), "the changed goal");
  await turn(ask);
  await turn("/compact Keep only that subagents were started.");
  await turn(ask);
  await turn(
    "Quote your own goal in the program word for word, as it stands now.",
  );
} catch (err) {
  failed = String(err);
}
send("");
q.close();
await done.catch(() => {});
server.close();
// That the goal was said again after the compaction, not only kept by its
// summary: the session's own record, from the compaction on.
const file = globSync(
  join(homedir(), ".claude", "projects", "*", `${session}.jsonl`),
)[0];
const record = file === undefined ? "" : readFileSync(file, "utf8");
const restated = record
  .slice(record.lastIndexOf('"compact_boundary"'))
  .includes(`as it stands: ${NEW}`);
rmSync(cwd, { recursive: true, force: true });

const told = helpers.map((h) => /WALNUT|CEDAR/.exec(h)?.[0] ?? "none");
const ok =
  failed === "" &&
  compactions === 1 &&
  told.length === 3 &&
  told.every((g) => g === "none") &&
  restated &&
  last.includes("CEDAR");
console.log(
  JSON.stringify(
    { failed, compactions, told, helpers, restated, own: last, ok },
    null,
    2,
  ),
);
process.exit(ok ? 0 : 1);
