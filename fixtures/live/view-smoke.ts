// A live check of the `program` server's status view in the owner's Remote
// Control conversation. A real program lead (the lead backend: a background
// session with Remote Control, on Haiku) proposes two projects; the owner's
// side approves one and asks the lead to show the program; the lead calls
// show_status. The run then checks, from the session's transcript, that the
// tool result kept its structured content, and prints the lead's Remote
// Control link.
//
// Whether claude.ai draws the view can only be seen there, so the program
// keeps running until it is stopped: Ctrl-C, or `kill <pid>` with the pid it
// prints. Stopping ends the lead's session and writes the run's record to
// fixtures/runs/view-smoke-<stamp>/.
//
//   node fixtures/live/view-smoke.ts
import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import { agentByName } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, contentText, parseJson, records, str } from "./read.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const root = join(homedir(), ".agent-programs", "runs", `view-smoke-${stamp}`);
const kept = join(import.meta.dirname, "..", "runs", `view-smoke-${stamp}`);
mkdirSync(root, { recursive: true });
mkdirSync(kept, { recursive: true });
createFixture(root);
const d = await startDaemon({ root });
const t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`;
d.daemon.store.subscribe((e) => {
  if (e.type !== "usage.metered")
    console.log(clock(), e.type, JSON.stringify(e.data).slice(0, 160));
});
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 1000));
  return fn();
};

d.daemon.createProgram(FIXTURE_SETTINGS);
await d.daemon.startLead({
  name: "lead",
  model: "haiku",
  brief:
    "This program is a short check of how you show the owner the program. With the program tool `project`, propose two projects: " +
    '`docs` (budget 1, purpose "Document pkg\'s functions") and `tests` (budget 1, purpose "Cover pkg with tests"). Start no agents. ' +
    "Then end your turn, and do what the owner's next message says.",
  goal: "After the owner approved docs, you showed the owner the program with show_status and told them in one sentence what changed.",
});
const lead = () => agentByName(d.daemon.state, "lead")!;
console.log(
  clock(),
  "proposed:",
  await until(
    () => !!d.daemon.state.projects.docs && !!d.daemon.state.projects.tests,
    180_000,
  ),
);
d.daemon.approveProject("docs");
d.daemon.say(
  "I approved docs. Show me the program with the program tool show_status, then tell me in one sentence what changed.",
);

/** The show_status call in the lead's transcript, and what its result kept. */
function call(): {
  result: string;
  structured: boolean;
  isError: boolean;
} | null {
  const sessionId = lead().sessionId;
  const file =
    sessionId !== null && sessionId !== ""
      ? globSync(
          join(homedir(), ".claude", "projects", "*", `${sessionId}.jsonl`),
        )[0]
      : undefined;
  if (file === undefined || file === "") return null;
  let id: string | null = null;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (line === "") continue;
    const e = parseJson(line);
    for (const c of records(at(e, "message", "content"))) {
      if (c.type === "tool_use" && c.name === "mcp__program__show_status")
        id = str(c.id) ?? null;
      if (
        c.type === "tool_result" &&
        id !== null &&
        id !== "" &&
        c.tool_use_id === id
      ) {
        const text =
          typeof c.content === "string" ? c.content : contentText(c.content);
        return {
          result: text.slice(0, 200),
          structured:
            at(e, "mcpMeta", "structuredContent", "view") === "status",
          isError: c.is_error === true,
        };
      }
    }
  }
  return null;
}
console.log(
  clock(),
  "called show_status:",
  await until(() => call() !== null, 180_000),
  JSON.stringify(call()),
);
console.log(clock(), "url:", await until(() => lead().url !== null, 90_000));

const summary = {
  run: `view-smoke-${stamp}`,
  root,
  lead: {
    sessionId: lead().sessionId,
    url: lead().url,
    state: lead().state,
    spent: lead().spent,
  },
  showStatus: call(),
  ownerUrl: d.ownerUrl,
};
writeFileSync(
  join(kept, "summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
console.log(JSON.stringify(summary, null, 2));
console.log(
  `\nOpen ${lead().url} and look for the view.\nStop with: kill ${process.pid}`,
);

let stopping = false;
const finish = async () => {
  if (stopping) return;
  stopping = true;
  writeFileSync(
    join(kept, "events.jsonl"),
    d.daemon.store
      .events()
      .map((e) => JSON.stringify(e))
      .join("\n") + "\n",
  );
  await d.daemon.stopAll("view smoke finished");
  await d.close();
  process.exit(0);
};
process.on("SIGINT", () => void finish());
process.on("SIGTERM", () => void finish());
// Writes the record as it grows, so it survives a hard stop.
setInterval(
  () =>
    writeFileSync(
      join(kept, "events.jsonl"),
      d.daemon.store
        .events()
        .map((e) => JSON.stringify(e))
        .join("\n") + "\n",
    ),
  60_000,
);
