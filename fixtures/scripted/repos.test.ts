// The program's repositories keep everything that lands: a branch an agent
// rewinds or deletes leaves its tip under refs/archive, which agents can't
// push to, and main is never deleted or rewound.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Workspace, keepShared } from "../../packages/daemon/src/workspace.ts";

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

    // Once the repository has moved, an agent's push is refused with the new
    // address, and the loop that follows the new home still writes.
    writeFileSync(
      join(bare, "moved"),
      "https://githost.example/o/program.git\n",
    );
    git("commit", "--quiet", "--allow-empty", "-m", "four");
    assert.throws(
      () =>
        execFileSync("git", ["push", "--quiet", "origin", "HEAD:main"], {
          cwd: clone,
          env,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        }),
      /lives at https:\/\/githost\.example\/o\/program\.git now/,
    );
    execFileSync("git", ["push", "--quiet", "origin", "HEAD:main"], {
      cwd: clone,
      env: { ...env, REMOTE_USER: "mirror" },
    });
    assert.equal(
      git("ls-remote", "origin", "refs/heads/main").split("\t")[0],
      git("rev-parse", "HEAD"),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("an agent's clone goes on sharing a large history after git tidies it", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-shared-"));
  try {
    const env = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
    };
    const git = (cwd: string, ...args: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=w1", "-c", "user.email=w1@x.invalid", ...args],
        { cwd, env, encoding: "utf8" },
      ).trim();
    const commit = (dir: string, name: string, bytes: number) => {
      writeFileSync(join(dir, name), randomBytes(bytes));
      git(dir, "add", name);
      git(dir, "commit", "--quiet", "-m", name);
    };
    const first = join(root, "first");
    git(root, "init", "--quiet", "--initial-branch=main", first);
    commit(first, "large", 11 * 2 ** 20);
    git(first, "repack", "-a", "-d", "-q");
    const clone = join(root, "clone");
    git(root, "clone", "--quiet", first, clone);
    keepShared(clone);
    commit(clone, "own", 100);
    git(clone, "repack", "-a", "-d", "-q");
    const packs = join(clone, ".git", "objects", "pack");
    const sizes = readdirSync(packs)
      .filter((f) => f.endsWith(".pack"))
      .map((f) => statSync(join(packs, f)))
      .map((f) => [f.size > 2 ** 20, f.nlink]);
    assert.deepEqual(
      sizes.sort((a, b) => Number(b[0]) - Number(a[0])),
      [
        [true, 2],
        [false, 1],
      ],
      "the large pack is still shared, and only its own commit is its own",
    );
    git(clone, "fsck", "--strict");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
