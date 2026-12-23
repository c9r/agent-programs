// Agents' lifecycles, scripted against a fake backend: pausing at budget and
// waking when funded, resuming and reviving without a second session, and
// nobody left waiting on an agent that failed. Each case is one a review found
// broken.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replacedSession } from "../../packages/mcp/src/index.ts";
import { Daemon, QUIET_MS } from "../../packages/daemon/src/daemon.ts";
import { Store } from "../../packages/daemon/src/store.ts";
import type {
  SessionBackend,
  SessionSpec,
} from "../../packages/daemon/src/backend.ts";
import {
  agentByName,
  headroom,
  replay,
  type Agent,
  type EventOf,
  type ProgramEvent,
  type Settings,
} from "../../packages/shared/src/index.ts";
import { at, list } from "./read.ts";

const SETTINGS: Settings = {
  name: "p",
  budget: 20,
  maxDepth: 3,
  maxLocal: 10,
  maxCloud: 0,
  defaultModel: "opus",
};
/** About $0.08 on Opus. */
const REQUEST = {
  model: "claude-opus-5-5",
  input_tokens: 10_000,
  output_tokens: 1_000,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
};

/** A backend that starts sessions instantly, records what it was asked, and can hold a revive open. */
class Fake implements SessionBackend {
  readonly log: string[] = [];
  n = 0;
  hold: Promise<void> | null = null;
  /** Names whose resumes fail. */
  failResume = new Set<string>();
  daemon!: Daemon;
  async start(spec: SessionSpec): Promise<void> {
    if (spec.resume && this.failResume.has(spec.agent.name))
      throw new Error("no such session");
    this.n++;
    this.log.push(`start ${spec.agent.name}`);
    this.daemon.reporter.session(spec.agent.id, `s${this.n}`, null);
  }
  async stop(a: Agent): Promise<void> {
    this.log.push(`stop ${a.name} ${a.sessionId}`);
  }
  async revive(spec: SessionSpec): Promise<void> {
    await this.hold;
    this.n++;
    this.log.push(`revive ${spec.agent.name}`);
    this.daemon.reporter.session(spec.agent.id, `s${this.n}`, null);
  }
}

function open(
  root: string,
  fake = new Fake(),
): { d: Daemon; store: Store; fake: Fake } {
  const store = new Store(join(root, "daemon.db"));
  const d = new Daemon(store, { local: fake, lead: fake });
  fake.daemon = d;
  return { d, store, fake };
}

async function program(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), "ap-lifecycle-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const o = open(root);
  o.d.createProgram(SETTINGS);
  const lead = await o.d.startLead({ name: "lead", brief: "b", goal: "g" });
  return { ...o, root, lead: lead.id };
}

const to = (d: Daemon, name: string) =>
  d.state.messages.filter((m) => m.to.includes(name)).map((m) => m.text);

void test("a paused agent: its supervisor hears at once, in the log, and funding wakes it", async (t) => {
  const { d, store, root, lead } = await program(t);
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 0.05 });
  const w1 = agentByName(d.state, "w1")!.id;
  d.inbox(w1);
  d.meter(w1, { state: "working" });
  d.meter(w1, { usage: REQUEST });
  assert.ok(
    to(d, "lead").some((m) => /w1 has spent its budget/.test(m)),
    "the lead hears mid-turn, not when the turn ends",
  );
  assert.equal(d.inbox(w1).exhausted, true);
  store.close();

  // A restart between the crossing and the end of the turn loses nothing.
  const again = open(root);
  assert.equal(
    to(again.d, "lead").filter((m) => /w1 has spent its budget/.test(m)).length,
    1,
  );
  again.d.fund(lead, "w1", 1);
  const woke = again.d.inbox(w1);
  assert.equal(woke.exhausted, false);
  assert.ok(
    woke.items.some(
      (i) => i.kind === "message" && /lead funded you/.test(i.text),
    ),
    "funding starts its next turn",
  );
  again.store.close();
});

