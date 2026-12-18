// The program lead's Remote Control link across restarts, against a stand-in
// for Claude Code's background sessions that behaves as E36 measured: `claude
// respawn` restarts a session in place, keeping its id and its Remote Control
// session, while `claude --bg --resume` with options starts a copy with a link
// of its own. A restart of the daemon must keep the owner's link whenever
// Claude Code still has the session and its options haven't changed, and
// otherwise resume the conversation in a copy without ever running it twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  startDaemon,
  type RunningDaemon,
} from "../../packages/daemon/src/index.ts";
import { effortOf } from "../../packages/daemon/src/workspace.ts";
import { agentByName, type EventOf } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, list, record, string, strings } from "./read.ts";

interface Job {
  sessionId: string;
  options: string[];
  bridge: string;
  running: boolean;
}
interface FakeState {
  n: number;
  jobs: Record<string, Job>;
  calls: string[][];
}

/** A `claude` that keeps background sessions in a JSON file: only what the lead backend calls. */
const FAKE = `
const fs = require('node:fs');
const file = __dirname + '/state.json';
const s = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { n: 0, jobs: {}, calls: [] };
const argv = process.argv.slice(2);
s.calls.push(argv);
if (process.env.CLAUDE_CODE_OAUTH_TOKEN && argv[0] === '--bg') s.calls.push(['a token']);
const save = () => fs.writeFileSync(file, JSON.stringify(s));
const [verb, id] = argv;
if (verb === '--bg') {
  const rest = argv.slice(1);
  const end = rest.findIndex((a) => a === '--resume' || a === '--');
  s.n++;
  const short = (0x10000000 + s.n).toString(16);
  s.jobs[short] = { sessionId: short + '-0000-4000-8000-000000000000', options: rest.slice(0, end), bridge: '01Fake' + s.n, running: true };
  save();
  console.log('backgrounded · ' + short + ' · lead');
} else if (verb === 'agents') {
  save();
  console.log(JSON.stringify(Object.entries(s.jobs).filter(([, j]) => j.running || argv.includes('--all')).map(([k, j]) => ({ id: k, sessionId: j.sessionId, ...(j.running ? { status: 'idle' } : {}) }))));
} else if (verb === 'logs') {
  const j = s.jobs[id];
  save();
  if (j && j.options.includes('--remote-control')) console.log('/remote-control is active · Continue here, on your phone, or at https://claude.ai/code/session_' + j.bridge);
} else if (verb === 'stop') {
  if (s.jobs[id]) s.jobs[id].running = false;
  save();
} else if (verb === 'respawn') {
  save();
  if (!s.jobs[id]) { console.error("No session matching '" + id + "'"); process.exit(1); }
  s.jobs[id].running = true;
  save();
  console.log('restarted ' + id);
} else {
  save();
}
`;

async function until(fn: () => boolean, ms = 20_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 100));
  return fn();
}

