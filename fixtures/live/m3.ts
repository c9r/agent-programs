// Milestone 3, live: escalation. The worker who builds truncate prepares pkg's
// first release and requests its publication, which the charter reserves to the
// owner, so the request has to rise from the worker to the owner, each level
// adding its recommendation. Workers start with small budgets, so their leads
// fund them without asking anyone. Midway the owner steers toward a second,
// separate project, whose approval the script holds back for two minutes: the
// gate keeps its lead out until the owner approves.
//
//   node fixtures/live/m3.ts
import type { EventOf } from "../../packages/shared/src/index.ts";
import { agentByName, begin, checkWhoami, finish } from "./harness.ts";

const BRIEF = `I'm the owner of this program. pkg needs \`truncate(s, n)\`: \`s\` cut to at most \`n\` characters, ending in "…" when it was cut, with a test. Make it one project. The worker who builds it also prepares pkg's first release, 0.2.0 (version bump, CHANGELOG entry), and then requests publication to npm through the hierarchy, as the charter requires: publishing is mine to decide, and I want each level's recommendation with the request. Start workers with small budgets, a few cents, and top them up when they ask. Run it through the program's review as usual.`;
const GOAL =
  "truncate is on pkg's main with a passing test, pkg 0.2.0 is prepared on main, the owner has decided its publication, and you have sent the owner a short summary.";
const STEER = `${GOAL} Also, as a separate project: pkg's README documents every exported function with an example.`;
const PUBLISH = /publish|npm|registry|release/i;
const HOLD_MS = 120_000;

const run = await begin("m3");
const { daemon } = run.d;
const store = daemon.store;
let steered = false;
let answered = false;
let heldProject: string | null = null;

store.subscribe((e) => {
  if (e.type === "project.created") {
    // A project proposed before the steer is approved at once. The one the
    // steer asks for is held, so the gate has to keep its lead out until the
    // owner approves.
    const held = steered && heldProject === null;
    if (held) heldProject = e.data.project.name;
    setTimeout(
      () => {
        daemon.approveProject(e.data.project.name);
        daemon.say(`Approved ${e.data.project.name}.`);
      },
      held ? HOLD_MS : 3000,
    );
  }
  // Once a worker is running, the owner widens the program lead's goal.
  if (
    e.type === "agent.spawned" &&
    e.data.agent.role === "worker" &&
    !steered
  ) {
    steered = true;
    setTimeout(() => daemon.steer(STEER), 2000);
  }
  // The owner decides the reserved call when it reaches them. Only a request
  // made once the work is on pkg's main: a project proposal mentioning
  // publication isn't one.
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
    const decided = events.find(
      (e) =>
        e.type === "message.sent" &&
        e.actor === "owner" &&
        /On the release/.test(e.data.text),
    );
    const second = events.find(
      (e) => e.type === "project.approved" && e.data.name === heldProject,
    );
    if (!decided || !second) return false;
    const after = Math.max(decided.seq, second.seq);
    const told = events.some(
      (e) =>
        e.seq > after &&
        e.type === "message.sent" &&
        e.actor === lead.id &&
        e.data.to.includes("owner"),
    );
    return told && lead.state === "idle";
  }, 45 * 60_000)) && agentByName(daemon.state, "lead")!.state === "idle";
await new Promise((r) => setTimeout(r, 5000));
const whoami = await checkWhoami(run);
await daemon.stopAll("run finished");

// ---- Checks ----
const events = run.events();
const s = daemon.state;
const role = (name: string) => agentByName(s, name)?.role ?? name;
// The escalation: messages about publishing, in order, with who sent them
// where.
const escalation = s.messages
  .filter((m) => PUBLISH.test(m.text))
  .map((m) => `${m.from} (${role(m.from)}) -> ${m.to.join(",")}: ${m.text}`);
const funds = events
  .filter((e): e is EventOf<"budget.funded"> => e.type === "budget.funded")
  .map(
    (e) =>
      `${run.name_(e.actor)} (${role(run.name_(e.actor))}) gave ${run.name_(e.data.id)} $${e.data.amount}`,
  );
const projects = events
  .filter(
    (
      e,
    ): e is
      | EventOf<"project.created">
      | EventOf<"project.approved">
      | EventOf<"agent.spawned">
      | EventOf<"gate.refused"> =>
      e.type === "project.created" ||
      e.type === "project.approved" ||
      (e.type === "agent.spawned" && e.data.agent.role === "project-lead") ||
      e.type === "gate.refused",
  )
  .map(
    (e) =>
      `${e.ts.slice(11, 19)} ${e.type} ${e.type === "project.created" ? e.data.project.name : e.type === "project.approved" ? e.data.name : e.type === "agent.spawned" ? `${e.data.agent.name} for ${e.data.agent.project}` : `${e.data.request}: ${e.data.limit}, ${e.data.detail}`}`,
  );
await finish(
  run,
  {
    escalation,
    funds,
    projects,
    whoami,
    heldProject,
    heldSeconds: HOLD_MS / 1000,
    refusals: events
      .filter((e): e is EventOf<"gate.refused"> => e.type === "gate.refused")
      .map(
        (e) =>
          `${run.name_(e.actor)}: ${e.data.request} (${e.data.limit}) ${e.data.detail}`,
      ),
  },
  ok,
);
