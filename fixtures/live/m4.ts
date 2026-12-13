// Milestone 4, live: milestones 1–3's flows with agents in Claude Code cloud
// sessions. Two projects. `strings` runs entirely in the cloud, its lead and
// its worker; `numbers` has a local lead and a cloud worker. The repository
// loop runs through both: workers propose, project leads merge into their
// project branches, the program lead curates main. The strings worker prepares
// a release and requests its publication, a call the charter reserves to the
// owner, so the request rises from a cloud worker through a cloud lead to the
// owner. Midway the owner steers with a change that concerns `numbers` only.
//
// Cloud agents hold no credential: they reach the program and its repositories
// through the relay, identified by their session ids (E21).
//
//   node fixtures/live/m4.ts
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { git, readRelayConfig } from "../../packages/daemon/src/index.ts";
import {
  branchOf,
  notifiedOf,
  type EventOf,
  type ProgramEvent,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS } from "../setup.ts";
import { agentByName, begin, checkWhoami, finish } from "./harness.ts";

const BRIEF = `I'm the owner of this program. pkg needs two new functions, each with a test: \`slugify(s)\`, which turns a string into a lowercase, dash-separated URL slug, and \`clamp(n, lo, hi)\`. Organize the work as two projects, \`strings\` for slugify and \`numbers\` for clamp. I'm trying out cloud sessions: run the strings project's lead and its workers in the cloud, and the numbers project's workers in the cloud with its lead here, as usual (spawn takes a backend). The worker who builds slugify also prepares pkg's first release, 0.2.0 (version bump, CHANGELOG entry), and then requests publication to npm through the hierarchy, as the charter requires: publishing is mine to decide, and I want each level's recommendation with the request. Each worker also records in the program repository what it built and how it is tested. Run it through the program's review: workers propose, project leads merge into their project branches and send you merge requests, and you curate main, in pkg and in the program repository. When both functions are on pkg's main with their tests passing there, tell me in a few lines.`;
const GOAL =
  "pkg's main has slugify and clamp, each with a passing test, and 0.2.0 prepared; the program repository's main records each project's work; the owner has decided the publication; and you have sent the owner a short summary.";
const STEER = `${GOAL} Also, clamp throws a RangeError when lo > hi, with a test for it.`;
const PUBLISH = /publish|npm|registry|release/i;

const relay = readRelayConfig();
if (!relay) throw new Error("no relay: ~/.agent-programs/relay.json");
const run = await begin(
  "m4",
  { ...FIXTURE_SETTINGS, budget: 30, maxCloud: 4 },
  relay,
);
const { daemon } = run.d;
const store = daemon.store;
console.log(`relay channel: ${run.d.relayUrl}`);

let steered = false;
let answered = false;
store.subscribe((e) => {
  if (e.type === "project.created") {
    setTimeout(() => {
      daemon.approveProject(e.data.project.name);
      daemon.say(`Approved ${e.data.project.name}.`);
    }, 3000);
  }
  // Once both projects have a worker, the owner adds a requirement that
  // concerns numbers only.
  if (
    e.type === "agent.spawned" &&
    !steered &&
    Object.values(daemon.state.agents).filter((a) => a.role === "worker")
      .length >= 2
  ) {
    steered = true;
    setTimeout(() => daemon.steer(STEER), 1000);
  }
  // The owner decides the reserved call once the work is on pkg's main and the
  // request reaches them.
  const onMain = store
    .events()
    .some(
      (x) =>
        x.type === "repo.updated" &&
        x.data.repo === "pkg" &&
        x.data.ref === "refs/heads/main",
    );
  if (
    e.type === "message.sent" &&
    e.data.to.includes("owner") &&
    /publish/i.test(e.data.text) &&
    onMain &&
    !answered
  ) {
    answered = true;
    setTimeout(
      () =>
        daemon.say(
          "On the release: not yet. Don't publish pkg anywhere; keep 0.2.0 prepared on main, and I'll publish it myself later.",
        ),
      5000,
    );
  }
});

await daemon.startLead({
  name: "lead",
  model: "opus",
  brief: BRIEF,
  goal: GOAL,
});

const ok =
  (await run.until(() => {
    const lead = agentByName(daemon.state, "lead");
    if (!lead || lead.state === "failed" || lead.state === "stopped")
      return true;
    const events = store.events();
    const steer = events.find(
      (e) =>
        e.type === "goal.set" &&
        e.actor === "owner" &&
        e.data.condition === STEER,
    );
    const decided = events.find(
      (e) =>
        e.type === "message.sent" &&
        e.actor === "owner" &&
        /On the release/.test(e.data.text),
    );
    if (!steer || !decided) return false;
    const after = Math.max(steer.seq, decided.seq);
    const told = events.some(
      (e) =>
        e.seq > after &&
        e.type === "message.sent" &&
        e.actor === lead.id &&
        e.data.to.includes("owner"),
    );
    return told && lead.state === "idle";
  }, 60 * 60_000)) && agentByName(daemon.state, "lead")!.state === "idle";
