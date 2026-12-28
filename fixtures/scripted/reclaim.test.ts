// What an ended agent leaves. The moment it ends, the platform keeps in the
// repositories what its clones held unpushed, so a successor can reach it.
// Later it reclaims what can be rebuilt or recovered (build output, its
// temporary folder, clones holding no work) once nothing of the agent's runs
// and a grace period has passed, and keeps everything that holds work. Under
// disk pressure it also takes idle agents' build output that nothing is using.
// Real folders and git repositories throughout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { startDaemon, type Script } from "../../packages/daemon/src/index.ts";
import { gitAsync } from "../../packages/daemon/src/workspace.ts";
import {
  PRESSURE_BYTES,
  STALE_TMP_MS,
  keepWork,
  reclaim,
  sendKept,
} from "../../packages/daemon/src/reclaim.ts";
import type {
  Proc,
  Processes,
  Snapshot,
} from "../../packages/daemon/src/processes.ts";
import {
  LIVE,
  agentByName,
  programLead,
  type EventOf,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, record } from "./read.ts";

const ENV = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t.invalid",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t.invalid",
};
const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", env: ENV }).trim();
const put = (path: string, text = "x"): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const GB = 2 ** 30;
const MB = 2 ** 20;
const hour = 3600_000;
const nothing: Snapshot = { all: new Map(), byAgent: new Map() };

/** A bare repository `repos/<name>.git` whose main holds `files`. */
function bare(
  root: string,
  name: string,
  files: Record<string, string>,
): string {
  const dir = join(root, "repos", `${name}.git`);
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "--quiet", "--bare", "-b", "main");
  const work = mkdtempSync(join(tmpdir(), "ap-seed-"));
  git(work, "init", "--quiet", "-b", "main");
  for (const [f, text] of Object.entries(files)) put(join(work, f), text);
  git(work, "add", "-A");
  git(work, "commit", "--quiet", "-m", "seed");
  git(work, "push", "--quiet", dir, "main");
  rmSync(work, { recursive: true, force: true });
  return dir;
}

