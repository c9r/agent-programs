// Milestone 3, scripted: a reserved call rises from a worker to the owner, one
// message per level, each adding its recommendation; the owner's answer comes
// back down. A lead funds a worker from its own budget without asking anyone. A
// second project's lead is refused until the owner approves the project.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  startDaemon,
  type Script,
  type ScriptContext,
} from "../../packages/daemon/src/index.ts";
import {
  LIVE,
  agentByName,
  type Agent,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, messageText } from "./read.ts";

/** The next message, as the session reads it. */
async function next(ctx: ScriptContext): Promise<{ text: string }> {
  const i = await ctx.receive((i) => i.kind === "message");
  return { text: `Message from ${i.from}:\n\n${messageText(i)}` };
}

const scripts: Record<string, Script> = {
  async lead(ctx) {
    await ctx.call("project", { name: "core", budget: 4, purpose: "truncate" });
    await next(ctx); // the owner approves
    await ctx.call("spawn", {
      name: "core-lead",
      project: "core",
      brief: "b",
      goal: "g",
    });
    // A second project: its lead waits on the owner's approval, whatever the
    // lead tries.
    await ctx.call("project", { name: "docs", budget: 2, purpose: "README" });
    assert.match(
      (
        await ctx.call("spawn", {
          name: "docs-lead",
          project: "docs",
          brief: "b",
          goal: "g",
        })
      ).text,
      /hasn't approved docs/,
    );
    const up = await next(ctx);
    assert.match(
      up.text,
      /core-lead:[\s\S]*w1 recommends[\s\S]*core-lead recommends/,
    );
    await ctx.call("send", {
      to: ["owner"],
      text: `Decision needed (reserved): publish pkg 0.2.0? ${up.text.split("\n").slice(2).join(" ")} lead recommends: publish after a smoke install.`,
    });
    const decision = await next(ctx);
    assert.match(decision.text, /Message from owner:\n\nNot yet/);
    await ctx.call("send", {
      to: ["core-lead"],
      text: "Owner: not yet. Keep 0.2.0 prepared on main.",
    });
    const approval = await next(ctx); // the owner approves docs
    assert.match(approval.text, /Approved docs/);
    assert.match(
      (
        await ctx.call("spawn", {
          name: "docs-lead",
          project: "docs",
          brief: "b",
          goal: "g",
        })
      ).text,
      /Started docs-lead/,
    );
  },
  async "core-lead"(ctx) {
    await ctx.call("spawn", {
      name: "w1",
      brief: "b",
      goal: "g",
      budget: 0.05,
    });
    const ask = await next(ctx);
    assert.match(ask.text, /more budget/);
    // Within its authority: a lead funds its own worker and tells no one above.
    assert.match(
      (await ctx.call("fund", { name: "w1", amount: 0.2 })).text,
      /budget of 0.25/,
    );
    await ctx.call("send", { to: ["w1"], text: "Funded." });
    const need = await next(ctx);
    assert.match(need.text, /publish/);
    await ctx.call("send", {
      to: ["lead"],
      text: `${need.text.replace(/^Message from w1:\n\n/, "")} core-lead recommends: publish; the tests pass on main.`,
    });
    const back = await next(ctx);
    await ctx.call("send", { to: ["w1"], text: back.text });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },
  async w1(ctx) {
    await ctx.call("send", {
      to: ["core-lead"],
      text: "I need more budget for the release prep.",
    });
    await next(ctx);
    await ctx.call("send", {
      to: ["core-lead"],
      text: "Publishing pkg 0.2.0 is reserved to the owner. w1 recommends: publish; CHANGELOG and version are ready.",
    });
    await next(ctx);
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },
  async "docs-lead"(ctx) {
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },
};

