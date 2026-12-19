// The log the repositories' hooks write, turned into events as it grows.
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { watchPushes } from "../../packages/daemon/src/pushes.ts";
import { Store } from "../../packages/daemon/src/store.ts";

const line = (subject: string) =>
  ["program", "refs/heads/main", "a", "b", "", subject].join("\t");

void test("each pushed line becomes one event, across restarts and half-written lines", async () => {
  const root = mkdtempSync(join(tmpdir(), "pushes-"));
  const log = join(root, "pushes.log");
  const store = new Store(join(root, "daemon.db"));
  const seen = () =>
    store
      .events()
      .flatMap((e) => (e.type === "repo.updated" ? [e.data.subject] : []));
  const until = async (n: number) => {
    for (let i = 0; i < 200 && seen().length < n; i++)
      await new Promise((r) => setTimeout(r, 10));
  };
  try {
    // Nothing has been pushed yet, so there is no file.
    let stop = watchPushes(store, log, 5);
    appendFileSync(log, `${line("one")}\n${line("two")}\n`);
    await until(2);
    assert.deepEqual(seen(), ["one", "two"]);

    // A line is read once its end is there, even when the cut falls inside a character.
    const bytes = Buffer.from(`${line("thr\u00e9\u00e9")}\n`);
    const cut = bytes.indexOf(0xc3) + 1;
    appendFileSync(log, bytes.subarray(0, cut));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(seen().length, 2);
    appendFileSync(log, bytes.subarray(cut));
    await until(3);
    stop();

    // What was pushed while nothing was watching is read on the next start, and nothing twice.
    appendFileSync(log, `${line("four")}\n`);
    stop = watchPushes(store, log, 5);
    appendFileSync(log, `${line("five")}\n`);
    await until(5);
    stop();
    assert.deepEqual(seen(), ["one", "two", "thr\u00e9\u00e9", "four", "five"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