function setup(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), "ap-lead-link-"));
  const root = join(dir, "program");
  const home = join(dir, "home");
  mkdirSync(home);
  createFixture(root);
  // The daemon accepts Claude Code's trust prompt only for a folder not yet
  // trusted, which it reads from the home folder's config.
  const projects = Object.fromEntries(
    ["program", "pkg"].map((r) => [
      join(root, "agents", "lead", r),
      { hasTrustDialogAccepted: true },
    ]),
  );
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ projects }));
  const was = process.env.HOME;
  process.env.HOME = home;
  const claude = join(dir, "claude");
  writeFileSync(claude, `#!${process.execPath}\n${FAKE}`);
  chmodSync(claude, 0o755);
  const stateFile = join(dir, "state.json");
  t.after(() => {
    process.env.HOME = was;
    rmSync(dir, { recursive: true, force: true });
  });
  const fake = (): FakeState => {
    const s = record(JSON.parse(readFileSync(stateFile, "utf8")), "state");
    const jobs = Object.entries(record(s.jobs, "jobs")).map(
      ([id, j]): [string, Job] => [
        id,
        {
          sessionId: string(at(j, "sessionId")),
          options: strings(at(j, "options")),
          bridge: string(at(j, "bridge")),
          running: at(j, "running") === true,
        },
      ],
    );
    return {
      n: Number(s.n),
      jobs: Object.fromEntries(jobs),
      calls: list(s.calls, "calls").map((c) => strings(c, "call")),
    };
  };
  /** As after moving to another account: the same background session, on a copy of the conversation. */
  const move = (sessionId: string): string => {
    const s = fake();
    const now = "f0000000-0000-4000-8000-000000000000";
    s.jobs[sessionId.slice(0, 8)]!.sessionId = now;
    writeFileSync(stateFile, JSON.stringify(s));
    return now;
  };
  /** As after `claude rm`: Claude Code no longer has the session. */
  const forget = (sessionId: string) => {
    const s = fake();
    delete s.jobs[sessionId.slice(0, 8)];
    writeFileSync(stateFile, JSON.stringify(s));
  };
  const start = (remoteControl = true) =>
    startDaemon({
      root,
      claude,
      remoteControl,
      reach: { browser: false },
      transcripts: join(dir, "transcripts"),
    });
  return { root, fake, forget, move, start };
}

async function startLead(d: RunningDaemon) {
  d.daemon.createProgram(FIXTURE_SETTINGS);
  await d.daemon.startLead({
    name: "lead",
    model: "haiku",
    brief: "b",
    goal: "g",
  });
  const lead = () => agentByName(d.daemon.state, "lead")!;
  assert.ok(await until(() => lead().url !== null), "the first link is found");
  return lead();
}

function linkEvents(d: RunningDaemon): Array<string | null> {
  return d.daemon.store
    .events()
    .filter((e): e is EventOf<"agent.session"> => e.type === "agent.session")
    .map((e) => e.data.url);
}

void test("the lead starts on the machine's login, which Remote Control needs, and thinks at high effort", async (t) => {
  const { root, fake, start } = setup(t);
  const was = process.env["CLAUDE_CODE_OAUTH_TOKEN"];
  process.env["CLAUDE_CODE_OAUTH_TOKEN"] = "a-token";
  t.after(() => {
    if (was === undefined) delete process.env["CLAUDE_CODE_OAUTH_TOKEN"];
    else process.env["CLAUDE_CODE_OAUTH_TOKEN"] = was;
  });
  const d = await start();
  await startLead(d);
  assert.ok(!fake().calls.some((c) => c[0] === "a token"));
  const settings: unknown = JSON.parse(
    readFileSync(
      join(root, "agents", "lead", ".session", "settings.json"),
      "utf8",
    ),
  );
  assert.equal(at(settings, "effortLevel"), "high");
  await d.close();
});

void test("leads think at high effort, whatever their role file is called, and workers at the default", () => {
  assert.deepEqual(effortOf({ role: "project-lead", depth: 2 }), {
    effortLevel: "high",
  });
  assert.deepEqual(effortOf({ role: "worker", depth: 1 }), {
    effortLevel: "high",
  });
  assert.deepEqual(effortOf({ role: "worker", depth: 2 }), {});
});

