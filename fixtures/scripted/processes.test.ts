// Processes agents leave behind: the platform knows an agent's processes by
// the TMPDIR in their environment, not by anything a command line mentions.
// Of a live agent's, it ends only the trees no session holds; of a stopped
// agent's, all of them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDaemon, type Script } from "../../packages/daemon/src/index.ts";
import {
  MachineProcesses,
  allOf,
  parseElapsed,
  strays,
  usersOf,
  type Proc,
  type Processes,
  type Snapshot,
} from "../../packages/daemon/src/processes.ts";
import { programLead } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const idle: Script = (ctx) =>
  new Promise<void>((r) => ctx.signal.addEventListener("abort", () => r()));
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const min = 60_000;
const proc = (
  pid: number,
  ppid: number,
  ageMin: number,
  command: string,
): Proc => ({ pid, ppid, ageMs: ageMin * min, command });
const snapshot = (
  procs: Proc[],
  byAgent: Record<string, number[]>,
): Snapshot => ({
  all: new Map(procs.map((p) => [p.pid, p])),
  byAgent: new Map(Object.entries(byAgent)),
});
const pids = (ps: Proc[]): number[] =>
  ps.map((p) => p.pid).sort((a, b) => a - b);

void test("processes: elapsed times as ps prints them", () => {
  assert.equal(parseElapsed("00:07"), 7_000);
  assert.equal(parseElapsed("12:34"), (12 * 60 + 34) * 1000);
  assert.equal(parseElapsed("01:02:03"), (3600 + 120 + 3) * 1000);
  assert.equal(parseElapsed("2-01:00:00"), 49 * 3600 * 1000);
});

void test("processes: which trees are strays", () => {
  const snap = snapshot(
    [
      // The agent's session, and a command it holds.
      proc(100, 50, 90, "/Users/x/.local/bin/claude --model opus"),
      proc(101, 100, 90, "/bin/zsh -c npm test"),
      proc(102, 101, 90, "node test.js"),
      // A server whose command ended: marked, left to launchd, with a child.
      proc(200, 1, 45, "node scripts/serve.mjs"),
      proc(201, 200, 45, "workerd serve"),
      // The same, but recent.
      proc(300, 1, 5, "node scripts/serve.mjs"),
      // A shell left behind: unmarked (a system binary), its child marked.
      proc(400, 1, 60, "/bin/zsh -c (npm run dev &)"),
      proc(401, 400, 60, "node dev.mjs"),
      // An unmarked app at the top, such as a terminal: never the agent's.
      proc(500, 1, 600, "/Applications/Terminal.app/Contents/MacOS/Terminal"),
      proc(501, 500, 600, "/usr/bin/login -pf x"),
      proc(502, 501, 60, "node leftover.js"),
      // A system shell at the top that holds a Claude Code session: not the agent's.
      proc(600, 1, 600, "/bin/zsh -l"),
      proc(601, 600, 600, "/Users/x/.local/bin/claude"),
      proc(602, 600, 60, "node other.js"),
      // A background session, which runs a version Claude Code installed, here
      // under a system shell at launchd: missing it would take the session too.
      proc(699, 1, 600, "/bin/zsh -l"),
      proc(
        700,
        699,
        600,
        "/Users/x/.local/share/claude/versions/2.1.345 --resume s.jsonl",
      ),
      proc(701, 700, 60, "/bin/zsh -c gate"),
      proc(702, 701, 60, "node gate.mjs"),
    ],
    { alpha: [101, 102, 200, 201, 300, 401, 502, 602, 702] },
  );
  assert.deepEqual(pids(strays(snap, "alpha", 30 * min)), [200, 201, 400, 401]);
  assert.deepEqual(pids(strays(snap, "alpha", 0)), [200, 201, 300, 400, 401]);
  // A stopped agent's: everything marked, what it started, and its strays.
  assert.deepEqual(
    pids(allOf(snap, "alpha")),
    [101, 102, 200, 201, 300, 400, 401, 502, 602, 702],
  );
});

void test("processes: an agent's are told by its TMPDIR, and a stray is found on this machine", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-procs-"));
  const agents = join(root, "agents");
  mkdirSync(join(agents, "alpha", "tmp"), { recursive: true });
  const env = { ...process.env, TMPDIR: join(agents, "alpha", "tmp") };
  const wait = "setTimeout(() => {}, 300000)";
  // An orphan: the shell exits and leaves its background node to launchd.
  const sh = spawn(
    "/bin/sh",
    ["-c", `"${process.execPath}" -e '${wait}' >/dev/null 2>&1 & echo $!`],
    { env, stdio: ["ignore", "pipe", "ignore"] },
  );
  const orphan = await new Promise<number>((r) =>
    sh.stdout.on("data", (d) => r(Number(String(d).trim()))),
  );
  // Held: a child of this test.
  const held = spawn(process.execPath, ["-e", wait], { env, stdio: "ignore" });
  // Not an agent's: it only mentions an agent's folder.
  const mention = spawn(
    process.execPath,
    ["-e", wait, `TMPDIR=${join(agents, "beta", "tmp")}`],
    { stdio: "ignore" },
  );
  try {
    await new Promise((r) => setTimeout(r, 1000));
    const machine = new MachineProcesses(agents);
    const snap = await machine.list();
    assert.deepEqual([...snap.byAgent.keys()], ["alpha"]);
    assert.deepEqual(
      snap.byAgent.get("alpha")!.sort((a, b) => a - b),
      [orphan, held.pid!].sort((a, b) => a - b),
    );
    assert.equal(snap.all.get(orphan)!.ppid, 1);
    const stray = strays(snap, "alpha", 0);
    assert.deepEqual(pids(stray), [orphan]);
    await machine.kill(stray.map((p) => p.pid));
    assert.equal(alive(orphan), false);
    assert.equal(alive(held.pid!), true);
  } finally {
    if (alive(orphan)) process.kill(orphan, "SIGKILL");
    held.kill("SIGKILL");
    mention.kill("SIGKILL");
    rmSync(root, { recursive: true, force: true });
  }
});

