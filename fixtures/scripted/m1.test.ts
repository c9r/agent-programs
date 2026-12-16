// Milestone 1, scripted: the hierarchy, the gate and steering, with scripts in
// place of models, through the real daemon, MCP server and event log.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDaemon, type Script } from "../../packages/daemon/src/index.ts";
import {
  agentByName,
  headroom,
  replay,
  type Agent,
  type EventOf,
  type ProgramEvent,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { checkWhoami } from "../live/harness.ts";
import { at, goalCondition, json, list, messageText, strings } from "./read.ts";

const from = (name: string) => (i: { kind: string; from: string }) =>
  i.kind === "message" && i.from === name;
const goal = (i: { kind: string }) => i.kind === "goal";

const scripts: Record<string, Script> = {
  async lead(ctx) {
    const me: unknown = (await ctx.call("whoami")).json();
    assert.equal(at(me, "supervisor"), "owner");
    assert.deepEqual(at(me, "reports"), []);
    await ctx.receive(goal);

    // A project lead can't start before the owner approves its project.
    assert.match(
      (
        await ctx.call("project", {
          name: "core",
          budget: 6,
          purpose: "Grow pkg",
        })
      ).text,
      /Proposed core/,
    );
    const early = await ctx.call("spawn", {
      name: "core-lead",
      project: "core",
      brief: "b",
      goal: "g",
    });
    assert.ok(early.isError);
    assert.match(early.text, /project/);
    // Only the program lead proposes projects, and never past the program's
    // headroom.
    assert.match(
      (await ctx.call("project", { name: "huge", budget: 1000, purpose: "x" }))
        .text,
      /budget/,
    );

    // The owner says it approved.
    assert.equal(
      messageText(
        await ctx.receive((i) => i.kind === "message" && i.from === "owner"),
      ),
      "Approved core.",
    );
    assert.match(
      (
        await ctx.call("spawn", {
          name: "core-lead",
          project: "core",
          brief: "You lead core. Report to lead.",
          goal: "two workers reported",
        })
      ).text,
      /Started core-lead \(project-lead/,
    );

    const done = await ctx.receive(from("core-lead"));
    assert.match(messageText(done), /both workers reported/);
    assert.deepEqual(
      list(at((await ctx.call("whoami")).json(), "reports")).map((r) =>
        at(r, "name"),
      ),
      ["core-lead"],
    );

    // The owner steers; the lead passes it to the one report it concerns.
    const steer = await ctx.receive(goal);
    await ctx.call("goal", {
      name: "core-lead",
      condition: `${goalCondition(steer)} (from lead)`,
    });
    await ctx.receive(from("core-lead"));

    assert.match(
      (await ctx.call("stop", { name: "core-lead" })).text,
      /Stopped core-lead/,
    );
    await ctx.call("send", {
      to: ["owner"],
      text: "Done: core added two functions.",
    });
  },

  async "core-lead"(ctx) {
    const me: unknown = (await ctx.call("whoami")).json();
    assert.equal(at(me, "supervisor"), "lead");
    assert.equal(at(me, "project"), "core");
    assert.equal(at(me, "budget", "total"), 6);
    await ctx.receive(goal);

    assert.match(
      (
        await ctx.call("spawn", {
          name: "w-big",
          brief: "b",
          goal: "g",
          budget: 50,
        })
      ).text,
      /Refused \(budget\)/,
    );
    for (const w of ["w1", "w2"]) {
      assert.match(
        (
          await ctx.call("spawn", {
            name: w,
            brief: `Add a function. Report to core-lead.`,
            goal: "reported",
            budget: 1,
          })
        ).text,
        /Started/,
      );
    }
    assert.match(
      (
        await ctx.call("spawn", {
          name: "w1",
          brief: "b",
          goal: "g",
          budget: 1,
        })
      ).text,
      /name/,
    );
    await ctx.receive(from("w1"));
    await ctx.receive(from("w2"));
    const after: unknown = (await ctx.call("whoami")).json();
    assert.deepEqual(
      strings(list(at(after, "reports")).map((r) => at(r, "name"))).sort(),
      ["w1", "w2"],
    );
    assert.equal(at(after, "budget", "delegated"), 2);
    // A lead may give a worker more of its own budget without asking anyone.
    assert.match(
      (await ctx.call("fund", { name: "w1", amount: 0.5 })).text,
      /budget of 1.5/,
    );
    await ctx.call("send", {
      to: ["lead"],
      text: "core: both workers reported; see pkg@abc1234.",
    });

    const steer = await ctx.receive(goal);
    assert.match(goalCondition(steer), /from lead/);
    await ctx.call("goal", { name: "w1", condition: goalCondition(steer) });
    await ctx.receive(from("w1"));
    await ctx.call("send", { to: ["lead"], text: "core: steered w1." });
    await ctx.call("stop", { name: "w2" });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },

  async w1(ctx) {
    const me: unknown = (await ctx.call("whoami")).json();
    assert.equal(at(me, "supervisor"), "core-lead");
    assert.equal(at(me, "project"), "core");
    // Workers sit at the depth limit, and may only manage their own reports.
    assert.match(
      (
        await ctx.call("spawn", {
          name: "w1-sub",
          brief: "b",
          goal: "g",
          budget: 0.1,
        })
      ).text,
      /Refused \(depth\)/,
    );
    assert.match(
      (await ctx.call("stop", { name: "w2" })).text,
      /not one of your direct reports/,
    );
    await ctx.call("meter", {
      usage: {
        model: "claude-haiku-5-5",
        input_tokens: 1000,
        output_tokens: 1000,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    });
    await ctx.receive(goal);
    await ctx.call("send", {
      to: ["core-lead"],
      text: "w1: added slugify at pkg@1111111.",
    });
    await ctx.receive(goal); // the steered goal
    await ctx.call("send", { to: ["core-lead"], text: "w1: steered." });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },

  async w2(ctx) {
    const me: unknown = (await ctx.call("whoami")).json();
    assert.equal(at(me, "supervisor"), "core-lead");
    // Its peers are the others its supervisor leads, and nobody further off.
    assert.deepEqual(
      list(at(me, "peers")).map((p) => at(p, "name")),
      ["w1"],
    );
    await ctx.receive(goal);
    await ctx.call("send", {
      to: ["core-lead"],
      text: "w2: added clamp at pkg@2222222.",
    });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },
};

// Long, because githost's agents can keep this machine busy: a limit here catches
// a step that never comes, and isn't a measure of speed.
async function waitFor(fn: () => boolean, ms = 120_000): Promise<void> {
  const end = Date.now() + ms;
  for (;;) {
    if (fn()) return;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}

void test("milestone 1: hierarchy, gate, steering", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-m1-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: (a: Agent) => scripts[a.name] });
  const owner = (path: string, body?: unknown) =>
    fetch(`${d.ownerUrl}/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${d.ownerToken}`,
        "content-type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }).then(async (r) => ({ status: r.status, json: await json(r) }));

  const until = (fn: () => boolean, ms?: number) =>
    waitFor(fn, ms).catch((err: unknown) => {
      const tail = d.daemon.store
        .events()
        .slice(-8)
        .map(
          (e) => `${e.seq} ${e.type} ${JSON.stringify(e.data).slice(0, 160)}`,
        );
      throw new Error(
        `${err instanceof Error ? err.message : String(err)}\nscript errors: ${d.scripted!.errors.map((e) => `${e.agent}: ${String(e.error)}`).join("; ")}\nlast events:\n${tail.join("\n")}`,
      );
    });
  try {
    assert.equal((await fetch(`${d.ownerUrl}/api/state`)).status, 401);
    assert.equal(
      (await owner("/program", { settings: FIXTURE_SETTINGS })).status,
      200,
    );
    assert.equal(
      (
        await owner("/lead", {
          name: "lead",
          brief: "Run the program.",
          goal: "pkg has two new functions",
        })
      ).status,
      200,
    );

    const s = d.daemon.state;
    // Approve only after the lead's early spawn has been refused.
    await until(() =>
      d.daemon.store
        .events()
        .some((e) => e.type === "gate.refused" && e.data.limit === "project"),
    );
    assert.equal((await owner("/projects/core/approve", {})).status, 200);
    await owner("/lead/say", { text: "Approved core." });

    await until(
      () =>
        agentByName(s, "w1") !== undefined &&
        agentByName(s, "w2") !== undefined &&
        s.messages.some((m) => m.from === "core-lead" && m.to.includes("lead")),
    );
    await owner("/lead/goal", {
      condition: "pkg has two new functions, each documented",
    });
    await until(() => s.messages.some((m) => m.to.includes("owner")), 120_000);
    await until(() => agentByName(s, "w2")!.state === "stopped");

    assert.deepEqual(d.scripted!.errors, []);
    const lead = agentByName(s, "lead")!,
      pl = agentByName(s, "core-lead")!,
      w1 = agentByName(s, "w1")!;

    // The org chart: core-lead stopped, so its live worker moved up to the
    // lead.
    assert.equal(pl.state, "stopped");
    assert.equal(w1.supervisor, lead.id);
    assert.equal(w1.depth, 2);

    // Budgets: the worker's spend was metered and priced. The project keeps
    // what its stopped lead didn't use; the worker that moved up took its 1.5
    // with it, so the lead's commitment is unchanged.
    assert.ok(Math.abs(w1.spent - 0.0006) < 1e-9);
    assert.equal(w1.budget, 1.5);
    assert.equal(s.projects.core!.budget, 4.5);
    assert.equal(lead.delegated, 4.5 + 1.5);
    assert.equal(headroom(lead), 20 - 6);

    // The event log replays to the same state, and records every refusal with
    // its limit.
    const events = await owner("/events");
    // The body is the daemon's own log serialized: the type system can't
    // follow it through JSON, and replaying it to the live state below is
    // the check that it is a log of ProgramEvents.
    const logged = list(events.json, "the event log") as ProgramEvent[];
    const replayed = replay(logged);
    assert.deepEqual(replayed.agents, s.agents);
    const refused = logged
      .filter((e): e is EventOf<"gate.refused"> => e.type === "gate.refused")
      .map((e) => e.data.limit);
    assert.deepEqual(
      refused.sort(),
      ["authority", "budget", "budget", "depth", "name", "project"].sort(),
    );

    // Steering reached exactly the agents it concerned: lead, core-lead, w1,
    // never w2.
    const goals = logged.filter(
      (e): e is EventOf<"goal.set"> =>
        e.type === "goal.set" && /documented/.test(e.data.condition),
    );
    assert.deepEqual(
      goals.map((e) => s.agents[e.data.id]!.name),
      ["lead", "core-lead", "w1"],
    );

    // Every message went only where it was sent.
    for (const m of s.messages)
      assert.ok(m.to.length === 1, `${m.id} went to ${m.to.join(",")}`);

    // Every agent's whoami, asked with its own token, matches the hierarchy
    // the raw event log records: who spawned whom, and who was moved.
    assert.deepEqual(
      await checkWhoami({
        name: "m1",
        root,
        d,
        t0: Date.now(),
        name_: (id) => s.agents[id]?.name ?? id,
        events: () => d.daemon.store.events(),
        until: (fn, ms) => waitFor(fn, ms).then(() => true),
      }),
      { allCorrect: true, wrong: [] },
    );
  } finally {
    await owner("/stop", {});
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("the gate refuses past the concurrency limit, and admits again once a session stops", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-m1c-"));
  createFixture(root);
  const idle: Script = async (ctx) => {
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  };
  const lead: Script = async (ctx) => {
    assert.match(
      (
        await ctx.call("spawn", {
          name: "wa",
          brief: "b",
          goal: "g",
          budget: 1,
        })
      ).text,
      /Started wa/,
    );
    assert.match(
      (
        await ctx.call("spawn", {
          name: "wb",
          brief: "b",
          goal: "g",
          budget: 1,
        })
      ).text,
      /Refused \(concurrency\)/,
    );
    await ctx.call("stop", { name: "wa" });
    assert.match(
      (
        await ctx.call("spawn", {
          name: "wb",
          brief: "b",
          goal: "g",
          budget: 1,
        })
      ).text,
      /Started wb/,
    );
    await ctx.call("send", { to: ["owner"], text: "done" });
  };
  const d = await startDaemon({
    root,
    scripts: (a: Agent) => (a.name === "lead" ? lead : idle),
  });
  try {
    d.daemon.createProgram({ ...FIXTURE_SETTINGS, maxLocal: 2 });
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    await waitFor(
      () =>
        d.daemon.state.messages.some((m) => m.to.includes("owner")) ||
        d.scripted!.errors.length > 0,
    );
    assert.deepEqual(d.scripted!.errors, []);
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});