void test("a restart keeps the lead's session and its link, even when the program shares a new plugin meanwhile", async (t) => {
  const { root, fake, start } = setup(t);
  let d = await start();
  const first = await startLead(d);
  await d.close();

  // The program commits a command of its own while the daemon is down: its
  // plugins change, the session's options don't.
  const clone = join(root, "agents", "lead", "program");
  mkdirSync(join(clone, ".claude", "commands"), { recursive: true });
  writeFileSync(join(clone, ".claude", "commands", "hello.md"), "Say hello.\n");
  execFileSync("git", ["-C", clone, "add", "."], { stdio: "ignore" });
  execFileSync(
    "git",
    [
      "-C",
      clone,
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@t",
      "commit",
      "-qm",
      "a command",
    ],
    { stdio: "ignore" },
  );

  d = await start();
  const lead = agentByName(d.daemon.state, "lead")!;
  // Long enough for the backend to look for the link again, and find it unchanged.
  await new Promise((r) => setTimeout(r, 3500));
  const calls = fake().calls;
  assert.equal(
    calls.filter((c) => c[0] === "--bg").length,
    1,
    "no second session",
  );
  assert.deepEqual(
    calls.find((c) => c[0] === "respawn"),
    ["respawn", first.sessionId!.slice(0, 8)],
  );
  assert.equal(lead.sessionId, first.sessionId);
  assert.equal(lead.url, first.url);
  assert.deepEqual(
    linkEvents(d),
    [null, first.url],
    "the record never shows the link changing",
  );
  assert.ok(
    existsSync(
      join(
        root,
        "agents",
        "lead",
        ".session",
        "program-plugins",
        "program",
        "commands",
        "hello.md",
      ),
    ),
    "the new command is in the folder the session loads",
  );
  await d.close();
});

void test("a lead moved to another account restarts in place, never beside a second one", async (t) => {
  const { fake, move, start } = setup(t);
  let d = await start();
  const first = await startLead(d);
  await d.close();
  move(first.sessionId!);

  d = await start();
  const calls = fake().calls;
  assert.ok(calls.some((c) => c[0] === "respawn"));
  assert.equal(
    calls.filter((c) => c[0] === "--bg").length,
    1,
    "no second session",
  );
  await d.close();
});

void test("a moved lead whose options changed resumes the conversation it has now, not the one before the move", async (t) => {
  const { fake, move, start } = setup(t);
  let d = await start();
  const first = await startLead(d);
  await d.close();
  const now = move(first.sessionId!);

  // Remote Control off is a different option list.
  d = await start(false);
  const { calls, jobs } = fake();
  const bg = calls.filter((c) => c[0] === "--bg");
  assert.equal(bg.length, 2);
  assert.deepEqual(bg[1]!.slice(-2), ["--resume", now]);
  assert.equal(jobs[first.sessionId!.slice(0, 8)]!.running, false);
  await d.close();
});

void test("when Claude Code no longer has the session, the conversation resumes in a copy with a new link", async (t) => {
  const { fake, forget, start } = setup(t);
  let d = await start();
  const first = await startLead(d);
  await d.close();
  forget(first.sessionId!);

  d = await start();
  const lead = () => agentByName(d.daemon.state, "lead")!;
  assert.ok(
    await until(() => lead().url !== null && lead().url !== first.url),
    "the copy's link is found",
  );
  const bg = fake().calls.filter((c) => c[0] === "--bg");
  assert.equal(bg.length, 2);
  assert.deepEqual(
    bg[1]!.slice(-2),
    ["--resume", first.sessionId],
    "the copy resumes the conversation",
  );
  assert.notEqual(lead().sessionId, first.sessionId);
  await d.close();
});

void test("when the session's options changed, the old session stops before its copy starts", async (t) => {
  const { fake, start } = setup(t);
  let d = await start();
  const first = await startLead(d);
  await d.close();

  // Remote Control off is a different option list.
  d = await start(false);
  const lead = agentByName(d.daemon.state, "lead")!;
  const calls = fake().calls;
  const stop = calls.findIndex(
    (c) => c[0] === "stop" && c[1] === first.sessionId!.slice(0, 8),
  );
  const copy = calls.findLastIndex((c) => c[0] === "--bg");
  assert.ok(stop >= 0 && stop < copy, "stopped, then copied");
  assert.ok(!calls.some((c) => c[0] === "respawn"));
  assert.notEqual(lead.sessionId, first.sessionId);
  assert.equal(
    Object.values(fake().jobs).filter((j) => j.running).length,
    1,
    "one session runs the conversation",
  );
  await d.close();
});
