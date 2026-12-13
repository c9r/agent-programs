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
