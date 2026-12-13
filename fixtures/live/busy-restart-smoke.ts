// A live smoke test of a daemon restart under a worker that is busy in a long
// foreground command, with a message queued behind it. Both the queued message
// and the platform's restart notice must reach the resumed session: a restart
// that kills a turn must not drop what was waiting for it.
//
//   node fixtures/live/busy-restart-smoke.ts
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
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
  `busy-restart-smoke-${stamp}`,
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
      "You are w1; your supervisor is probe-lead. First run exactly this one shell command in the foreground, with a timeout of 300000 ms, and nothing else before it: `node -e \"setTimeout(() => console.log('done'), 240000)\"`. Run it once only, even if something interrupts it. Afterwards, whenever a message reaches you, send probe-lead one short message that quotes the code word it carries, if it carries one, and says what the message was about.",
    goal: "You have answered every message that reached you.",
  }),
);
const w1 = () => agentByName(d.daemon.state, "w1")!;
log("sleeping:", await until(() => w1().state === "working", 60_000));
await new Promise((r) => setTimeout(r, 20_000));
d.daemon.send(lead.id, ["w1"], "The code word is APPLE.");
log("queued APPLE; waiting for the mod to pull it");
await new Promise((r) => setTimeout(r, 8_000));
const session = w1().sessionId;
const before = d.daemon.state.messages.filter((m) => m.from === "w1").length;
log(
  "replies before the restart:",
  before,
  "(0 means w1 was busy, as the test needs)",
);

await d.close();
log("daemon closed mid-command; starting another on the same root");
d = await startDaemon({ root });
const replies = () =>
  d.daemon.state.messages
    .filter((m) => m.from === "w1")
    .slice(before)
    .map((m) => m.text);
const gotApple = await until(
  () => replies().some((t) => /apple/i.test(t)),
  300_000,
);
log("APPLE answered after restart:", gotApple);

// What entered the resumed session, from its own transcript.
const projects = join(homedir(), ".claude", "projects");
const dir = existsSync(projects)
  ? readdirSync(projects)
      .map((p) => join(projects, p))
      .find((p) => existsSync(join(p, `${session}.jsonl`)))
  : undefined;
const transcript =
  dir !== undefined && dir !== ""
    ? readFileSync(join(dir, `${session}.jsonl`), "utf8")
    : "";
const noticed = transcript.includes("The platform restarted");
log("restart notice in the transcript:", noticed, "| replies:", replies());

await d.daemon.stopAll("busy restart smoke finished");
await d.close();
process.exit(before === 0 && gotApple && noticed ? 0 : 1);
