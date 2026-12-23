// Git over HTTP to the program's repositories, when a push is cut off partway.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gitHttp } from "../../packages/daemon/src/githttp.ts";

void test("a push cut off partway fails alone: the daemon goes on answering", async () => {
  const root = mkdtempSync(join(tmpdir(), "githttp-"));
  const unhandled: unknown[] = [];
  const note = (e: unknown) => unhandled.push(e);
  process.on("uncaughtException", note);
  process.on("unhandledRejection", note);
  try {
    execFileSync("git", ["init", "-q", "--bare", join(root, "program.git")]);
    const at = "http://127.0.0.1/git/program.git";
    let sent = false;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent) c.error(new Error("aborted"));
        else c.enqueue(new TextEncoder().encode("00"));
        sent = true;
      },
    });
    // Node asks for `duplex` with a streamed body; the DOM's RequestInit lacks it.
    const init: RequestInit & { duplex: "half" } = {
      method: "POST",
      headers: { "content-type": "application/x-git-receive-pack-request" },
      body,
      duplex: "half",
    };
    await gitHttp(
      new Request(`${at}/git-receive-pack`, init),
      root,
      "/program.git/git-receive-pack",
      "worker",
    );
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(unhandled, []);

    let served = -1;
    const next = await gitHttp(
      new Request(`${at}/info/refs?service=git-upload-pack`),
      root,
      "/program.git/info/refs",
      "worker",
      (bytes) => (served = bytes),
    );
    assert.equal(next.status, 200);
    assert.equal((await next.arrayBuffer()).byteLength, served);
    assert.ok(served > 0, "what an answer came to is told once it's sent");
  } finally {
    process.off("uncaughtException", note);
    process.off("unhandledRejection", note);
    rmSync(root, { recursive: true, force: true });
  }
});