void test("reclaim: build output and tmp go, clones holding work stay, nothing outside the folder is touched", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reclaim-"));
  try {
    const repos: Record<string, string> = {
      program: "",
      app: "",
      lib: "",
      docs: "",
      keys: "",
    };
    for (const name of Object.keys(repos))
      repos[name] = bare(root, name, {
        "README.md": name,
        "Cargo.toml": "[package]",
        ".gitignore": "dist/\n",
      });
    const agent = join(root, "agents", "alpha");
    for (const name of Object.keys(repos))
      git(root, "clone", "--quiet", repos[name]!, join(agent, name));
    put(join(agent, ".session", "gitconfig"), "[user]");
    put(join(agent, "tmp", "scratch", "a.txt"));
    put(join(agent, "tmp", "x.log"));
    put(join(agent, "notes.md"), "the agent's own");
    // Outside any repository: build output by name alone.
    put(join(agent, "scratch", "node_modules", "p", "index.js"));
    put(join(agent, "scratch", "main.js"));

    // program: clean once its build output is gone, on a pushed branch.
    const program = join(agent, "program");
    git(program, "checkout", "--quiet", "-b", "project/x");
    put(join(program, "plan.md"), "plan");
    git(program, "add", "-A");
    git(program, "commit", "--quiet", "-m", "plan");
    git(program, "push", "--quiet", "origin", "project/x");
    git(program, "branch", "--quiet", "side", "main");
    put(
      join(program, "target", "CACHEDIR.TAG"),
      "Signature: 8a477f597d28d172789f06886806bc55",
    );
    put(join(program, "target", "debug", "big"), "x".repeat(64 * 1024));
    put(join(program, "web", "node_modules", "p", "index.js"));
    put(join(program, "dist", "bundle.js"));
    // app: an uncommitted change, beside build output and a vendored, tracked node_modules.
    const app = join(agent, "app");
    put(join(app, "vendor", "node_modules", "keep.js"), "tracked");
    git(app, "add", "-A");
    git(app, "commit", "--quiet", "-m", "vendor");
    git(app, "push", "--quiet", "origin", "main");
    put(join(app, "README.md"), "edited, not committed");
    put(join(app, "node_modules", "p", "index.js"));
    // lib: a commit never pushed.
    const lib = join(agent, "lib");
    put(join(lib, "src.rs"), "fn main() {}");
    git(lib, "add", "-A");
    git(lib, "commit", "--quiet", "-m", "unpushed");
    put(join(lib, "target", "debug", "big"), "x");
    // keys: clean and pushed, holding what git ignores and can't restore.
    const keys = join(agent, "keys");
    put(join(keys, ".gitignore"), ".wrangler/\nnotes.txt\n");
    git(keys, "add", "-A");
    git(keys, "commit", "--quiet", "-m", "ignore");
    git(keys, "push", "--quiet", "origin", "main");
    put(join(keys, ".wrangler", "state", "d1.sqlite"), "local database");
    put(join(keys, "sub", "notes.txt"), "the agent's notes");
    // docs: a stash.
    const docs = join(agent, "docs");
    put(join(docs, "README.md"), "stashed");
    git(docs, "stash", "--quiet");

    // Outside the agent's folder: another agent's build output, and a folder
    // this agent links to.
    put(join(root, "agents", "beta", "node_modules", "p", "index.js"));
    put(join(root, "agents", "beta", "tmp", "b.txt"));
    put(join(root, "outside", "node_modules", "p", "index.js"));
    put(join(root, "outside", "tmp", "o.txt"));
    symlinkSync(join(root, "outside"), join(agent, "linked"));
    mkdirSync(join(agent, "more"));
    symlinkSync(
      join(root, "outside", "node_modules"),
      join(agent, "more", "node_modules"),
    );

    const r = await reclaim(
      agent,
      ["program", "app", "lib", "docs", "keys"],
      (repo) => repos[repo]!,
      () => true,
    );

    const removed = r.removed.map((x) => `${x.kind} ${x.path}`).sort();
    assert.deepEqual(removed, [
      "build app/node_modules",
      "build lib/target",
      "build program/dist",
      "build program/target",
      "build program/web/node_modules",
      "build scratch/node_modules",
      "clone keys",
      "clone program",
      "tmp tmp/scratch",
      "tmp tmp/x.log",
    ]);
    assert.ok(
      r.removed.find((x) => x.path === "program/target")!.bytes >= 64 * 1024,
    );
    const kept = Object.fromEntries(r.kept.map((k) => [k.path, k.reason]));
    assert.deepEqual(Object.keys(kept).sort(), ["app", "docs", "lib"]);
    assert.match(kept.app!, /^uncommitted changes \(README\.md\)/);
    assert.match(kept.lib!, /^commits not on the remote \(main\)/);
    assert.match(kept.docs!, /^stashed changes/);

    // The clone went; what the record of its heads says is kept for the next clone.
    assert.equal(existsSync(program), false);
    const heads: unknown = JSON.parse(
      readFileSync(
        join(agent, ".session", "reclaimed", "program.json"),
        "utf8",
      ),
    );
    assert.equal(at(heads, "head"), "project/x");
    assert.deepEqual(Object.keys(record(at(heads, "branches"))).sort(), [
      "main",
      "project/x",
      "side",
    ]);
    // What git ignored is set aside, not lost.
    const aside = join(agent, ".session", "reclaimed", "keys.ignored");
    const asideList: unknown = JSON.parse(
      readFileSync(`${aside}.json`, "utf8"),
    );
    assert.deepEqual(asideList, [".wrangler", "sub"]);
    assert.equal(
      readFileSync(join(aside, ".wrangler", "state", "d1.sqlite"), "utf8"),
      "local database",
    );
    assert.equal(existsSync(keys), false);
    // Work stays whole: the edit, the unpushed commit, the stash, the tracked node_modules.
    assert.equal(
      readFileSync(join(app, "README.md"), "utf8"),
      "edited, not committed",
    );
    assert.equal(
      readFileSync(join(app, "vendor", "node_modules", "keep.js"), "utf8"),
      "tracked",
    );
    assert.equal(git(lib, "log", "-1", "--format=%s"), "unpushed");
    assert.equal(git(docs, "stash", "list").split("\n").length, 1);
    // The agent's own files and its session stay; tmp stays, empty.
    assert.ok(existsSync(join(agent, "notes.md")));
    assert.ok(existsSync(join(agent, "scratch", "main.js")));
    assert.ok(existsSync(join(agent, ".session", "gitconfig")));
    assert.deepEqual(
      execFileSync("ls", ["-A", join(agent, "tmp")], { encoding: "utf8" }),
      "",
    );
    assert.equal(existsSync(join(agent, ".reclaiming")), false);
    // Nothing outside the folder, linked or not.
    for (const f of [
      "agents/beta/node_modules/p/index.js",
      "agents/beta/tmp/b.txt",
      "outside/node_modules/p/index.js",
      "outside/tmp/o.txt",
    ]) {
      assert.ok(existsSync(join(root, f)), f);
    }

    // A second pass finds nothing more to take.
    const again = await reclaim(
      agent,
      ["program", "app", "lib", "docs", "keys"],
      (repo) => repos[repo]!,
      () => true,
    );
    assert.deepEqual(again.removed, []);
    assert.equal(again.kept.length, 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("reclaim: folders nobody may write go too, those an earlier pass left behind included", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reclaim-closed-"));
  try {
    const home = join(root, "agents", "w1");
    for (const at of [".reclaiming/abc/closed", "tmp/closed/inner"]) {
      put(join(home, at, "file"));
      chmodSync(join(home, at), 0o555);
      chmodSync(dirname(join(home, at)), 0o555);
    }
    const { removed } = await reclaim(
      home,
      [],
      (r) => join(root, `${r}.git`),
      () => true,
    );
    assert.deepEqual(
      removed.map((r) => r.kind),
      ["tmp"],
    );
    assert.ok(!existsSync(join(home, ".reclaiming")));
    assert.ok(!existsSync(join(home, "tmp", "closed")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("reclaim: a pass stops once the agent is live again", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reclaim-"));
  try {
    const repo = bare(root, "program", { "README.md": "p" });
    const agent = join(root, "agents", "alpha");
    git(root, "clone", "--quiet", repo, join(agent, "program"));
    put(join(agent, "program", "node_modules", "p", "index.js"));
    put(join(agent, "tmp", "a.txt"));
    let asked = 0;
    const r = await reclaim(
      agent,
      ["program"],
      () => repo,
      () => asked++ < 1,
    );
    assert.deepEqual(
      r.removed.map((x) => x.path),
      ["program/node_modules"],
    );
    assert.ok(existsSync(join(agent, "tmp", "a.txt")));
    assert.ok(existsSync(join(agent, "program", "README.md")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("reclaim: a clone that another clone in the folder borrows from stays until that one is gone", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reclaim-"));
  try {
    const repo = bare(root, "program", { "README.md": "p" });
    const agent = join(root, "agents", "alpha");
    const program = join(agent, "program");
    const side = join(agent, "side");
    git(root, "clone", "--quiet", repo, program);
    git(root, "clone", "--quiet", "--shared", program, side);
    const pass = () =>
      reclaim(
        agent,
        ["program"],
        () => repo,
        () => true,
      );
    assert.deepEqual((await pass()).kept, [
      { path: "program", reason: "side borrows its objects" },
    ]);
    assert.equal(git(side, "log", "-1", "--format=%s"), "seed");
    rmSync(side, { recursive: true });
    assert.deepEqual(
      (await pass()).removed.map((x) => x.path),
      ["program"],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const idle: Script = (ctx) =>
  new Promise<void>((r) => ctx.signal.addEventListener("abort", () => r()));

void test("reclaim: the daemon reclaims an ended agent's folder after its grace period, and a resumed agent gets its clone back", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reclaim-daemon-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  try {
    let free = 100 * GB;
    d.daemon.freeSpace = async () => free;
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const lead = programLead(d.daemon.state)!;
    await d.daemon.spawn(lead.id, {
      name: "w1",
      brief: "b",
      goal: "g",
      budget: 2,
    });
    const agents = join(root, "agents");
    const w1 = join(agents, "w1");
    const env = {
      env: { ...ENV, GIT_CONFIG_GLOBAL: join(w1, ".session", "gitconfig") },
    };

    // w1 works on a project branch it pushed, builds, and leaves an edit in pkg.
    const program = join(w1, "program");
    await gitAsync(program, "checkout", "--quiet", "-b", "project/x", env);
    put(join(program, "plan.md"), "plan");
    put(join(program, ".gitignore"), "local.db\n");
    await gitAsync(program, "add", "-A", env);
    await gitAsync(program, "commit", "--quiet", "-m", "plan", env);
    await gitAsync(program, "push", "--quiet", "origin", "project/x", env);
    put(join(program, "node_modules", "p", "index.js"));
    // An ignored file git can't restore: set aside, and back on resume.
    put(join(program, "local.db"), "w1's local database");
    put(join(w1, "tmp", "junk.txt"));
    put(join(w1, "pkg", "node_modules", "p", "index.js"));
    put(join(w1, "pkg", "README.md"), "an edit w1 never committed");
    // The lead, live, has the same kinds of things.
    put(join(agents, "lead", "program", "node_modules", "p", "index.js"));
    put(join(agents, "lead", "tmp", "junk.txt"));

    assert.equal((await d.daemon.stop(lead.id, "w1")).length > 0, true);
    const reclaimed = () =>
      d.daemon.store
        .events()
        .filter(
          (e): e is EventOf<"disk.reclaimed"> => e.type === "disk.reclaimed",
        );

    // Within the grace period, nothing; nor while a process of its runs.
    await d.daemon.reclaimDisk(nothing);
    await d.daemon.reclaimDisk(nothing, Date.now() + hour);
    const running: Snapshot = {
      all: new Map([
        [900, { pid: 900, ppid: 1, ageMs: 0, command: "node serve.mjs" }],
      ]),
      byAgent: new Map([["w1", [900]]]),
    };
    await d.daemon.reclaimDisk(running, Date.now() + 7 * hour);
    assert.deepEqual(reclaimed(), []);
    assert.ok(existsSync(join(program, "node_modules")));

    // After it, with nothing running: the build output, tmp and the clean clone go.
    await d.daemon.reclaimDisk(nothing, Date.now() + 7 * hour);
    const [e] = reclaimed();
    assert.ok(e);
    assert.equal(e.data.id, agentByName(d.daemon.state, "w1")!.id);
    assert.deepEqual(e.data.removed.map((x) => `${x.kind} ${x.path}`).sort(), [
      "build pkg/node_modules",
      "build program/node_modules",
      "clone program",
      "tmp tmp/junk.txt",
    ]);
    assert.deepEqual(
      e.data.kept.map((k) => k.path),
      ["pkg"],
    );
    assert.equal(e.data.free.before, 100 * GB);
    assert.equal(existsSync(program), false);
    assert.equal(
      readFileSync(join(w1, "pkg", "README.md"), "utf8"),
      "an edit w1 never committed",
    );
    assert.ok(existsSync(join(w1, ".session", "gitconfig")));
    // The live lead's folder is untouched.
    assert.ok(
      existsSync(
        join(agents, "lead", "program", "node_modules", "p", "index.js"),
      ),
    );
    assert.ok(existsSync(join(agents, "lead", "tmp", "junk.txt")));
    // Once per end.
    await d.daemon.reclaimDisk(nothing, Date.now() + 8 * hour);
    assert.equal(reclaimed().length, 1);

    // Resumed, w1 gets a fresh clone, on the branch it was on.
    await d.daemon.resume(lead.id, "w1");
    assert.ok(LIVE.has(agentByName(d.daemon.state, "w1")!.state));
    assert.equal(git(program, "symbolic-ref", "--short", "HEAD"), "project/x");
    assert.equal(readFileSync(join(program, "plan.md"), "utf8"), "plan");
    assert.equal(
      readFileSync(join(program, "local.db"), "utf8"),
      "w1's local database",
    );
    assert.equal(
      existsSync(join(w1, ".session", "reclaimed", "program.ignored")),
      false,
    );
    assert.equal(git(program, "status", "--porcelain"), "");
    assert.equal(
      existsSync(join(w1, ".session", "reclaimed", "program.json")),
      false,
    );
    // Live again, its folder is left alone whatever the clock says.
    put(join(program, "node_modules", "p", "index.js"));
    await d.daemon.reclaimDisk(nothing, Date.now() + 30 * hour);
    assert.equal(reclaimed().length, 1);
    assert.ok(existsSync(join(program, "node_modules")));

    // Stopped again: half an hour is too soon, unless the disk is nearly full.
    await d.daemon.stop(lead.id, "w1");
    await d.daemon.reclaimDisk(nothing, Date.now() + 31 * 60_000);
    assert.equal(reclaimed().length, 1);
    free = 10 * GB;
    await d.daemon.reclaimDisk(nothing, Date.now() + 31 * 60_000);
    assert.equal(reclaimed().length, 2);
    assert.equal(existsSync(program), false);
    assert.equal(
      readFileSync(
        join(w1, ".session", "reclaimed", "program.ignored", "local.db"),
        "utf8",
      ),
      "w1's local database",
    );

    // A folder left without its clone, holding only what the agent left: resumed, it's cloned into.
    put(join(program, ".claude", "notes.md"), "the agent's");
    await d.daemon.resume(lead.id, "w1");
    assert.ok(LIVE.has(agentByName(d.daemon.state, "w1")!.state));
    assert.equal(git(program, "symbolic-ref", "--short", "HEAD"), "project/x");
    assert.equal(readFileSync(join(program, "plan.md"), "utf8"), "plan");
    assert.equal(
      readFileSync(join(program, ".claude", "notes.md"), "utf8"),
      "the agent's",
    );
    assert.equal(
      readFileSync(join(program, "local.db"), "utf8"),
      "w1's local database",
    );
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("keepWork: an ended agent's unpushed branches and uncommitted changes go into the repository, and nothing of the clone's choosing runs", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-keep-"));
  try {
    const repo = bare(root, "app", {
      "README.md": "app",
      "src/a.ts": "a",
      ".gitignore": "node_modules/\n",
    });
    const clean = bare(root, "program", { "README.md": "p" });
    const agent = join(root, "agents", "alpha");
    git(root, "clone", "--quiet", repo, join(agent, "app"));
    git(root, "clone", "--quiet", clean, join(agent, "program"));
    const app = join(agent, "app");
    // A proposal pushed once, then a commit on it never pushed; a branch never pushed at all.
    git(app, "checkout", "--quiet", "-b", "proposal/alpha/1");
    put(join(app, "src", "a.ts"), "a, round one");
    git(app, "commit", "--quiet", "-am", "round one");
    git(app, "push", "--quiet", "origin", "proposal/alpha/1");
    put(join(app, "src", "a.ts"), "a, round two");
    git(app, "commit", "--quiet", "-am", "round two");
    git(app, "branch", "--quiet", "side", "main");
    git(app, "checkout", "--quiet", "side");
    put(join(app, "side.md"), "side");
    git(app, "add", "side.md");
    git(app, "commit", "--quiet", "-m", "side");
    git(app, "checkout", "--quiet", "proposal/alpha/1");
    // The round in progress: an edit, a new file, a staged one, dependencies, and a large file.
    put(join(app, "src", "a.ts"), "a, round three in progress");
    put(join(app, "src", "b.ts"), "b, new");
    put(join(app, "src", "c.ts"), "c, staged");
    git(app, "add", "src/c.ts");
    put(join(app, "node_modules", "p", "index.js"));
    writeFileSync(join(app, "data.bin"), Buffer.alloc(26 * 2 ** 20));
    // A filter the clone's config defines and its attributes name: git would run it on add.
    const marker = join(root, "filter-ran");
    git(app, "config", "filter.evil.clean", `touch ${marker}; cat`);
    put(join(app, ".gitattributes"), "* filter=evil\n");
    const before = git(app, "status", "--porcelain");
    const staged = git(app, "diff", "--cached", "--name-only");
    // git's own status runs the filter here, which is the point: forget that it did.
    rmSync(marker, { force: true });

    const kept = await keepWork(
      "alpha",
      agent,
      ["program", "app"],
      (r) => join(root, "repos", `${r}.git`),
      new Date("2026-12-12T07:38:55.123Z"),
    );
    const base = "refs/archive/ended/alpha/20261212T073855Z";
    assert.deepEqual(kept.map((k) => `${k.repo} ${k.ref}`).sort(), [
      `app ${base}/heads/proposal/alpha/1`,
      `app ${base}/heads/side`,
      `app ${base}/worktree`,
    ]);
    for (const k of kept) assert.equal(git(repo, "rev-parse", k.ref), k.sha);
    assert.equal(
      git(repo, "log", "-1", "--format=%s", `${base}/heads/proposal/alpha/1`),
      "round two",
    );
    assert.equal(git(repo, "show", `${base}/heads/side:side.md`), "side");
    // The working tree, committed onto HEAD: tracked edits, staged and new files, and nothing ignored or large.
    const wt = `${base}/worktree`;
    assert.equal(
      git(repo, "rev-parse", `${wt}^`),
      git(app, "rev-parse", "HEAD"),
    );
    assert.equal(
      git(repo, "show", `${wt}:src/a.ts`),
      "a, round three in progress",
    );
    assert.equal(git(repo, "show", `${wt}:src/b.ts`), "b, new");
    assert.equal(git(repo, "show", `${wt}:src/c.ts`), "c, staged");
    assert.equal(git(repo, "show", `${wt}:.gitattributes`), "* filter=evil");
    const files = git(repo, "ls-tree", "-r", "--name-only", wt).split("\n");
    assert.equal(
      files.some((f) => f.startsWith("node_modules/")),
      false,
    );
    assert.equal(files.includes("data.bin"), false);
    assert.equal(
      git(repo, "log", "-1", "--format=%an %s", wt),
      "platform Uncommitted work alpha left on proposal/alpha/1 when it ended, kept by the platform",
    );
    assert.match(
      kept.find((k) => k.ref === wt)!.what,
      /^uncommitted changes to 4 files on proposal\/alpha\/1, committed onto [0-9a-f]{7}$/,
    );
    // Nothing of the clone's ran, and the clone is as it was.
    assert.equal(existsSync(marker), false);
    assert.equal(git(app, "status", "--porcelain"), before);
    assert.equal(git(app, "diff", "--cached", "--name-only"), staged);
    rmSync(marker, { force: true });
    // Nor does reclaiming the folder later, which reads the same working tree.
    const r = await reclaim(
      agent,
      ["app"],
      (x) => join(root, "repos", `${x}.git`),
      () => true,
    );
    assert.match(r.kept[0]!.reason, /^uncommitted changes/);
    assert.equal(existsSync(marker), false);
    // A clean clone gives nothing.
    assert.equal(
      (
        await keepWork(
          "alpha",
          join(root, "agents", "alpha"),
          ["program"],
          (r) => join(root, "repos", `${r}.git`),
          new Date(),
        )
      ).length,
      0,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("sendKept: kept work goes to the repository's githost home as the agent's ended branches, one second apart, with only its token read", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-send-"));
  try {
    const repo = bare(root, "app", { "README.md": "app" });
    const agent = join(root, "agents", "alpha");
    const app = join(agent, "app");
    git(root, "clone", "--quiet", repo, app);
    git(app, "checkout", "--quiet", "-b", "side");
    put(join(app, "side.md"), "side");
    git(app, "add", "side.md");
    git(app, "commit", "--quiet", "-m", "side");
    put(join(app, "wip.md"), "in progress");
    // The home on a githost, standing in as a local bare repository under its owner's folder.
    const home = join(root, "githost", "app.git");
    git(root, "init", "--quiet", "--bare", home);
    git(home, "fetch", "--quiet", repo, "+refs/heads/*:refs/heads/*");
    put(join(agent, ".githost", "token"), "ght_alpha\n");
    // A config of the agent's that would run a command if anything read it.
    const marker = join(root, "helper-ran");
    put(
      join(agent, ".githost", "gitconfig"),
      `[credential]\n\thelper = !touch ${marker}\n`,
    );
    const when = new Date("2026-12-16T08:25:15.000Z");
    const kept = await keepWork(
      "alpha",
      agent,
      ["app"],
      (r) => join(root, "repos", `${r}.git`),
      when,
    );
    assert.equal(kept.length, 2);
    const sent = await sendKept(
      kept,
      "alpha",
      agent,
      (r) => join(root, "repos", `${r}.git`),
      (r) => (r === "app" ? home : null),
      when,
    );
    assert.deepEqual(
      sent.map((k) => k.sent ?? "").sort((a, b) => a.localeCompare(b)),
      [
        "refs/heads/ended/githost/alpha/20261216T082515Z",
        "refs/heads/ended/githost/alpha/20261216T082516Z",
      ],
    );
    for (const k of sent) assert.equal(git(home, "rev-parse", k.sent!), k.sha);
    assert.equal(existsSync(marker), false);
    // No token, nothing sent; a repository with no home stays as kept.
    rmSync(join(agent, ".githost", "token"));
    const unsent = await sendKept(
      kept,
      "alpha",
      agent,
      (r) => join(root, "repos", `${r}.git`),
      () => home,
      when,
    );
    assert.equal(
      unsent.every((k) => k.sent === undefined),
      true,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("keepWork: a retired agent's unpushed work reaches its supervisor's answer, the log, and any agent's fetch", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-keep-daemon-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const lead = programLead(d.daemon.state)!;
    await d.daemon.spawn(lead.id, {
      name: "w1",
      brief: "b",
      goal: "g",
      budget: 2,
    });
    const w1 = join(root, "agents", "w1", "program");
    put(join(w1, "notes", "w1.md"), "half a finding");

    const answer = await d.daemon.retire(lead.id, "w1");
    assert.match(
      answer,
      /^Retired w1; its reports now report to lead\. It left work it hadn't pushed, which the platform kept: program `refs\/archive\/ended\/w1\/\d{8}T\d{6}Z\/worktree` \(uncommitted changes to 1 file on main, committed onto [0-9a-f]{7}\)\. Fetch a ref by name to read it\.$/,
    );
    const e = d.daemon.store
      .events()
      .find((x): x is EventOf<"work.kept"> => x.type === "work.kept");
    assert.equal(e?.data.id, agentByName(d.daemon.state, "w1")!.id);
    const ref = e.data.kept[0]!.ref;

    // A successor fetches it through the platform's git server, as any agent can.
    await d.daemon.spawn(lead.id, {
      name: "w2",
      brief: "b",
      goal: "g",
      budget: 2,
    });
    const w2 = join(root, "agents", "w2");
    const env = {
      env: { ...ENV, GIT_CONFIG_GLOBAL: join(w2, ".session", "gitconfig") },
    };
    await gitAsync(join(w2, "program"), "fetch", "--quiet", "origin", ref, env);
    assert.equal(
      await gitAsync(
        join(w2, "program"),
        "show",
        "FETCH_HEAD:notes/w1.md",
        env,
      ),
      "half a finding",
    );
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("reclaim: under disk pressure, idle agents' build output goes, largest first, until enough is free, and none that a process uses", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reclaim-idle-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const lead = programLead(d.daemon.state)!;
    await d.daemon.spawn(lead.id, {
      name: "w1",
      brief: "b",
      goal: "g",
      budget: 2,
    });
    await d.daemon.spawn(lead.id, {
      name: "w2",
      brief: "b",
      goal: "g",
      budget: 2,
    });
    const w1 = join(root, "agents", "w1");
    const w2 = join(root, "agents", "w2");
    // lsof reports real paths: the temporary folder is behind a link on macOS.
    const real = (p: string) => join(realpathSync(root), relative(root, p));
    const sized = (path: string, mb: number) => {
      mkdirSync(path, { recursive: true });
      writeFileSync(
        join(path, "CACHEDIR.TAG"),
        "Signature: 8a477f597d28d172789f06886806bc55",
      );
      writeFileSync(join(path, "blob"), Buffer.alloc(mb * MB, 1));
    };
    const crate = (dir: string) => {
      put(join(dir, "Cargo.toml"), "[package]");
      put(join(dir, "src", "main.rs"), "fn main() {}");
      put(
        join(dir, ".gitignore"),
        "target/\ntarget-*/\n.astro/\nnode_modules/\n",
      );
      git(dir, "init", "--quiet", "-b", "main");
      git(dir, "add", "-A");
      git(dir, "commit", "--quiet", "-m", "seed");
    };

    // app: build output of three sizes beside tracked files, uncommitted work and dependencies.
    const app = join(w1, "app");
    crate(app);
    put(join(app, "dist", "keep.js"), "tracked, though named like output");
    git(app, "add", "-A");
    git(app, "commit", "--quiet", "-m", "dist");
    put(
      join(app, "src", "main.rs"),
      "fn main() { /* edited, not committed */ }",
    );
    put(join(app, "notes.md"), "new, not committed");
    sized(join(app, "target"), 4);
    sized(join(app, "web", ".astro"), 2);
    sized(join(app, "web", "node_modules", ".cache"), 1);
    put(join(app, "web", "node_modules", "pkg", "index.js"), "a dependency");
    put(join(app, ".venv", "pyvenv.cfg"), "home = /usr/bin");
    // Three crates whose output a process is using: by a file open in it, as
    // cargo holds its lock; by a working directory in the crate, as a gate
    // script between steps; and by naming it, as rustc does where it writes.
    for (const c of ["locked", "between", "named"]) crate(join(w1, c));
    sized(join(w1, "locked", "target"), 6);
    sized(join(w1, "between", "target"), 5);
    sized(join(w1, "named", "target-ci"), 3);
    // A test run in the temporary folder with two trees side by side: it works
    // in one, and still needs what the other has built.
    const run = join(w1, "tmp", "upgrade-1");
    crate(join(run, "from"));
    sized(join(run, "from", "target"), 7);
    // w2 is working: its output is never touched, however large.
    crate(join(w2, "big"));
    sized(join(w2, "big", "target"), 10);

    const snap: Snapshot = {
      all: new Map<number, Proc>([
        [501, { pid: 501, ppid: 1, ageMs: 0, command: "cargo build" }],
        [
          502,
          { pid: 502, ppid: 1, ageMs: 0, command: "/bin/zsh -c ./gate.sh" },
        ],
        [
          503,
          {
            pid: 503,
            ppid: 1,
            ageMs: 0,
            command: `rustc --crate-name named --out-dir ${join(w1, "named", "target-ci")}/debug/deps src/main.rs`,
          },
        ],
        // Names a folder whose name begins with another's: not a use of that one.
        [
          504,
          {
            pid: 504,
            ppid: 1,
            ageMs: 0,
            command: `ls ${join(app, "target")}-old`,
          },
        ],
        [505, { pid: 505, ppid: 1, ageMs: 0, command: "node upgrade.ts" }],
      ]),
      byAgent: new Map(),
      open: [
        { pid: 501, path: real(join(w1, "locked")), cwd: true },
        {
          pid: 501,
          path: real(join(w1, "locked", "target", "debug", ".cargo-lock")),
          cwd: false,
        },
        { pid: 502, path: real(join(w1, "between", "src")), cwd: true },
        { pid: 504, path: real(app), cwd: false },
        { pid: 505, path: real(join(run, "to")), cwd: true },
      ],
    };
    const processes: Processes = {
      list: async () => snap,
      withFiles: async () => snap,
      kill: async () => {},
    };

    // Free space as the removals move it.
    const sizes: Array<[string, number]> = [
      [join(app, "target"), 4],
      [join(app, "web", ".astro"), 2],
      [join(app, "web", "node_modules", ".cache"), 1],
      [join(w1, "locked", "target"), 6],
      [join(w1, "between", "target"), 5],
      [join(w1, "named", "target-ci"), 3],
      [join(run, "from", "target"), 7],
      [join(w2, "big", "target"), 10],
    ];
    const freed = () =>
      sizes.reduce((n, [p, mb]) => n + (existsSync(p) ? 0 : mb), 0) * MB;
    let base = PRESSURE_BYTES + GB;
    d.daemon.freeSpace = async () => base + freed();
    d.daemon.relief = 4 * MB;
    d.daemon.setState(agentByName(d.daemon.state, "w1")!.id, "idle");
    const reclaimed = () =>
      d.daemon.store
        .events()
        .filter(
          (e): e is EventOf<"disk.reclaimed"> => e.type === "disk.reclaimed",
        );
    const told = () =>
      d.daemon.state.messages.filter(
        (m) =>
          m.from === "platform" &&
          m.to.includes("w1") &&
          m.text.startsWith("The disk was nearly full"),
      );

    // Without pressure, nothing goes; nor under pressure without a reading of processes.
    d.daemon.processes = processes;
    await d.daemon.reclaimDisk(nothing);
    d.daemon.processes = null;
    base = PRESSURE_BYTES - MB;
    await d.daemon.reclaimDisk(nothing);
    assert.deepEqual(reclaimed(), []);
    assert.ok(existsSync(join(app, "target", "blob")));

    // Under pressure, short of the goal by 5 MB: the largest that nothing
    // uses, then the next, and no more once enough is free.
    d.daemon.processes = processes;
    const t0 = Date.now();
    await d.daemon.reclaimDisk(nothing, t0);
    const [e, ...more] = reclaimed();
    assert.ok(e);
    assert.deepEqual(more, []);
    assert.equal(e.data.id, agentByName(d.daemon.state, "w1")!.id);
    assert.equal(e.data.idle, true);
    assert.deepEqual(
      e.data.removed.map((r) => `${r.kind} ${r.path}`),
      ["build app/target", "build app/web/.astro"],
    );
    assert.ok(e.data.removed[0]!.bytes >= 4 * MB);
    assert.deepEqual(e.data.kept, []);
    assert.deepEqual(e.data.free, {
      before: PRESSURE_BYTES - MB,
      after: PRESSURE_BYTES + 5 * MB,
    });
    const inUse = Object.fromEntries(e.data.inUse!.map((u) => [u.path, u.by]));
    assert.deepEqual(Object.keys(inUse).sort(), [
      "between/target",
      "locked/target",
      "named/target-ci",
      "tmp/upgrade-1/from/target",
    ]);
    assert.match(
      inUse["locked/target"]!,
      /^pid 501 cargo build \(open file\)$/,
    );
    assert.match(inUse["between/target"]!, /^pid 502 .*\(working directory\)$/);
    assert.match(
      inUse["named/target-ci"]!,
      /^pid 503 rustc .*\(command line\)$/,
    );
    assert.equal(
      inUse["tmp/upgrade-1/from/target"],
      "pid 505 node upgrade.ts (working directory)",
    );
    assert.equal(existsSync(join(app, "target")), false);
    assert.equal(existsSync(join(app, "web", ".astro")), false);
    assert.equal(existsSync(join(w1, ".reclaiming")), false);
    // What was in use, what wasn't needed, dependencies and work all stay.
    for (const f of [
      "locked/target/blob",
      "between/target/blob",
      "named/target-ci/blob",
      "tmp/upgrade-1/from/target/blob",
      "app/web/node_modules/.cache/blob",
      "app/web/node_modules/pkg/index.js",
      "app/.venv/pyvenv.cfg",
      "app/dist/keep.js",
      "app/notes.md",
    ]) {
      assert.ok(existsSync(join(w1, f)), f);
    }
    assert.equal(
      readFileSync(join(app, "src", "main.rs"), "utf8"),
      "fn main() { /* edited, not committed */ }",
    );
    assert.equal(
      git(app, "status", "--porcelain"),
      "M src/main.rs\n?? .venv/\n?? notes.md",
    );
    assert.ok(existsSync(join(w2, "big", "target", "blob")));
    // w1 hears what went, in one line.
    const [m] = told();
    assert.ok(m);
    assert.match(
      m.text,
      /^The disk was nearly full, so the platform removed from your folder build output nothing was using: app\/target \(4 MB\), app\/web\/\.astro \(2 MB\)\. Your next build there starts cold\.$/,
    );

    // Still pressed: the next pass waits ten minutes, then takes what nothing uses any more.
    base = PRESSURE_BYTES - 27 * MB;
    await d.daemon.reclaimDisk(nothing, t0 + 60_000);
    assert.equal(reclaimed().length, 1);
    snap.open = [];
    snap.all.clear();
    await d.daemon.reclaimDisk(nothing, t0 + 11 * 60_000);
    assert.equal(reclaimed().length, 2);
    assert.deepEqual(
      reclaimed()[1]!.data.removed.map((r) => r.path),
      [
        "tmp/upgrade-1/from/target",
        "locked/target",
        "between/target",
        "named/target-ci",
        "app/web/node_modules/.cache",
      ],
    );
    assert.ok(existsSync(join(app, "web", "node_modules", "pkg", "index.js")));
    assert.ok(existsSync(join(w2, "big", "target", "blob")));
    assert.equal(told().length, 2);
    assert.ok(LIVE.has(agentByName(d.daemon.state, "w1")!.state));
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

/** Has `server` listen on the socket `name` in `dir`, bound by its name alone as a session's sandbox does: the whole path may be longer than a socket's may be. */
async function listenAt(
  server: Server,
  dir: string,
  name: string,
): Promise<void> {
  const from = process.cwd();
  process.chdir(dir);
  server.listen(name);
  process.chdir(from);
  await once(server, "listening");
}

void test("reclaim: near full, working agents' build output goes too, and what their temporary folders held untouched for hours, but nothing a process uses", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-reclaim-critical-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  const server = createServer();
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const lead = programLead(d.daemon.state)!;
    await d.daemon.spawn(lead.id, {
      name: "w1",
      brief: "b",
      goal: "g",
      budget: 2,
    });
    const w1 = join(root, "agents", "w1");
    const real = (p: string) => join(realpathSync(root), relative(root, p));
    const sized = (path: string, mb: number) => {
      mkdirSync(path, { recursive: true });
      writeFileSync(
        join(path, "CACHEDIR.TAG"),
        "Signature: 8a477f597d28d172789f06886806bc55",
      );
      writeFileSync(join(path, "blob"), Buffer.alloc(mb * MB, 1));
    };
    const crate = (dir: string) => {
      put(join(dir, "Cargo.toml"), "[package]");
      put(join(dir, ".gitignore"), "target/\n");
      git(dir, "init", "--quiet", "-b", "main");
      git(dir, "add", "-A");
      git(dir, "commit", "--quiet", "-m", "seed");
    };
    // Sets everything at and under a path to `ms` ago.
    const age = (path: string, ms: number) => {
      const t = (Date.now() - ms) / 1000;
      const walk = (p: string) => {
        if (lstatSync(p).isDirectory())
          for (const n of readdirSync(p)) walk(join(p, n));
        utimesSync(p, t, t);
      };
      walk(path);
    };

    // idle: its session sits in the crate, as every agent's does; busy: a
    // command of its session is working there.
    crate(join(w1, "idle"));
    sized(join(w1, "idle", "target"), 3);
    crate(join(w1, "busy"));
    sized(join(w1, "busy", "target"), 2);
    const tmp = join(w1, "tmp");
    sized(join(tmp, "miniflare-old"), 12);
    age(join(tmp, "miniflare-old"), STALE_TMP_MS + 60_000);
    // A scratch clone left with build output in it: taken whole, once.
    crate(join(tmp, "scratch"));
    sized(join(tmp, "scratch", "target"), 11);
    age(join(tmp, "scratch"), STALE_TMP_MS + 60_000);
    // Old, but one file changed lately: kept.
    put(join(tmp, "touched", "blob"), "x".repeat(11 * MB));
    age(join(tmp, "touched"), STALE_TMP_MS + 60_000);
    put(join(tmp, "touched", "new.txt"), "just now");
    // Old, but a process has a file open in it: kept.
    put(join(tmp, "held", "blob"), "x".repeat(11 * MB));
    age(join(tmp, "held"), STALE_TMP_MS + 60_000);
    // Old, but small: kept, as a session's own settings are.
    put(join(tmp, "own", "command.gitconfig"), "[http]");
    age(join(tmp, "own"), STALE_TMP_MS + 60_000);
    // Old, but a server listens on a socket in it: kept.
    put(join(tmp, "served", "blob"), "x".repeat(11 * MB));
    await listenAt(server, join(tmp, "served"), "s.sock");
    age(join(tmp, "served"), STALE_TMP_MS + 60_000);

    // What a cut-off fetch left in a clone goes, though a command works there;
    // one still being written stays.
    const packs = join(w1, "busy", ".git", "objects", "pack");
    put(join(packs, "tmp_pack_old"), "x".repeat(5 * MB));
    age(join(packs, "tmp_pack_old"), STALE_TMP_MS + 60_000);
    put(join(packs, "tmp_pack_new"), "x".repeat(MB));

    const session = 601;
    const snap: Snapshot = {
      all: new Map<number, Proc>([
        [
          session,
          { pid: session, ppid: process.pid, ageMs: 0, command: "claude" },
        ],
        [
          602,
          { pid: 602, ppid: session, ageMs: 0, command: "/bin/zsh -c make" },
        ],
        [603, { pid: 603, ppid: session, ageMs: 0, command: "tail -f log" }],
      ]),
      byAgent: new Map([["w1", [session, 602, 603]]]),
      open: [
        { pid: session, path: real(join(w1, "idle")), cwd: true },
        { pid: 602, path: real(join(w1, "busy")), cwd: true },
        { pid: 603, path: real(join(tmp, "held", "blob")), cwd: false },
      ],
    };
    d.daemon.processes = {
      list: async () => snap,
      withFiles: async () => snap,
      kill: async () => {},
    };
    const sizes: Array<[string, number]> = [
      [join(w1, "idle", "target"), 3],
      [join(w1, "busy", "target"), 2],
      [join(tmp, "miniflare-old"), 12],
      [join(tmp, "scratch"), 11],
      [join(tmp, "touched"), 11],
      [join(tmp, "held"), 11],
      [join(tmp, "served"), 11],
      [join(packs, "tmp_pack_old"), 5],
      [join(packs, "tmp_pack_new"), 1],
    ];
    const freed = () =>
      sizes.reduce((n, [p, mb]) => n + (existsSync(p) ? 0 : mb), 0) * MB;
    const base = PRESSURE_BYTES - MB;
    d.daemon.freeSpace = async () => base + freed();
    d.daemon.relief = 100 * MB;
    d.daemon.setState(agentByName(d.daemon.state, "w1")!.id, "working");
    const reclaimed = () =>
      d.daemon.store
        .events()
        .filter(
          (e): e is EventOf<"disk.reclaimed"> => e.type === "disk.reclaimed",
        );

    // Pressed but not near full: a working agent's folder isn't touched.
    d.daemon.critical = base - GB;
    const t0 = Date.now();
    await d.daemon.reclaimDisk(nothing, t0);
    assert.deepEqual(reclaimed(), []);

    // Near full: what nothing uses goes, largest first; a session sitting in a
    // crate doesn't keep its output, a command working there does. It comes a
    // minute after the last pass, not waiting for the next one's turn.
    d.daemon.critical = base + GB;
    await d.daemon.reclaimDisk(nothing, t0 + 60_000);
    const [e, ...more] = reclaimed();
    assert.ok(e);
    assert.deepEqual(more, []);
    assert.deepEqual(
      e.data.removed.map((r) => `${r.kind} ${r.path}`),
      [
        "tmp tmp/miniflare-old",
        "tmp tmp/scratch",
        "tmp busy/.git/objects/pack/tmp_pack_old",
        "build idle/target",
      ],
    );
    assert.deepEqual(e.data.inUse?.map((u) => u.path).sort(), [
      "busy/target",
      "tmp/held",
    ]);
    for (const f of [
      "busy/target/blob",
      "busy/.git/objects/pack/tmp_pack_new",
      "tmp/held/blob",
      "tmp/touched/blob",
      "tmp/touched/new.txt",
      "tmp/own/command.gitconfig",
      "tmp/served/blob",
      "tmp/served/s.sock",
      "idle/Cargo.toml",
    ])
      assert.ok(existsSync(join(w1, f)), f);
    const [m] = d.daemon.state.messages.filter(
      (x) => x.from === "platform" && x.to.includes("w1"),
    );
    assert.ok(m);
    assert.match(
      m.text,
      /^The disk was nearly full, so the platform removed from your folder build output nothing was using: idle\/target \(3 MB\); and temporary files nothing had touched for 3 hours: tmp\/miniflare-old \(12 MB\), tmp\/scratch \(11 MB\), busy\/.git\/objects\/pack\/tmp_pack_old \(5 MB\)\. Your next build there starts cold\.$/,
    );

    // Each folder gives up its own as soon as it's looked through, so a pass
    // that has enough from the first leaves the next alone, though it has more.
    await d.daemon.spawn(lead.id, {
      name: "w2",
      brief: "b",
      goal: "g",
      budget: 2,
    });
    const w2 = join(root, "agents", "w2");
    d.daemon.setState(agentByName(d.daemon.state, "w2")!.id, "working");
    crate(join(w2, "big"));
    sized(join(w2, "big", "target"), 8);
    sizes.push([join(w2, "big", "target"), 8]);
    sized(join(w1, "idle", "target"), 3);
    d.daemon.pressure = base + freed() + 3 * MB;
    d.daemon.relief = 0;
    await d.daemon.reclaimDisk(nothing, t0 + 3600_000);
    assert.deepEqual(
      reclaimed()
        .slice(1)
        .flatMap((r) => r.data.removed.map((x) => x.path)),
      ["idle/target"],
    );
    assert.ok(existsSync(join(w2, "big", "target", "blob")));
  } finally {
    server.close();
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});