void test("an agent running low: its supervisor hears once, before it pauses", async (t) => {
  const { d, store, lead } = await program(t);
  // Ten requests leave under a tenth of this, and the eleventh spends it.
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 0.65 });
  const w1 = agentByName(d.state, "w1")!.id;
  d.inbox(w1);
  d.meter(w1, { state: "working" });
  const heard = () =>
    to(d, "lead").filter((m) => /w1 is running low/.test(m)).length;
  for (let i = 0; i < 9; i++) d.meter(w1, { usage: REQUEST });
  assert.equal(heard(), 0);
  assert.equal(d.meter(w1, { usage: REQUEST }).exhausted, false);
  assert.equal(heard(), 1, "while it can still work");
  assert.equal(d.meter(w1, { usage: REQUEST }).exhausted, true);
  assert.equal(heard(), 1);
  store.close();
});

void test("an agent may hand away all of its headroom, but no more", async (t) => {
  const { d, lead } = await program(t);
  d.meter(lead, { usage: REQUEST });
  const room = 20 - d.state.agents[lead]!.spent;
  await assert.rejects(
    d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: room + 1 }),
    /more than your headroom/,
  );
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: room });
  const w1 = Object.values(d.state.agents).find((a) => a.name === "w1")!;
  assert.equal(w1.budget, room);
});

void test("the owner raising the program budget wakes a paused lead", async (t) => {
  const { d, lead } = await program(t);
  d.changeSettings({ budget: 0.05 });
  d.meter(lead, { usage: REQUEST });
  assert.ok(to(d, "owner").some((m) => /lead has spent its budget/.test(m)));
  d.changeSettings({ budget: 20 });
  assert.ok(to(d, "lead").some((m) => /The owner funded you/.test(m)));
});

void test("a resumed session is not taken for a lost one", async (t) => {
  const { d, fake, lead } = await program(t);
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 1 });
  await d.stop(lead, "w1");
  await d.resume(lead, "w1", 0.5);
  // Every session started long ago by the liveness clock.
  await d.reviveQuiet(QUIET_MS, performance.now() - 10 * QUIET_MS);
  assert.ok(
    !fake.log.some((l) => l.startsWith("revive w1")),
    fake.log.join("\n"),
  );
});

void test("a stop that arrives while a session is revived ends the new session too", async (t) => {
  const { d, fake, lead } = await program(t);
  d.setState(lead, "idle");
  let release!: () => void;
  fake.hold = new Promise((r) => (release = r));
  const reviving = d.reviveQuiet(0, performance.now() - 1);
  await new Promise((r) => setImmediate(r));
  await d.stopAll("the owner stopped the program");
  release();
  await reviving;
  const last = d.state.agents[lead]!.sessionId;
  assert.notEqual(last, "s1", "the lead was revived");
  assert.equal(d.state.agents[lead]!.state, "stopped");
  assert.ok(
    fake.log.includes(`stop lead ${last}`),
    `the revived session ${last} was stopped:\n${fake.log.join("\n")}`,
  );
});

void test("a replaced session holds no credential to take its agent's messages", async (t) => {
  const { d, store, lead } = await program(t);
  const old = store.tokenFor(lead)!;
  d.setState(lead, "idle");
  await d.reviveQuiet(0, performance.now() - 1);
  assert.ok(d.state.agents[lead]!.sessionId !== "s1", "the lead was revived");
  assert.equal(store.agentForToken(old)?.current, false);
  assert.equal(store.agentForToken(store.tokenFor(lead)!)?.current, true);
  d.say("hello");
  const replaced = replacedSession(d);
  assert.deepEqual(replaced.inbox(lead), {
    items: [],
    exhausted: true,
    goal: null,
  });
  assert.throws(() => replaced.send(lead, ["owner"], "x"), /replaced/);
  assert.ok(
    d.inbox(lead).items.some((i) => i.kind === "message" && i.text === "hello"),
    "the current session still gets it",
  );
});

