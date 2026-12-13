// Safari's engine for agents, as far as it goes without running WebKit: which
// Playwright clients the endpoint takes, and what a session learns of it. The
// confinement itself is checked against real WebKit by
// fixtures/live/webkit-confinement.ts, and end to end by fixtures/live/webkit-smoke.ts.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  PLAYWRIGHT_VERSION,
  versionRefusal,
} from "../../packages/daemon/src/webkit.ts";
import { Workspace } from "../../packages/daemon/src/workspace.ts";

const [major, minor] = PLAYWRIGHT_VERSION.split(".").map(Number) as [
  number,
  number,
];
const ua = (v: string) => `Playwright/${v} (arm64; macOS 26.4) node/26.8`;

test("a client at the platform's minor version is taken, at any patch", () => {
  assert.equal(versionRefusal(ua(PLAYWRIGHT_VERSION)), null);
  assert.equal(versionRefusal(ua(`${major}.${minor}.0`)), null);
  assert.equal(versionRefusal(ua(`${major}.${minor}.99`)), null);
});

test("a client at another minor version is told which version to use", () => {
  for (const v of [
    `${major}.${minor - 1}.0`,
    `${major}.${minor + 1}.0`,
    `${major + 1}.${minor}.0`,
  ]) {
    const refusal = versionRefusal(ua(v));
    assert.ok(refusal?.includes(`playwright-core@${PLAYWRIGHT_VERSION}`), v);
    assert.ok(refusal?.includes(v), v);
  }
});

test("a client that names no Playwright version is left to the server", () => {
  assert.equal(versionRefusal(undefined), null);
  assert.equal(versionRefusal("node"), null);
});

test("a session learns its WebKit endpoint and the version to connect with, only when the program has WebKit", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-webkit-"));
  try {
    const ws = new Workspace(root);
    const dirs = {
      root: join(root, "agents", "w1"),
      cwd: join(root, "agents", "w1", "program"),
      extra: [],
    };
    const without = ws.sessionEnv(dirs);
    assert.equal(without.PROGRAM_WEBKIT, undefined);
    assert.equal(without.PROGRAM_WEBKIT_PLAYWRIGHT, undefined);
    const env = ws.sessionEnv({
      ...dirs,
      webkit: {
        endpoint: "ws://127.0.0.1:1/webkit/apt_x",
        version: PLAYWRIGHT_VERSION,
      },
    });
    assert.equal(env.PROGRAM_WEBKIT, "ws://127.0.0.1:1/webkit/apt_x");
    assert.equal(env.PROGRAM_WEBKIT_PLAYWRIGHT, PLAYWRIGHT_VERSION);
    // Background sessions take their variables from their settings (E18).
    assert.equal(
      (
        ws.settings({
          ...dirs,
          webkit: {
            endpoint: "ws://127.0.0.1:1/webkit/apt_x",
            version: PLAYWRIGHT_VERSION,
          },
        }) as { env: Record<string, string> }
      ).env.PROGRAM_WEBKIT,
      "ws://127.0.0.1:1/webkit/apt_x",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