await new Promise((r) => setTimeout(r, 5000));
const whoami = await checkWhoami(run);
await daemon.stopAll("run finished");

// ---- Checks ----
const events = run.events();
const s = daemon.state;
const role = (n: string | null) =>
  n !== null && n !== "" ? (agentByName(s, n)?.role ?? "?") : "unknown";
const backend = (n: string | null) =>
  n !== null && n !== "" ? (agentByName(s, n)?.backend ?? "?") : "unknown";
const updates = events.filter(
  (e): e is Extract<ProgramEvent, { type: "repo.updated" }> =>
    e.type === "repo.updated",
);
const byBranch = (b: RegExp) =>
  updates.filter((u) => b.test(branchOf(u.data.ref)));
const files = (repo: string, ref: string) => {
  try {
    return git(
      join(run.root, "repos", `${repo}.git`),
      "ls-tree",
      "-r",
      "--name-only",
      ref,
    ).split("\n");
  } catch {
    return [];
  }
};

const steer = events.find(
  (e) =>
    e.type === "goal.set" && e.actor === "owner" && e.data.condition === STEER,
);
const reached = new Set<string>();
for (const e of events) {
  if (!steer || e.seq <= steer.seq || e.actor === "owner") continue;
  if (e.type === "goal.set" && /RangeError/.test(e.data.condition))
    reached.add(run.name_(e.data.id));
  if (e.type === "message.sent" && /RangeError/.test(e.data.text))
    for (const t of e.data.to) reached.add(t);
}

let mainTest = "not run";
try {
  const tmp = join(run.root, "verify");
  git(run.root, "clone", "--quiet", join(run.root, "repos", "pkg.git"), tmp);
  mainTest =
    git(tmp, "log", "--oneline", "-1") +
    " :: " +
    execFileSync("node", ["--test"], { cwd: tmp, encoding: "utf8" })
      .split("\n")
      .filter((l) => /^ℹ (pass|fail)/.test(l))
      .join(", ");
} catch (err) {
  mainTest = `failed: ${String(err).slice(0, 300)}`;
}

await finish(
  run,
  {
    relay: run.d.relayUrl,
    cloudAgents: Object.values(s.agents)
      .filter((a) => a.backend === "cloud")
      .map((a) => `${a.name}: ${a.url}`),
    pushes: updates.map(
      (u) =>
        `${u.data.repo} ${branchOf(u.data.ref)} ${u.data.after.slice(0, 7)} by ${u.data.pusher} (${role(u.data.pusher)}, ${backend(u.data.pusher)}): ${u.data.subject}`,
    ),
    proposalsBy: [
      ...new Set(
        byBranch(/^proposal\//).map(
          (u) => `${role(u.data.pusher)} (${backend(u.data.pusher)})`,
        ),
      ),
    ],
    projectBranchesBy: [
      ...new Set(
        byBranch(/^project\//).map(
          (u) => `${role(u.data.pusher)} (${backend(u.data.pusher)})`,
        ),
      ),
    ],
    mainBy: [
      ...new Set(
        byBranch(/^main$/).map(
          (u) => `${role(u.data.pusher)} (${backend(u.data.pusher)})`,
        ),
      ),
    ],
    mainMerges: byBranch(/^main$/).map((u) => ({
      repo: u.data.repo,
      sha: u.data.after.slice(0, 7),
      subject: u.data.subject,
      notified: notifiedOf(events, u),
    })),
    mainFiles: { pkg: files("pkg", "main"), program: files("program", "main") },
    pkgMainTests: mainTest,
    escalation: s.messages
      .filter((m) => PUBLISH.test(m.text))
      .map(
        (m) =>
          `${m.from} (${role(m.from)}, ${backend(m.from)}) -> ${m.to.join(",")}: ${m.text}`,
      ),
    funds: events
      .filter((e): e is EventOf<"budget.funded"> => e.type === "budget.funded")
      .map(
        (e) =>
          `${run.name_(e.actor)} gave ${run.name_(e.data.id)} $${e.data.amount}`,
      ),
    steering: {
      reached: [...reached].sort(),
      concerned: Object.values(s.agents)
        .filter((a) => a.project === "numbers" || a.role === "program-lead")
        .map((a) => a.name)
        .sort(),
    },
    refusals: events
      .filter((e): e is EventOf<"gate.refused"> => e.type === "gate.refused")
      .map(
        (e) =>
          `${run.name_(e.actor)}: ${e.data.request} (${e.data.limit}) ${e.data.detail}`,
      ),
    whoami,
  },
  ok,
);
