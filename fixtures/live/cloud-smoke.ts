// A cloud agent end to end, small: a Haiku program lead starts one worker in a
// Claude Code cloud session, which builds a function in pkg and proposes it.
// Everything the cloud path adds runs once: `claude --cloud` from the daemon,
// the repository's setup script, the program-mod from its marketplace, the
// `program` server and git through the relay, the goal, and the report back.
//
//   node fixtures/live/cloud-smoke.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  readRelayConfig,
  startDaemon,
} from "../../packages/daemon/src/index.ts";
import {
  agentByName,
  branchOf,
  type EventOf,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const RUN = `cloud-smoke-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
const root = join(homedir(), ".agent-programs", "runs", RUN);
const OUT = new URL("../runs/attempts/", import.meta.url).pathname;
mkdirSync(root, { recursive: true });
createFixture(root);

const relay = readRelayConfig();
if (!relay) throw new Error("no relay: ~/.agent-programs/relay.json");

const WORKER_BRIEF =
  'You report to lead. In your clone of pkg, add a function shout(s), which returns s in upper case followed by "!", with a test, following the layout pkg already has. Run the tests of pkg. Commit on a branch named proposal/cw/1 and push it to origin. Then send lead one line naming the branch.';
const BRIEF = `I'm the owner. Start exactly one worker for me with spawn: name "cw", backend "cloud", model "haiku", budget 1, goal "pkg's proposal/cw/1 branch has shout() with a passing test, and lead has been told", and this brief, word for word: ${JSON.stringify(WORKER_BRIEF)} Then wait for cw's message, and tell me in one line what it said.`;
const GOAL =
  "cw has reported its proposal and you have told the owner what it said.";

const d = await startDaemon({ root, relay, remoteControl: false });
const { daemon, store } = { daemon: d.daemon, store: d.daemon.store };
const t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s`;
const name = (id: string) => daemon.state.agents[id]?.name ?? id;
store.subscribe((e) => {
  if (e.type === "usage.metered" || e.type === "inbox.delivered") return;
  const text =
    e.type === "message.sent"
      ? `${name(e.actor)} -> ${e.data.to.join(",")}: ${e.data.text}`
      : e.type === "repo.updated"
        ? `${e.data.repo} ${branchOf(e.data.ref)} ${e.data.after.slice(0, 7)} by ${e.data.pusher}: ${e.data.subject}`
        : JSON.stringify(e.data);
  console.log(
    clock(),
    e.type.padEnd(16),
    name(e.actor).padEnd(10),
    text.replace(/\s+/g, " ").slice(0, 300),
  );
});
console.log(`relay channel: ${d.relayUrl}`);

daemon.createProgram({ ...FIXTURE_SETTINGS, maxCloud: 1 });
await daemon.startLead({
  name: "lead",
  model: "haiku",
  brief: BRIEF,
  goal: GOAL,
});

const end = Date.now() + 25 * 60_000;
let finished = false;
while (Date.now() < end) {
  await new Promise((r) => setTimeout(r, 5000));
  const lead = agentByName(daemon.state, "lead")!;
  const told = daemon.state.messages.some(
    (m) =>
      m.from === "lead" &&
      m.to.includes("owner") &&
      /cw|shout|proposal/i.test(m.text),
  );
  if (told) {
    finished = true;
    break;
  }
  if (lead.state === "failed" || lead.state === "stopped") break;
}
console.log(clock(), finished ? "finished" : "did not finish");
const cw = agentByName(daemon.state, "cw");
const summary = {
  run: RUN,
  finished,
  minutes: Math.round((Date.now() - t0) / 600) / 100,
  cw: cw && {
    state: cw.state,
    sessionId: cw.sessionId,
    url: cw.url,
    spent: cw.spent,
  },
  pushes: store
    .events()
    .filter((e): e is EventOf<"repo.updated"> => e.type === "repo.updated")
    .map(
      (e) =>
        `${e.data.repo} ${branchOf(e.data.ref)} by ${e.data.pusher}: ${e.data.subject}`,
    ),
  messages: daemon.state.messages.map(
    (m) => `${m.from} -> ${m.to.join(",")}: ${m.text}`,
  ),
};
console.log(JSON.stringify(summary, null, 2));
await daemon.stopAll("smoke finished");
mkdirSync(OUT, { recursive: true });
writeFileSync(
  join(OUT, `${RUN}.jsonl`),
  store
    .events()
    .map((e) => JSON.stringify(e))
    .join("\n") + "\n",
);
await d.close();
process.exit(finished ? 0 : 1);
