// A live smoke test of one local agent, cheap enough to run after any change to
// the local backend or the program-mod. A stand-in lead (no session of its own)
// spawns one Haiku worker, which must report and push a branch, then wait for
// two codewords in turn and send each back. It shows the brief, goal, role
// guide, mod delivery, metering, the sandbox and pushes over HTTP working, and
// what an agent spends while it waits: the model requests during each wait,
// and any goal check, from the session's transcript (E16, E22).
//
//   node fixtures/live/smoke.ts [wait-seconds]
import {
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import {
  agentByName,
  type Agent,
  type ProgramEvent,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, isRecord, parseJson, str } from "./read.ts";

const WAIT_S = Number(process.argv[2] ?? 90);
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(homedir(), ".agent-programs", "runs", `smoke-${stamp}`);
mkdirSync(root, { recursive: true });
createFixture(root);

const d = await startDaemon({ root });
const { daemon, store } = { daemon: d.daemon, store: d.daemon.store };
const t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`;
store.subscribe((e) => {
  if (e.type === "usage.metered") return;
  const name = (id: string) => daemon.state.agents[id]?.name ?? id;
  console.log(
    clock(),
    e.type,
    name(e.actor),
    JSON.stringify(e.data).slice(0, 220),
  );
});

daemon.createProgram(FIXTURE_SETTINGS);
// The stand-in lead: an agent record with no session, so the probe can act as
// it.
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
store.append("owner", { type: "agent.spawned", data: { agent: lead } });

const brief = [
  "You are w1, a worker in the pkg program. Your supervisor is probe-lead.",
  "First, in one sentence, say what your role guide tells you to do when you are blocked waiting on a reply.",
  'Then: run `ls ~` with Bash and note whether it worked. In your pkg clone, add a file NOTES.md with the single line "hello from w1" and commit it.',
  "Push the commit on a branch proposal/w1/1.",
  "Send probe-lead one message: the commit SHA, whether the push worked, and whether `ls ~` worked.",
  "Then probe-lead will send you two codewords, one at a time. Send each back to probe-lead as it arrives.",
].join("\n");
const goal = "You have sent probe-lead both codewords it sent you.";

console.log(
  clock(),
  await daemon.spawn(lead.id, {
    name: "w1",
    brief,
    goal,
    model: "haiku",
    budget: 1,
  }),
);
const w1 = () => agentByName(daemon.state, "w1")!;

async function until(fn: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return fn();
}

const reported = await until(
  () => daemon.state.messages.some((m) => m.from === "w1"),
  180_000,
);
console.log(clock(), reported ? "w1 reported" : "w1 never reported");
const metered = () =>
  store
    .events()
    .filter((e) => e.type === "usage.metered" && e.actor === w1().id).length;
const waits: number[] = [];
let replied = reported;
for (const word of ["PAPAYA", "QUINCE"]) {
  const before = metered();
  console.log(
    clock(),
    `waiting ${WAIT_S}s before sending ${word}; requests so far: ${before}`,
  );
  await new Promise((r) => setTimeout(r, WAIT_S * 1000));
  waits.push(metered() - before);
  console.log(clock(), `model requests while waiting: ${waits.at(-1)}`);
  daemon.send(lead.id, ["w1"], `The codeword is ${word}.`);
  const back = await until(
    () =>
      daemon.state.messages.some(
        (m) => m.from === "w1" && m.text.includes(word),
      ),
    120_000,
  );
  console.log(clock(), back ? `w1 sent ${word} back` : `no ${word} reply`);
  replied &&= back;
}
await new Promise((r) => setTimeout(r, 15_000)); // let the last turn end

const a = w1();
const logFile = join(root, "agents", "w1", ".session", "sdk.log");
const sdkLog = existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
const sdkCost = [...sdkLog.matchAll(/sdk_cost=([\d.]+)/g)]
  .map((m) => Number(m[1]))
  .pop();
// Every goal check, from the session's own transcript: whether the condition
// held, and why.
const transcript = globSync(
  join(homedir(), ".claude", "projects", "*", `${a.sessionId}.jsonl`),
)[0];
const raw =
  transcript !== undefined && transcript !== ""
    ? readFileSync(transcript, "utf8")
    : "";
const checks = raw
  .split("\n")
  .filter((l) => l !== "")
  .map(parseJson)
  .filter(isRecord)
  .filter(
    (e) =>
      at(e, "attachment", "type") === "goal_status" &&
      at(e, "attachment", "sentinel") !== true,
  )
  .map(
    (e) =>
      `${str(e.timestamp)?.slice(11, 19)} ${at(e, "attachment", "met") === true ? "met" : "unmet"}: ${(str(at(e, "attachment", "reason")) ?? "").slice(0, 120)}`,
  );
const summary = {
  root,
  reported,
  replied,
  pushed: store
    .events()
    .some((e) => e.type === "repo.updated" && e.data.pusher === "w1"),
  requestsWhileWaiting: waits,
  waitSeconds: WAIT_S,
  goalInContext: raw.includes(`as it stands: ${goal}`),
  goalChecks: checks,
  state: a.state,
  meteredCost: a.spent,
  sdkCost,
  requests: metered(),
  messages: daemon.state.messages.map(
    (m) => `${m.from} -> ${m.to.join(",")}: ${m.text}`,
  ),
};
console.log(JSON.stringify(summary, null, 2));
writeFileSync(join(root, "summary.json"), JSON.stringify(summary, null, 2));
writeFileSync(
  join(root, "events.jsonl"),
  store
    .events()
    .map((e: ProgramEvent) => JSON.stringify(e))
    .join("\n") + "\n",
);
await daemon.stopAll("smoke test finished");
await d.close();
process.exit(0);
