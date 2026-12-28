// Reading the log by kind. A program's log grows past a million events, most
// of them bookkeeping, so what needs a few kinds reads only those.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BOOKKEEPING, Store } from "../../packages/daemon/src/store.ts";

void test("the log is read by kind, in order, from where a reader left it, and across a restart", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-store-"));
  const path = join(root, "daemon.db");
  let store = new Store(path);
  const push = (subject: string) =>
    store.append("daemon", {
      type: "repo.updated",
      data: {
        repo: "program",
        ref: "refs/heads/main",
        before: "a",
        after: "b",
        pusher: "",
        subject,
      },
    });
  const say = (text: string) =>
    store.append("daemon", {
      type: "message.sent",
      data: { id: `m_${text}`, to: ["owner"], text },
    });
  const seqs = (events: Iterable<{ seq: number }>) =>
    [...events].map((e) => e.seq);
  try {
    push("one"); // 1
    say("hello"); // 2
    store.append("daemon", {
      type: "inbox.delivered",
      data: { to: "a_1", items: ["m_hello"] },
    }); // 3
    push("two"); // 4
    say("bye"); // 5

    const check = () => {
      assert.deepEqual(seqs(store.of(["repo.updated"])), [1, 4]);
      // Kinds asked for together come in the log's order, not kind by kind.
      assert.deepEqual(
        seqs(store.of(["repo.updated", "message.sent"])),
        [1, 2, 4, 5],
      );
      assert.deepEqual(
        seqs(store.of(["repo.updated", "message.sent"], 2)),
        [4, 5],
      );
      assert.deepEqual(seqs(store.of(["agent.retired"])), []);
      assert.deepEqual(seqs(store.except(BOOKKEEPING)), [1, 2, 4, 5]);
      assert.equal(store.count("repo.updated"), 2);
      assert.equal(store.count("agent.retired"), 0);
    };
    check();
    // A reader that stops early leaves the log free to be written.
    const [first] = store.except([]);
    assert.equal(first?.seq, 1);
    store.close();
    store = new Store(path);
    assert.equal(store.state.seq, 5);
    check();
  } finally {
    store.close();
    rmSync(root, { recursive: true, force: true });
  }
});
