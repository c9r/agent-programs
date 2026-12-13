// The program's repositories keep everything that lands: a branch an agent
// rewinds or deletes leaves its tip under refs/archive, which agents can't
// push to, and main is never deleted or rewound.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Workspace } from "../../packages/daemon/src/workspace.ts";

void test("a rewound or deleted branch leaves its tip under refs/archive", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-repos-"));
  try {
    const ws = new Workspace(root);
    const bare = join(ws.repos, "program.git");
    execFileSync("git", [
      "init",
      "--quiet",
      "--bare",
      "--initial-branch=main",
      bare,
    ]);
    ws.installHooks();
    const clone = join(root, "clone");
    // As an agent: the daemon's git server names it as REMOTE_USER for the hooks.
    const env = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      REMOTE_USER: "w1",
    };
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: clone,
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    const fails = (...args: string[]) =>
      assert.throws(
        () => git(...args),
        Error,
        `git ${args.join(" ")} should be refused`,
      );
    execFileSync("git", ["clone", "--quiet", bare, clone], { env });
    git("config", "user.name", "w1");
    git("config", "user.email", "w1@agents.invalid");
    git("commit", "--quiet", "--allow-empty", "-m", "one");
    git(
      "push",
      "--quiet",
      "origin",
      "HEAD:main",
      "HEAD:refs/heads/proposal/w1/1",
      "HEAD:refs/heads/other",
    );
    git("commit", "--quiet", "--allow-empty", "-m", "two");
    const two = git("rev-parse", "HEAD");
    git(
      "push",
      "--quiet",
      "origin",
      "HEAD:refs/heads/proposal/w1/1",
      "HEAD:refs/heads/other",
    );

    // A fast-forward keeps nothing; a rewind and a deletion keep the old tip.
    const archived = () =>
      execFileSync(
        "git",
        ["for-each-ref", "--format=%(refname) %(objectname)", "refs/archive"],
        { cwd: bare, encoding: "utf8" },
      )
        .trim()
        .split("\n")
        .filter(Boolean);
    assert.deepEqual(archived(), []);
    git("reset", "--quiet", "--hard", "HEAD~1");
    git(
      "push",
      "--quiet",
      "--force",
      "origin",
      "HEAD:refs/heads/proposal/w1/1",
    );
    git("push", "--quiet", "origin", ":refs/heads/other");
    const kept = archived();
    assert.equal(kept.length, 2, kept.join("\n"));
    assert.ok(
      kept.some(
        (r) =>
          /^refs\/archive\/heads\/proposal\/w1\/1\/\d{8}T\d{6}Z-[0-9a-f]{12} /.test(
            r,
          ) && r.endsWith(two),
      ),
      kept.join("\n"),
    );
    assert.ok(
      kept.some(
        (r) => r.startsWith("refs/archive/heads/other/") && r.endsWith(two),
      ),
      kept.join("\n"),
    );

    // An agent can fetch the record, and can't change it.
    git("fetch", "--quiet", "origin", "refs/archive/*:refs/archive/*");
    assert.equal(
      git(
        "for-each-ref",
        "--count=1",
        "--format=%(objectname)",
        "refs/archive/heads/other",
      ),
      two,
    );
    fails("push", "--quiet", "origin", `:${kept[0]!.split(" ")[0]}`);
    fails("push", "--quiet", "origin", "HEAD:refs/archive/heads/forged/1");

    // main can be rewritten like any branch, and its old tip is kept.
    git("commit", "--quiet", "--allow-empty", "-m", "three");
    git("push", "--quiet", "origin", "HEAD:main");
    const three = git("rev-parse", "HEAD");
    git("push", "--quiet", "--force", "origin", "HEAD~1:main");
    assert.equal(
      git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
      git("rev-parse", "HEAD~1"),
    );
    assert.ok(
      git("for-each-ref", "--format=%(objectname)", "refs/archive/heads/main")
        .split("\n")
        .includes(three) ||
        archived().some(
          (r) => r.startsWith("refs/archive/heads/main/") && r.endsWith(three),
        ),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