void test("a project has one live lead, and a resumed one takes up its remainder", async (t) => {
  const { d, lead } = await program(t);
  d.project(lead, "p1", 5, "x");
  d.approveProject("p1");
  await d.spawn(lead, { name: "pl1", brief: "b", goal: "g", project: "p1" });
  await d.stop(lead, "pl1");
  await d.spawn(lead, { name: "pl2", brief: "b", goal: "g", project: "p1" });
  await assert.rejects(d.resume(lead, "pl1"), /already has a live lead, pl2/);
  await d.stop(lead, "pl2");
  const before = d.state.agents[lead]!.delegated;
  await d.resume(lead, "pl1");
  assert.equal(
    d.state.agents[lead]!.delegated,
    before,
    "the program lead's own headroom is untouched",
  );
  assert.ok(
    Math.abs(agentByName(d.state, "pl1")!.budget - 5) < 1e-9,
    "pl1 holds the whole project again",
  );
});

void test("an ended agent started again under its name is the same agent, with its spending and its earlier sessions", async (t) => {
  const { d, store, lead } = await program(t);
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 1 });
  const first = agentByName(d.state, "w1")!;
  d.meter(first.id, { usage: REQUEST });
  await assert.rejects(
    d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 1 }),
    /taken/,
  );
  await d.stop(lead, "w1");
  const had = agentByName(d.state, "w1")!;
  const { spent } = had;
  const reserved = agentByName(d.state, "lead")!.delegated;
  await d.spawn(lead, { name: "w1", brief: "b2", goal: "g2", budget: 2 });
  const again = agentByName(d.state, "w1")!;
  assert.equal(again.id, first.id);
  assert.equal(again.brief, "b2");
  assert.equal(again.spent, spent);
  assert.notEqual(again.sessionId, first.sessionId);
  assert.ok(Math.abs(headroom(again) - 2) < 1e-9);
  assert.ok(
    Math.abs(agentByName(d.state, "lead")!.delegated - reserved - 2) < 1e-9,
  );
  assert.equal(
    Object.values(d.state.agents).filter((a) => a.name === "w1").length,
    1,
  );
  assert.deepEqual(replay(store.events()).agents[first.id], again);
  // A worker's spending was its supervisor's, so it can't come back as a
  // project's lead.
  await d.stop(lead, "w1");
  await assert.rejects(
    d.spawn(lead, { name: "w1", brief: "b", goal: "g", project: "p1" }),
    /was a worker/,
  );
});

void test("an agent that fails to resume after a restart: its supervisor hears, and messages wait for it", async (t) => {
  const { d, store, root, lead } = await program(t);
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 1 });
  store.close();

  const fake = new Fake();
  fake.failResume.add("w1");
  const again = open(root, fake);
  await again.d.resumeAll();
  assert.equal(agentByName(again.d.state, "w1")!.state, "failed");
  assert.ok(to(again.d, "lead").some((m) => /w1 failed to resume/.test(m)));
  assert.match(
    again.d.send(lead, ["w1"], "while you were down"),
    /gets it if resumed/,
  );

  fake.failResume.clear();
  await again.d.resume(lead, "w1");
  const w1 = agentByName(again.d.state, "w1")!.id;
  assert.ok(
    again.d
      .inbox(w1)
      .items.some(
        (i) => i.kind === "message" && i.text === "while you were down",
      ),
  );
  again.store.close();
});

/** The last event of a type in the log. */
function last<T extends ProgramEvent["type"]>(
  store: Store,
  type: T,
): EventOf<T> {
  return store
    .events()
    .filter((e): e is EventOf<T> => e.type === type)
    .at(-1)!;
}

/** An agent's budget as the state has it now, rounded as the log records one. */
function budgetOf(d: Daemon, name: string) {
  const a = agentByName(d.state, name)!;
  // `+ 0`: a hair under nothing rounds to -0, which deepEqual tells from 0.
  const r = (n: number) => Math.round(n * 10000) / 10000 + 0;
  return {
    budget: r(a.budget),
    spent: r(a.spent),
    delegated: r(a.delegated),
    headroom: r(headroom(a)),
  };
}