void test("milestone 3: escalation, funding, and project approval", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-m3-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: (a: Agent) => scripts[a.name] });
  const s = d.daemon.state;
  const until = async (fn: () => boolean) => {
    const end = Date.now() + 15_000;
    while (!fn()) {
      if (Date.now() > end || d.scripted!.errors.length)
        throw new Error(
          `stuck; script errors: ${d.scripted!.errors.map((e) => `${e.agent}: ${String(e.error)}`).join("; ")}`,
        );
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    await until(() => s.projects.core !== undefined);
    d.daemon.approveProject("core");
    d.daemon.say("Approved core.");
    await until(() => s.messages.some((m) => m.to.includes("owner")));
    const ask = s.messages.find((m) => m.to.includes("owner"))!;
    // What reaches the owner is a decision to make, with each level's
    // recommendation.
    for (const level of [
      "w1 recommends",
      "core-lead recommends",
      "lead recommends",
    ])
      assert.match(ask.text, new RegExp(level));
    d.daemon.say("Not yet.");
    await until(() =>
      s.messages.some(
        (m) =>
          m.from === "core-lead" &&
          m.to.includes("w1") &&
          /not yet/i.test(m.text),
      ),
    );
    d.daemon.approveProject("docs");
    d.daemon.say("Approved docs.");
    await until(() => agentByName(s, "docs-lead") !== undefined);
    assert.deepEqual(d.scripted!.errors, []);

    const events = d.daemon.store.events();
    // The funding stayed between core-lead and w1: nothing about budget went to
    // the lead or the owner.
    assert.equal(events.filter((e) => e.type === "budget.funded").length, 1);
    assert.ok(
      !s.messages.some(
        (m) =>
          /budget/.test(m.text) &&
          (m.to.includes("lead") || m.to.includes("owner")),
      ),
    );
    assert.equal(agentByName(s, "w1")!.budget, 0.25);
    // The second project's lead was refused before approval and admitted after.
    const refused = events.find(
      (e) => e.type === "gate.refused" && e.data.limit === "project",
    )!;
    const approved = events.find(
      (e) => e.type === "project.approved" && e.data.name === "docs",
    )!;
    const admitted = events.find(
      (e) => e.type === "agent.spawned" && e.data.agent.name === "docs-lead",
    )!;
    assert.ok(refused.seq < approved.seq && approved.seq < admitted.seq);
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("an agent whose turn spends its budget is paused, its supervisor told, and funding lets it carry on", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-m3b-"));
  createFixture(root);
  const big = {
    model: "claude-opus-5-5",
    input_tokens: 10_000,
    output_tokens: 1_000,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  };
  const lead: Script = async (ctx) => {
    await ctx.call("spawn", {
      name: "w1",
      brief: "b",
      goal: "g",
      budget: 0.02,
    });
    const notice = await next(ctx);
    assert.match(
      notice.text,
      /Message from platform:\n\nw1 has spent its budget \(\$0\.06 of \$0\.02\) and is paused/,
    );
    assert.match(
      (await ctx.call("fund", { name: "w1", amount: 0.5 })).text,
      /budget of 0.52/,
    );
    await ctx.call("send", { to: ["w1"], text: "Funded." });
    assert.match((await next(ctx)).text, /Message from w1:\n\ncarrying on/);
    await ctx.call("send", { to: ["owner"], text: "done" });
  };
  const w1: Script = async (ctx) => {
    // One model request costing $0.06 against a $0.02 budget; the turn then
    // ends.
    await ctx.call("meter", { usage: big });
    assert.equal(at((await ctx.call("inbox")).json(), "exhausted"), true);
    // Its turn ends, as the mod reports one.
    await ctx.call("meter", { state: "idle" });
    // Paused, not gone: once funded, it carries on.
    await ctx.receive((i) => i.kind === "message" && i.from === "lead");
    assert.equal(at((await ctx.call("inbox")).json(), "exhausted"), false);
    await ctx.call("send", { to: ["lead"], text: "carrying on" });
  };
  const d = await startDaemon({
    root,
    scripts: (a: Agent) => (a.name === "lead" ? lead : w1),
  });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const end = Date.now() + 15_000;
    while (
      !d.daemon.state.messages.some((m) => m.to.includes("owner")) &&
      !d.scripted!.errors.length &&
      Date.now() < end
    )
      await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(d.scripted!.errors, []);
    const w = agentByName(d.daemon.state, "w1")!;
    assert.ok(LIVE.has(w.state), `w1 is ${w.state}`);
    assert.ok(
      d.daemon.store
        .events()
        .some((e) => e.type === "budget.exhausted" && e.data.id === w.id),
    );
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a stopped report resumes with its memory, and the owner can resume a stopped lead", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-m3c-"));
  createFixture(root);
  let leadRuns = 0;
  const lead: Script = async (ctx) => {
    // A resumed lead's session starts again; the second time it only waits.
    if (++leadRuns > 1)
      return new Promise<void>((r) =>
        ctx.signal.addEventListener("abort", () => r()),
      );
    await ctx.call("spawn", { name: "w1", brief: "b", goal: "g", budget: 1 });
    assert.match((await ctx.call("stop", { name: "w1" })).text, /Stopped w1/);
    assert.match(
      (await ctx.call("fund", { name: "w1", amount: 0.5 })).text,
      /resume it/,
    );
    assert.match(
      (await ctx.call("resume", { name: "w1", budget: 0.5 })).text,
      /Resumed w1, with \$0\.5 of headroom/,
    );
    assert.match((await next(ctx)).text, /Message from w1:\n\nback/);
    await ctx.call("send", { to: ["owner"], text: "done" });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  };
  const w1: Script = async (ctx) => {
    // Its first session waits to be stopped; the resumed one hears why it's back.
    const m = await ctx.receive((i) => i.kind === "message", 60_000);
    assert.match(
      messageText(m),
      /You were stopped, and lead resumed your session with its memory/,
    );
    await ctx.call("send", { to: ["lead"], text: "back" });
  };
  const d = await startDaemon({
    root,
    scripts: (a: Agent) => (a.name === "lead" ? lead : w1),
  });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const end = Date.now() + 15_000;
    while (
      !d.daemon.state.messages.some((m) => m.to.includes("owner")) &&
      !d.scripted!.errors.length &&
      Date.now() < end
    )
      await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(d.scripted!.errors, []);
    assert.ok(LIVE.has(agentByName(d.daemon.state, "w1")!.state));

    // The owner stops everything, then resumes the lead, with the program's
    // budget restored to it.
    await d.daemon.stopAll("a pause");
    assert.equal(agentByName(d.daemon.state, "lead")!.state, "stopped");
    assert.match(await d.daemon.resumeLead(), /Resumed lead/);
    const lead2 = agentByName(d.daemon.state, "lead")!;
    assert.ok(LIVE.has(lead2.state));
    assert.equal(lead2.budget, FIXTURE_SETTINGS.budget);
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});
