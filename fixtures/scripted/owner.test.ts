// The owner's sign-in: the token outlives the daemon, so a signed-in browser
// stays signed in across restarts, and deleting the token file revokes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import { createFixture } from "../setup.ts";

void test("the owner token survives a restart, and deleting it revokes it", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-owner-"));
  try {
    createFixture(root);
    const first = await startDaemon({ root, scripts: () => async () => {} });
    const token = first.ownerToken;
    assert.equal(statSync(join(root, "owner-token")).mode & 0o777, 0o600);
    assert.equal(
      readFileSync(join(root, "owner-url"), "utf8").trim(),
      first.ownerUrl,
    );
    await first.close();

    const second = await startDaemon({ root, scripts: () => async () => {} });
    assert.equal(second.ownerToken, token, "a restart keeps the token");
    const ok = await fetch(`${second.ownerUrl}/api/state`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(ok.status, 200);
    const printed = execFileSync(
      "node",
      ["packages/daemon/src/owner.ts", root, "--print"],
      { encoding: "utf8" },
    ).trim();
    assert.equal(
      printed,
      `${second.ownerUrl}/#token=${encodeURIComponent(token)}`,
    );
    await second.close();

    rmSync(join(root, "owner-token"));
    const third = await startDaemon({ root, scripts: () => async () => {} });
    assert.notEqual(
      third.ownerToken,
      token,
      "deleting the file revokes the token",
    );
    const refused = await fetch(`${third.ownerUrl}/api/state`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(refused.status, 401);
    await third.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