void test("each pause, fund, stop and resume records the budgets it left: the agent's, its supervisor's and its project's", async (t) => {
  const { d, store, lead } = await program(t);
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 0.05 });
  const w1 = agentByName(d.state, "w1")!.id;

  // Spending it all pauses it.
  d.meter(w1, { usage: REQUEST });
  const paused = last(store, "budget.exhausted").data.budgets!;
  assert.deepEqual(paused.agent, budgetOf(d, "w1"));
  assert.ok(paused.agent.headroom <= 0);
  assert.deepEqual(paused.supervisor, { name: "lead", ...budgetOf(d, "lead") });

  // A grant: the agent's headroom grows by it, and its funder's shrinks.
  const before = budgetOf(d, "lead");
  d.fund(lead, "w1", 1);
  const funded = last(store, "budget.funded").data.budgets!;
  assert.deepEqual(funded.agent, budgetOf(d, "w1"));
  assert.deepEqual(funded.supervisor, { name: "lead", ...budgetOf(d, "lead") });
  assert.ok(
    Math.abs(funded.supervisor.headroom - (before.headroom - 1)) < 1e-4,
  );

  // Taking some back: it returns to the funder, down to what's been spent.
  d.fund(lead, "w1", -0.4);
  const taken = last(store, "budget.funded").data.budgets!;
  assert.ok(taken.supervisor);
  assert.ok(
    Math.abs(taken.agent.headroom - (funded.agent.headroom - 0.4)) < 1e-4,
  );
  assert.ok(
    Math.abs(taken.supervisor.headroom - (funded.supervisor.headroom + 0.4)) <
      1e-4,
  );
  assert.throws(() => d.fund(lead, "w1", -1), /the most you can take back/);
  assert.deepEqual(budgetOf(d, "w1"), taken.agent, "a refusal changes nothing");

  // A stop returns what it hadn't spent to its supervisor.
  await d.stop(lead, "w1");
  const stopped = last(store, "agent.stopped").data.budgets!;
  assert.deepEqual(stopped.agent, budgetOf(d, "w1"));
  assert.equal(stopped.agent.headroom, 0, "it keeps only what it spent");
  assert.deepEqual(stopped.supervisor, {
    name: "lead",
    ...budgetOf(d, "lead"),
  });

  // Resuming it: what it resumed with, then the grant that came with it.
  await d.resume(lead, "w1", 0.5);
  const resumed = store
    .events()
    .filter((e) => e.type === "agent.resumed" || e.type === "budget.funded")
    .slice(-2);
  assert.deepEqual(
    resumed.map((e) => e.type),
    ["agent.resumed", "budget.funded"],
  );
  const [back, granted] = resumed;
  assert.ok(back?.type === "agent.resumed");
  assert.ok(granted?.type === "budget.funded");
  assert.equal(back.data.budgets!.agent.headroom, 0);
  assert.equal(granted.data.budgets!.agent.headroom, 0.5);

  // A project lead's remainder goes back to its project when it stops, and a
  // resumed lead takes it up again.
  d.project(lead, "p1", 5, "x");
  d.approveProject("p1");
  await d.spawn(lead, { name: "pl1", brief: "b", goal: "g", project: "p1" });
  await d.stop(lead, "pl1");
  assert.deepEqual(last(store, "agent.stopped").data.budgets!.project, {
    name: "p1",
    budget: 5,
    unallocated: 5,
  });
  await d.resume(lead, "pl1");
  const fromProject = last(store, "budget.funded");
  assert.equal(fromProject.data.fromProject, true);
  assert.deepEqual(fromProject.data.budgets!.project, {
    name: "p1",
    budget: 5,
    unallocated: 0,
  });
  assert.deepEqual(fromProject.data.budgets!.agent, budgetOf(d, "pl1"));

  // The program lead answers to the owner, so its budgets name no supervisor.
  await d.stopAll("done");
  const leadStopped = last(store, "agent.stopped");
  assert.equal(leadStopped.data.id, lead);
  assert.equal(leadStopped.data.budgets!.supervisor, undefined);
  assert.deepEqual(leadStopped.data.budgets!.agent, budgetOf(d, "lead"));
});

