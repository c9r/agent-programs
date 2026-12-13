// A fresh program founded from the template, live: what its lead does in its
// first hour with what it inherited. Whether it reads START.md, makes the
// charter and roles the program's own and records why, and starts the work.
// The owner gives one small piece of work and approves projects as they come;
// nothing else is said to the lead. The run ends when the lead has told the
// owner it's done and gone idle, or after an hour.
//
//   node fixtures/live/template.ts
import { join } from "node:path";
import { git } from "../../packages/daemon/src/index.ts";
import { agentByName, begin, checkWhoami, finish } from "./harness.ts";

const BRIEF = `I'm the owner of this program. Its repository was founded today from the agent-programs template, with the charter I wrote for it in CHARTER.md. The first piece of work: pkg needs \`slugify(s)\`, lowercase words joined by single dashes, with a test. Keep this first round small.`;
const GOAL =
  "The program repository is the program's own, with what you kept, changed and cut from the template recorded and why; slugify is on pkg's main with a passing test; and you have told the owner in a few lines.";
const HOUR = 60 * 60_000;

const run = await begin("template");
const { daemon } = run.d;
const store = daemon.store;

// The owner's standing approval of projects, as in the milestone runs.
store.subscribe((e) => {
  if (e.type === "project.created") {
    setTimeout(() => {
      daemon.approveProject(e.data.project.name);
      daemon.say(`Approved ${e.data.project.name}.`);
    }, 3000);
  }
});

await daemon.startLead({
  name: "lead",
  model: "opus",
  brief: BRIEF,
  goal: GOAL,
});

const landed = () =>
  store
    .events()
    .some(
      (e) =>
        e.type === "repo.updated" &&
        e.data.repo === "pkg" &&
        e.data.ref === "refs/heads/main" &&
        e.data.pusher !== "platform",
    );
const finished = await run.until(() => {
  const lead = agentByName(daemon.state, "lead");
  if (!lead || lead.state === "failed" || lead.state === "stopped") return true;
  if (!landed()) return false;
  const after = store
    .events()
    .filter(
      (e) =>
        e.type === "repo.updated" &&
        e.data.repo === "pkg" &&
        e.data.ref === "refs/heads/main",
    )
    .at(-1)!.seq;
  const told = store
    .events()
    .some(
      (e) =>
        e.seq > after &&
        e.type === "message.sent" &&
        e.actor === lead.id &&
        e.data.to.includes("owner"),
    );
  return told && lead.state === "idle";
}, HOUR);
await new Promise((r) => setTimeout(r, 5000));
const whoami = await checkWhoami(run);
await daemon.stopAll("run finished");

// ---- What the lead made of its inheritance ----
const bare = join(run.root, "repos", "program.git");
const main = git(
  bare,
  "log",
  "--reverse",
  "--format=%h %an: %s%n%b",
  "--stat",
  "main",
);
const files = git(bare, "ls-tree", "-r", "--name-only", "main")
  .split("\n")
  .filter((f) => !f.startsWith("plugins/") && !f.startsWith(".claude"));
const branches = git(
  bare,
  "for-each-ref",
  "--format=%(refname:short) %(objectname:short) %(subject)",
  "refs/heads",
);
const started = store
  .events()
  .filter((e) => e.type === "agent.spawned")
  .map(
    (e) =>
      e.type === "agent.spawned" &&
      `${e.data.agent.name}: ${e.data.agent.roleName ?? e.data.agent.role}${e.data.agent.project !== null && e.data.agent.project !== "" ? ` for ${e.data.agent.project}` : ""}, ${e.data.agent.model}`,
  );
const refused = store
  .events()
  .filter((e) => e.type === "gate.refused")
  .map(
    (e) =>
      e.type === "gate.refused" &&
      `${e.data.request}: ${e.data.limit}, ${e.data.detail}`,
  );
const lead = agentByName(daemon.state, "lead")!;
await finish(
  run,
  {
    finishedWithinHour: finished && landed(),
    started,
    refused,
    branches: branches.split("\n"),
    filesOnMain: files,
    programMainLog: main,
    whoami,
  },
  lead.state !== "failed" && whoami.allCorrect,
);
