// The owner can grant the program lead the authority to start projects, so a
// project the owner asked for doesn't wait on a second, separate approval.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDaemon, type Script } from "../../packages/daemon/src/index.ts";
import type { Agent } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

async function run(leadStartsProjects: boolean): Promise<string[]> {
  const root = mkdtempSync(join(tmpdir(), "ap-grant-"));
  createFixture(root);
  const seen: string[] = [];
  let done!: () => void;
  const finished = new Promise<void>((y) => (done = y));
  const scripts: Record<string, Script> = {
    async lead(ctx) {
      seen.push(
        (
          await ctx.call("project", {
            name: "brand",
            budget: 1,
            purpose: "An identity.",
          })
        ).text,
      );
      seen.push(
        (
          await ctx.call("spawn", {
            name: "brand-lead",
            project: "brand",
            brief: "Lead brand.",
            goal: "g",
            budget: 1,
          })
        ).text,
      );
      done();
    },
    async "brand-lead"() {},
  };
  const d = await startDaemon({ root, scripts: (a: Agent) => scripts[a.name] });
  try {
    d.daemon.createProgram({ ...FIXTURE_SETTINGS, leadStartsProjects });
    await d.daemon.startLead({
      name: "lead",
      brief: "Lead the program.",
      goal: "the test holds",
    });
    await Promise.race([
      finished,
      new Promise((_, no) =>
        setTimeout(() => no(new Error("timed out")), 120_000),
      ),
    ]);
    return seen;
  } finally {
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
}

void test("without the grant, a proposed project waits for the owner", async () => {
  const [proposed, spawned] = await run(false);
  assert.match(proposed!, /^Proposed brand/);
  assert.match(
    spawned!,
    /Refused \(project\): the owner hasn't approved brand yet/,
  );
});

void test("with the grant, the lead starts a project and its lead at once", async () => {
  const [started, spawned] = await run(true);
  assert.match(
    started!,
    /^Started brand, under the authority the owner granted/,
  );
  assert.match(spawned!, /^Started brand-lead/);
});
