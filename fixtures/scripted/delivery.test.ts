// Delivery, scripted: the platform hands each inbox item to a session once, and
// keeps it until the session acknowledges taking it in. An item handed to a
// session that ended before taking it in goes to the next one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDaemon, type Script } from "../../packages/daemon/src/index.ts";
import { programLead } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

/** A lead that reads nothing itself: the test reads its inbox in its place. */
const idle: Script = (ctx) =>
  new Promise<void>((r) => ctx.signal.addEventListener("abort", () => r()));

void test("delivery: items stay until acknowledged, and survive a restart", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-delivery-"));
  createFixture(root);
  let d = await startDaemon({ root, scripts: () => idle });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const lead = programLead(d.daemon.state)!.id;
    d.daemon.say("first");
    d.daemon.say("second");

    const handed = d.daemon.inbox(lead).items;
    assert.deepEqual(
      handed.map((i) => (i.kind === "goal" ? `goal ${i.condition}` : i.text)),
      ["goal g", "first", "second"],
    );
    assert.deepEqual(
      d.daemon.inbox(lead).items,
      [],
      "each item is handed to a session once",
    );
    assert.equal(
      d.daemon.state.inbox[lead]!.length,
      3,
      "handing an item over does not take it out of the inbox",
    );

    // The session takes in the goal and the first message, then ends.
    d.daemon.ack(lead, [handed[0]!.id, handed[1]!.id]);
    assert.deepEqual(
      d.daemon.state.inbox[lead]!.map((i) => i.id),
      [handed[2]!.id],
    );
    await d.close();

    d = await startDaemon({ root, scripts: () => idle });
    const again = d.daemon.inbox(lead).items;
    assert.ok(
      again.some((i) => i.id === handed[2]!.id),
      "the message the ended session never took in goes to the new one",
    );
    assert.ok(
      !again.some((i) => i.id === handed[0]!.id || i.id === handed[1]!.id),
      "acknowledged items are not handed again",
    );
    d.daemon.ack(
      lead,
      again.map((i) => i.id),
    );
    assert.deepEqual(d.daemon.state.inbox[lead], []);
  } finally {
    await d.daemon.stopAll("test finished");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a colleague outside the program and its agents message each other by name", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-colleagues-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  const post = (path: string, method: string, body: unknown) =>
    fetch(`${d.ownerUrl}/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${d.ownerToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const lead = programLead(d.daemon.state)!.id;
    const message = { from: "keeper", to: ["lead"], text: "Disk is clear." };
    assert.throws(() => d.daemon.send(lead, ["keeper"], "hi"), /No agent/);
    assert.notEqual((await post("/messages", "POST", message)).status, 200);

    const colleagues = [{ name: "keeper", about: "Keeps the machine." }];
    assert.equal(
      (await post("/settings", "PATCH", { colleagues })).status,
      200,
    );
    assert.deepEqual(d.daemon.whoami(lead).colleagues, colleagues);
    assert.equal(d.daemon.send(lead, ["keeper"], "How's the disk?"), "Sent.");
    assert.equal((await post("/messages", "POST", message)).status, 200);
    const got = d.daemon.inbox(lead).items.filter((i) => i.kind === "message");
    assert.deepEqual(
      got.map((i) => [i.from, i.text, i.asUser ?? false]),
      [["keeper", "Disk is clear.", false]],
      "framed as the colleague's, never as the owner's",
    );
    const nobody = await post("/messages", "POST", { ...message, to: ["w9"] });
    assert.notEqual(nobody.status, 200);
  } finally {
    await d.daemon.stopAll("test finished");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});