void test("the state says when each agent last acted, and its supervisor's status shows it", async (t) => {
  const { d, store, lead } = await program(t);
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 1 });
  const w1 = agentByName(d.state, "w1")!.id;
  assert.equal(
    d.state.agents[w1]!.lastActed,
    undefined,
    "it has done nothing yet",
  );
  d.meter(w1, { usage: REQUEST });
  const metered = last(store, "usage.metered");
  assert.equal(d.state.agents[w1]!.lastActed, metered.ts);
  // What the platform and its supervisor do to it aren't its acts.
  d.setState(w1, "idle");
  d.fund(lead, "w1", 0.5);
  assert.equal(d.state.agents[w1]!.lastActed, metered.ts);
  const status = d.status(lead);
  assert.equal(
    at(
      list(at(status, "reports")).find((r) => at(r, "name") === "w1"),
      "lastActed",
    ),
    metered.ts,
  );
  // The log folds to the same, so the UI's state has it too.
  assert.equal(replay(store.events()).agents[w1]!.lastActed, metered.ts);
});

void test("reports a stopped lead handed up go back to it with reassign", async (t) => {
  const { d, lead } = await program(t);
  await d.spawn(lead, { name: "pl", brief: "b", goal: "g", budget: 2 });
  const pl = agentByName(d.state, "pl")!.id;
  await d.spawn(pl, { name: "w1", brief: "b", goal: "g", budget: 0.5 });
  await d.stop(lead, "pl");
  assert.equal(agentByName(d.state, "w1")!.supervisor, lead);
  await d.resume(lead, "pl");
  assert.equal(
    agentByName(d.state, "w1")!.supervisor,
    lead,
    "resuming leaves them where they went",
  );
  assert.equal(await d.reassign(lead, "w1", "pl"), "w1 reports to pl now.");
  assert.equal(agentByName(d.state, "w1")!.supervisor, pl);
  assert.ok(to(d, "pl").some((m) => /handed you w1/.test(m)));
  assert.ok(to(d, "w1").some((m) => /you report to pl now/.test(m)));
  await assert.rejects(
    d.reassign(lead, "w1", "pl"),
    /isn't your report|not your report|direct report/i,
  );
  await assert.rejects(d.reassign(lead, "pl", "pl"), /cannot report to itself/);
});

void test("stopping a lead hands up its stopped reports too, and the owner can hand any agent to a live one", async (t) => {
  const { d, lead } = await program(t);
  await d.spawn(lead, { name: "pl", brief: "b", goal: "g", budget: 2 });
  const pl = agentByName(d.state, "pl")!.id;
  await d.spawn(pl, { name: "w1", brief: "b", goal: "g", budget: 0.5 });
  await d.stop(pl, "w1");
  await d.stop(lead, "pl");
  assert.equal(
    agentByName(d.state, "w1")!.supervisor,
    lead,
    "a stopped report goes up with the live ones",
  );
  // The owner hands an agent to any live one, and never to a stopped one.
  await d.spawn(lead, { name: "pl2", brief: "b", goal: "g", budget: 2 });
  assert.throws(() => d.ownerReassign("w1", "pl"), /only to a live one/);
  assert.equal(d.ownerReassign("w1", "pl2"), "w1 reports to pl2 now.");
  assert.equal(
    agentByName(d.state, "w1")!.supervisor,
    agentByName(d.state, "pl2")!.id,
  );
  assert.ok(to(d, "pl2").some((m) => /owner handed you w1/.test(m)));
});

