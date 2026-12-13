// A live smoke test of the daemon restarting under a running program. A Haiku
// worker reports and waits; the daemon shuts down, which ends the worker's
// Agent SDK session, and a new daemon starts on the same root. It must replay
// the log, resume the worker's session by its id, and the worker must answer a
// message sent after the restart, remembering what it did before.
//
//   node fixtures/live/resume-smoke.ts
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import { agentByName, type Agent } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(
  homedir(),
  ".agent-programs",
  "runs",
  `resume-smoke-${stamp}`,
);
mkdirSync(root, { recursive: true });
createFixture(root);
const t0 = Date.now();
const log = (...a: unknown[]) =>
  console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`, ...a);
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 500));
  return fn();
};

let d = await startDaemon({ root });
d.daemon.createProgram(FIXTURE_SETTINGS);
const lead: Agent = {
  id: "ag_probe_lead",
  name: "probe-lead",
  role: "program-lead",
  project: null,
  supervisor: "owner",
  depth: 0,
  backend: "scripted",
  sessionId: null,
  url: null,
  model: "none",
  brief: "",
  goal: null,
  state: "idle",
  budget: FIXTURE_SETTINGS.budget,
  spent: 0,
  delegated: 0,
  createdAt: new Date().toISOString(),
};
d.daemon.store.append("owner", {
  type: "agent.spawned",
  data: { agent: lead },
});
log(
  await d.daemon.spawn(lead.id, {
    name: "w1",
    model: "haiku",
    budget: 1,
    brief:
      'You are w1; your supervisor is probe-lead. Pick a random four-digit number, write it in NUMBER.txt in your working directory, and send probe-lead one message: "ready". Then wait for probe-lead\'s question and answer it.',
    goal: "You have answered probe-lead's question.",
  }),
);
log(
  "reported:",
  await until(
    () => d.daemon.state.messages.some((m) => m.from === "w1"),
    120_000,
  ),
);
log(
  "idle:",
  await until(
    () => agentByName(d.daemon.state, "w1")!.state === "idle",
    60_000,
  ),
);
const before = agentByName(d.daemon.state, "w1")!.sessionId;

await d.close();
log("daemon closed; starting another on the same root");
d = await startDaemon({ root });
const w1 = () => agentByName(d.daemon.state, "w1")!;
log(
  "state after replay:",
  w1().state,
  "session",
  w1().sessionId === before ? "kept" : "changed",
);
d.daemon.send(
  lead.id,
  ["w1"],
  "What number did you write in NUMBER.txt before? Reply with it, and say whether you remember writing it.",
);
const answered = await until(
  () => d.daemon.state.messages.filter((m) => m.from === "w1").length >= 2,
  180_000,
);
const reply = d.daemon.state.messages
  .filter((m) => m.from === "w1")
  .at(-1)?.text;
log("answered after restart:", answered, reply);
const { readFileSync } = await import("node:fs");
const written = readFileSync(
  join(root, "agents", "w1", "program", "NUMBER.txt"),
  "utf8",
).trim();
log(
  "NUMBER.txt:",
  written,
  "| reply quotes it:",
  Boolean(reply?.includes(written)),
);
await d.daemon.stopAll("resume smoke finished");
await d.close();
process.exit(answered && reply?.includes(written) === true ? 0 : 1);