void test("processes: a live agent hears what was stopped; a stopped agent's are all ended", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-sweep-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const snap = snapshot(
      [
        proc(500, 400, 90, "/Users/x/.local/bin/claude"),
        proc(501, 1, 45, "node scripts/serve.mjs"),
        proc(502, 501, 45, "workerd serve"),
        proc(503, 1, 2, "node scripts/serve.mjs"),
        proc(504, 500, 45, "/bin/zsh -c gate"),
      ],
      { lead: [501, 502, 503, 504] },
    );
    const killed: number[][] = [];
    const fake: Processes = {
      list: async () => snap,
      withFiles: async () => snap,
      kill: async (ps) => void killed.push([...ps].sort((a, b) => a - b)),
    };
    d.daemon.processes = fake;
    // A daemon up for an hour: only what outlived its command by 30 minutes goes.
    d.daemon.startedAt = Date.now() - 60 * min;
    await d.daemon.sweepProcesses(30 * min);
    assert.deepEqual(killed, [[501, 502]]);
    const told = d.daemon.state.messages.filter(
      (m) =>
        m.to.includes("lead") &&
        /The platform stopped 2 processes/.test(m.text),
    );
    assert.equal(told.length, 1);
    assert.match(told[0]!.text, /pid 501, 45 min: node scripts\/serve\.mjs/);
    assert.doesNotMatch(told[0]!.text, /pid 502/);

    await d.daemon.stopAll("test");
    assert.notEqual(programLead(d.daemon.state)!.state, "running");
    killed.length = 0;
    const before = d.daemon.state.messages.length;
    await d.daemon.sweepProcesses(30 * min);
    assert.deepEqual(killed, [[501, 502, 503, 504]]);
    assert.equal(d.daemon.state.messages.length, before);
  } finally {
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("processes: what is using a folder, read from this machine", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ap-users-")));
  const crate = join(root, "crate");
  const target = join(crate, "target");
  for (const d of [
    join(target, "debug"),
    join(crate, "src"),
    join(root, "other", "target"),
  ])
    mkdirSync(d, { recursive: true });
  writeFileSync(join(target, "debug", ".cargo-lock"), "");
  const wait = "setTimeout(() => {}, 300000)";
  // A file held open under target, as cargo holds its lock.
  const holder = spawn(
    process.execPath,
    [
      "-e",
      `require('fs').openSync(${JSON.stringify(join(target, "debug", ".cargo-lock"))}, 'r'); ${wait}`,
    ],
    { stdio: "ignore" },
  );
  // Working in the crate, between steps of a build.
  const between = spawn(process.execPath, ["-e", wait], {
    cwd: join(crate, "src"),
    stdio: "ignore",
  });
  // Naming target on its command line, as rustc names where it writes.
  const naming = spawn(
    process.execPath,
    ["-e", wait, "--", `--out-dir=${target}/debug/deps`],
    { stdio: "ignore" },
  );
  // Working beside the crate, in another, and naming a folder whose name begins with target's: none of target's business.
  const beside = spawn(process.execPath, ["-e", wait, `${target}-old`], {
    cwd: join(root, "other"),
    stdio: "ignore",
  });
  try {
    await new Promise((r) => setTimeout(r, 1000));
    const snap = await new MachineProcesses(join(root, "agents")).withFiles();
    assert.ok(
      snap.open!.some(
        (f) => f.pid === between.pid && f.cwd && f.path === join(crate, "src"),
      ),
    );
    const users = usersOf(snap, [target], [crate]);
    assert.deepEqual(
      users.map((u) => `${u.pid} ${u.how}`).sort(),
      [
        `${holder.pid} open file`,
        `${between.pid} working directory`,
        `${naming.pid} command line`,
      ].sort(),
    );
    assert.deepEqual(
      usersOf(
        snap,
        [join(root, "other", "target")],
        [join(root, "other", "target")],
      ),
      [],
    );
    // Without a reading of open files, nothing says a folder is unused.
    assert.ok(
      usersOf({ all: snap.all, byAgent: snap.byAgent }, [target], [crate])
        .length > 3,
    );
  } finally {
    for (const p of [holder, between, naming, beside]) p.kill("SIGKILL");
    rmSync(root, { recursive: true, force: true });
  }
});

void test("processes: after a restart, what a session inside the daemon left behind goes at once", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-sweep-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    const snap = snapshot(
      [
        // Left behind when the last daemon, and the session inside it, ended.
        proc(601, 1, 12, "node scripts/serve.mjs"),
        proc(602, 601, 12, "workerd serve"),
        // Started since this daemon did, and still within its grace.
        proc(603, 1, 2, "node scripts/serve.mjs"),
      ],
      { lead: [601, 602, 603] },
    );
    const killed: number[][] = [];
    d.daemon.processes = {
      list: async () => snap,
      withFiles: async () => snap,
      kill: async (ps) => void killed.push([...ps].sort((a, b) => a - b)),
    };
    d.daemon.startedAt = Date.now() - 5 * min;
    await d.daemon.sweepProcesses(30 * min);
    assert.deepEqual(killed, [[601, 602]]);
  } finally {
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});
