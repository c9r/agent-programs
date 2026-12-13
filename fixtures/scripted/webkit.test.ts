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
import { at } from "./read.ts";

const version = /^(\d+)\.(\d+)\./.exec(PLAYWRIGHT_VERSION);
assert.ok(version !== null, PLAYWRIGHT_VERSION);
const major = Number(version[1]);
const minor = Number(version[2]);
const ua = (v: string) => `Playwright/${v} (arm64; macOS 26.4) node/26.8`;

void test("a client at the platform's minor version is taken, at any patch", () => {
  assert.equal(versionRefusal(ua(PLAYWRIGHT_VERSION)), null);
  assert.equal(versionRefusal(ua(`${major}.${minor}.0`)), null);
  assert.equal(versionRefusal(ua(`${major}.${minor}.99`)), null);
});

void test("a client at another minor version is told which version to use", () => {
  for (const v of [
    `${major}.${minor - 1}.0`,
    `${major}.${minor + 1}.0`,
    `${major + 1}.${minor}.0`,
  ]) {
    const refusal = versionRefusal(ua(v));
    assert.ok(
      refusal?.includes(`playwright-core@${PLAYWRIGHT_VERSION}`) === true,
      v,
    );
    assert.ok(refusal.includes(v), v);
  }
});

void test("a client that names no Playwright version is left to the server", () => {
  assert.equal(versionRefusal(undefined), null);
  assert.equal(versionRefusal("node"), null);
});

void test("a session learns its WebKit endpoint and the version to connect with, only when the program has WebKit", () => {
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
      at(
        ws.settings({
          ...dirs,
          webkit: {
            endpoint: "ws://127.0.0.1:1/webkit/apt_x",
            version: PLAYWRIGHT_VERSION,
          },
        }),
        "env",
        "PROGRAM_WEBKIT",
      ),
      "ws://127.0.0.1:1/webkit/apt_x",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
