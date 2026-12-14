// What a program's reach does to its agents' sessions: the hosts Bash reaches
// and whether the web is open.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  COMMON_DOMAINS,
  Workspace,
  toolLockDirs,
  type Reach,
} from "../../packages/daemon/src/workspace.ts";
import { at, strings } from "./read.ts";

function session(reach: Reach): {
  domains: string[];
  allow: string[];
  deny: string[];
  trust: unknown;
} {
  const root = mkdtempSync(join(tmpdir(), "ap-reach-"));
  try {
    const s = new Workspace(root, reach).settings({
      root: join(root, "agents", "w1"),
      cwd: join(root, "agents", "w1", "program"),
      extra: [],
    });
    return {
      domains: strings(at(s, "sandbox", "network", "allowedDomains")),
      allow: strings(at(s, "permissions", "allow")),
      deny: strings(at(s, "permissions", "deny")),
      trust: at(s, "sandbox", "enableWeakerNetworkIsolation"),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

void test("by default agents reach the common hosts and the web", () => {
  const s = session({ domains: ["api.example.com"] });
  for (const d of [...COMMON_DOMAINS, "api.example.com", "127.0.0.1"])
    assert.ok(s.domains.includes(d), d);
  assert.ok(s.allow.includes("WebFetch"));
  assert.equal(s.trust, true);
});

void test("a session edits its own clone without Claude Code's worktree guard, never drives the owner's Chrome, and keeps no private memory", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reach-"));
  try {
    const s = new Workspace(root).settings({
      root: join(root, "agents", "lead"),
      cwd: join(root, "agents", "lead", "program"),
      extra: [],
    });
    assert.deepEqual(at(s, "worktree"), { bgIsolation: "none" });
    // Nor the owner's own Chrome, whatever the owner's config turns on.
    assert.ok(
      strings(at(s, "permissions", "deny")).includes("mcp__claude-in-chrome"),
    );
    // And it keeps no memory of its own outside the program repository.
    assert.equal(at(s, "autoMemoryEnabled"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a program can close the common hosts and the web, keeping only its own", () => {
  const s = session({ domains: ["crates.io"], common: false, web: false });
  assert.deepEqual(s.domains.sort(), [
    "127.0.0.1",
    "::1",
    "crates.io",
    "localhost",
  ]);
  assert.ok(
    !s.allow.includes("WebFetch") &&
      s.deny.includes("WebFetch") &&
      s.deny.includes("WebSearch"),
  );
  assert.equal(s.trust, undefined);
});

void test("pnpm 12's lock folders in /tmp exist and agents' sandboxes may write them (E35)", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reach-"));
  try {
    const s = new Workspace(root).settings({
      root: join(root, "agents", "w1"),
      cwd: join(root, "agents", "w1", "program"),
      extra: [],
    });
    for (const d of toolLockDirs()) {
      assert.ok(
        strings(at(s, "sandbox", "filesystem", "allowWrite")).includes(d),
        d,
      );
      assert.ok(existsSync(d), d);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