void test("an agent that carries on elsewhere: whoever writes to it here is told where, until it's resumed", async (t) => {
  const { d, store, root, lead } = await program(t);
  await d.spawn(lead, { name: "w1", brief: "b", goal: "g", budget: 1 });
  await d.spawn(lead, { name: "w2", brief: "b", goal: "g", budget: 1 });
  const at = "acme/w1 on githost";
  assert.match(
    await d.stop(lead, "w1", at),
    /Stopped w1\..*acme\/w1 on githost/,
  );
  const sent = d.send(lead, ["w1", "w2"], "hello");
  assert.match(sent, /w1 has moved .*write to acme\/w1 on githost/);
  assert.doesNotMatch(sent, /not running/, "said once, with the address");
  assert.deepEqual(to(d, "w2").filter((m) => m === "hello").length, 1);
  store.close();

  const again = open(root);
  assert.match(again.d.send(lead, ["w1"], "again"), /write to acme\/w1/);
  await again.d.resume(lead, "w1", 1);
  assert.equal(again.d.send(lead, ["w1"], "back"), "Sent.");
  // Stopped first and moved later: the address can still be given.
  await again.d.stop(lead, "w1");
  assert.match(again.d.send(lead, ["w1"], "gone"), /not running/);
  assert.match(await again.d.stop(lead, "w1", at), /stopped already/);
  assert.match(again.d.send(lead, ["w1"], "moved"), /write to acme\/w1/);
  again.store.close();
});

void test("an agent's account on the program's githost stops and starts with it, in order, and is asked again when the githost didn't answer", async (t) => {
  const { d, store, root, lead } = await program(t);
  const asked: string[] = [];
  let down = false;
  let held: Promise<void> | null = null;
  mkdirSync(join(root, "agents"));
  const follow = (x: Daemon): void => {
    x.folders = {
      agents: join(root, "agents"),
      repos: join(root, "repos"),
      deliverables: () => [],
      hasHome: (name) => name !== "w2",
      tellHome: async (name, state) => {
        await held;
        if (down) throw new Error("no answer");
        asked.push(`${name} ${state}`);
      },
    };
    x.processes = {
      list: async () => ({ all: new Map(), byAgent: new Map() }),
      withFiles: async () => ({ all: new Map(), byAgent: new Map() }),
      kill: async () => {},
    };
  };
  follow(d);
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
  for (const name of ["w1", "w2", "w3"])
    await d.spawn(lead, { name, brief: "b", goal: "g", budget: 1 });

  // Resumed while the githost is still hearing of the stop: the stop is never
  // the last word, and the session starts once its account is at work.
  let release = (): void => {};
  held = new Promise((r) => (release = r));
  await d.stop(lead, "w1");
  const resumed = d.resume(lead, "w1", 1);
  release();
  await resumed;
  held = null;
  assert.equal(asked.at(-1), "w1 working");
  assert.equal(agentByName(d.state, "w1")!.homeDue, undefined);

  // One with no account there is left alone, and a retired one's is stopped.
  asked.length = 0;
  await d.stop(lead, "w2");
  await d.retire(lead, "w3");
  await settle();
  assert.deepEqual(asked, ["w3 stopped"]);

  // A githost that doesn't answer holds up no stop, and hears of it later.
  asked.length = 0;
  down = true;
  await d.stop(lead, "w1");
  await settle();
  assert.equal(agentByName(d.state, "w1")!.state, "stopped");
  assert.equal(agentByName(d.state, "w1")!.homeDue, "stopped");
  store.close();
  const again = open(root);
  follow(again.d);
  down = false;
  await again.d.sweepProcesses(0);
  await settle();
  assert.deepEqual(asked, ["w1 stopped"]);
  await again.d.sweepProcesses(0);
  await settle();
  assert.deepEqual(asked, ["w1 stopped"], "and only once");

  // One that ended before the platform told the githost anything is told of too.
  asked.length = 0;
  again.d.folders = null;
  await again.d.spawn(lead, { name: "w4", brief: "b", goal: "g", budget: 1 });
  await again.d.stop(lead, "w4");
  follow(again.d);
  await again.d.sweepProcesses(0);
  await settle();
  assert.deepEqual(asked, ["w4 stopped"]);
  again.store.close();
});
