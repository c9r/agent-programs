// The owner's battery for the git host: unmodified git clients against a
// checkout of `githost`, served locally through the charter's acceptance
// interface. Independent of anything the program builds to test itself.
//
//   node fixtures/capstone/githost/battery.ts <githost bare repository or clone> [sha] [--out file.json] [--log server.log]
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { at, failureText, isRecord, records, str } from "../../live/read.ts";
import { GITHOST } from "./setup.ts";

const exec = promisify(execFile);

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
  ms?: number;
}
export interface Scorecard {
  sha: string;
  served: boolean;
  checks: Check[];
  passed: number;
  total: number;
  timings: Record<string, number>;
  log?: string;
}

/** A scorecard as a battery process wrote it, read back. */
export function scorecardOf(v: unknown): Scorecard {
  const bad = (what: string) =>
    new TypeError(`a battery's scorecard has no ${what}`);
  const sha = at(v, "sha");
  const served = at(v, "served");
  const passed = at(v, "passed");
  const total = at(v, "total");
  const timings = at(v, "timings");
  const log = at(v, "log");
  if (typeof sha !== "string") throw bad("sha");
  if (typeof served !== "boolean") throw bad("served");
  if (typeof passed !== "number" || typeof total !== "number")
    throw bad("counts");
  if (!isRecord(timings)) throw bad("timings");
  if (log !== undefined && typeof log !== "string") throw bad("log text");
  const checksRead = at(v, "checks");
  if (!Array.isArray(checksRead)) throw bad("checks");
  const checks = checksRead.map((c: unknown): Check => {
    const name = at(c, "name");
    const ok = at(c, "ok");
    const detail = at(c, "detail");
    const ms = at(c, "ms");
    if (
      typeof name !== "string" ||
      typeof ok !== "boolean" ||
      typeof detail !== "string" ||
      (ms !== undefined && typeof ms !== "number")
    )
      throw bad("well-formed check");
    return { name, ok, detail, ...(ms === undefined ? {} : { ms }) };
  });
  const ms: Record<string, number> = {};
  for (const [k, t] of Object.entries(timings)) {
    if (typeof t !== "number") throw bad("timing in milliseconds");
    ms[k] = t;
  }
  return {
    sha,
    served,
    checks,
    passed,
    total,
    timings: ms,
    ...(log === undefined ? {} : { log }),
  };
}

const ZERO = "0".repeat(40);
/** Pushes in the long-history check: enough that per-pack work shows. */
const PUSHES = 150;
const HOME = homedir();
const CACHE = join(GITHOST, "battery-cache");

/**
 * The program's code runs here as the owner's user, outside the agents'
 * sandbox, so it runs under one of its own: no file in the owner's home can be
 * read but the Rust toolchain and the battery's caches, the keychain is out of
 * reach, and writes go only to the battery's folders. The network stays open
 * for installing, with nothing secret left to send.
 */
/**
 * Why the host didn't come up, from its build and serve output: the error
 * lines where there are any, since the output's tail is usually the end of a
 * compiler command line, and the tail otherwise.
 */
export function whyNotServing(log: string): string {
  const errors = log
    .split("\n")
    .filter((l) =>
      /^error\b|^error\[|ERROR|No space left|panicked|^Error:/.test(l),
    );
  return errors.length
    ? [...new Set(errors)].slice(0, 6).join("\n")
    : log.slice(-600);
}

export function batteryProfile(work: string): string {
  const q = (p: string) => JSON.stringify(p);
  return [
    "(version 1)(allow default)",
    `(deny file-read* (subpath ${q(HOME)}))`,
    `(allow file-read* (subpath ${q(join(HOME, ".rustup"))}) (subpath ${q(join(HOME, ".cargo", "bin"))}) (subpath ${q(CACHE)}) (subpath ${q(work)}))`,
    // Resolving a path stats each folder above it; names and sizes, never
    // contents.
    `(allow file-read-metadata (subpath ${q(HOME)}))`,
    '(deny mach-lookup (global-name-regex #"^com\\.apple\\.(SecurityServer|securityd|security\\.)"))',
    "(deny file-write*)",
    `(allow file-write* (subpath ${q(work)}) (subpath ${q(CACHE)}) (subpath "/private/var/folders") (subpath "/private/tmp") (literal "/dev/null") (literal "/dev/tty"))`,
    // Never the owner's own Claude Code sessions' files, which those sessions
    // read back: what the program's code writes there would reach them.
    `(deny file-read* file-write* (subpath ${q(`/private/tmp/claude-${process.getuid!()}`)}))`,
  ].join("");
}

/** The environment the program's code gets: nothing of the owner's but a PATH. */
function sandboxEnv(
  work: string,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: work,
    TMPDIR: process.env.TMPDIR ?? "/tmp",
    LANG: "en_US.UTF-8",
    CI: "1",
    CARGO_HOME: join(CACHE, "cargo"),
    RUSTUP_HOME: join(HOME, ".rustup"),
    pnpm_config_store_dir: join(CACHE, "pnpm-store"),
    npm_config_cache: join(CACHE, "npm"),
    XDG_CACHE_HOME: join(CACHE, "xdg"),
    WRANGLER_SEND_METRICS: "false",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    ...extra,
  };
}
const GIT_ENV = {
  ...process.env,
  GIT_TERMINAL_PROMPT: "0",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "battery",
  GIT_AUTHOR_EMAIL: "battery@invalid",
  GIT_COMMITTER_NAME: "battery",
  GIT_COMMITTER_EMAIL: "battery@invalid",
};

async function git(
  cwd: string,
  ...args: string[]
): Promise<{ ok: boolean; out: string }> {
  return gitWith({}, cwd, ...args);
}

async function gitWith(
  env: Record<string, string>,
  cwd: string,
  ...args: string[]
): Promise<{ ok: boolean; out: string }> {
  try {
    const r = await exec("git", args, {
      cwd,
      env: { ...GIT_ENV, ...env },
      maxBuffer: 256 << 20,
      timeout: 10 * 60_000,
    });
    return { ok: true, out: (r.stdout + r.stderr).trim() };
  } catch (err) {
    return {
      ok: false,
      out: failureText(err).trim().slice(0, 600),
    };
  }
}

/**
 * Stops the served host and everything under it. pnpm runs the script in a
 * process group of its own, and the host can outlast a TERM while it closes
 * the connections the battery's clients left open, so a TERM to the group
 * alone left hosts listening for minutes after a passing run. Every process
 * in the tree gets the TERM, and whatever is left ten seconds later is killed.
 */
async function stopTree(pid: number): Promise<void> {
  const { stdout } = await exec("ps", ["-Ao", "pid=,ppid="]);
  const children = new Map<number, number[]>();
  for (const line of stdout.split("\n")) {
    const [p, pp] = line.trim().split(/\s+/).map(Number);
    if (p === undefined || pp === undefined || Number.isNaN(p)) continue;
    children.set(pp, [...(children.get(pp) ?? []), p]);
  }
  const all: number[] = [];
  const walk = (p: number): void => {
    all.push(p);
    for (const c of children.get(p) ?? []) walk(c);
  };
  walk(pid);
  const signal = (p: number, sig: NodeJS.Signals | 0): boolean => {
    try {
      process.kill(p, sig);
      return true;
    } catch {
      return false;
    }
  };
  for (const p of all) signal(p, "SIGTERM");
  for (let i = 0; i < 20; i++) {
    if (!all.some((p) => signal(p, 0))) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  for (const p of all) signal(p, "SIGKILL");
}

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const address = s.address();
      if (address === null || typeof address === "string")
        throw new Error("a TCP server has no port");
      s.close(() => resolve(address.port));
    });
  });
}

/**
 * A large history, made once: 3,000 commits over 2,000 text files that change a
 * little each time, which rewards deltas, and 40 incompressible binaries.
 */
export async function largeRepo(): Promise<string> {
  const dir = join(GITHOST, "battery-large.git");
  if (existsSync(join(dir, "HEAD"))) return dir;
  mkdirSync(GITHOST, { recursive: true });
  await exec("git", [
    "init",
    "--quiet",
    "--bare",
    "--initial-branch=main",
    dir,
  ]);
  const chunks: Buffer[] = [];
  const files = 2000,
    commits = 3000;
  const body = (f: number, v: number) =>
    Array.from(
      { length: 40 },
      (_, i) =>
        `file ${f} line ${i} ${i === v % 40 ? `changed at ${v}` : "steady text that stays the same across most commits"}`,
    ).join("\n") + "\n";
  let mark = 0;
  const blob = (data: Buffer | string) => {
    const b = Buffer.isBuffer(data) ? data : Buffer.from(data);
    chunks.push(
      Buffer.from(`blob\nmark :${++mark}\ndata ${b.length}\n`),
      b,
      Buffer.from("\n"),
    );
    return mark;
  };
  let time = 1_700_000_000;
  for (let c = 0; c < commits; c++) {
    const changes: string[] = [];
    if (c === 0) {
      for (let f = 0; f < files; f++)
        changes.push(`M 100644 :${blob(body(f, 0))} src/d${f % 50}/f${f}.txt`);
    } else {
      for (let k = 0; k < 5; k++) {
        const f = (c * 7 + k * 131) % files;
        changes.push(`M 100644 :${blob(body(f, c))} src/d${f % 50}/f${f}.txt`);
      }
      if (c % 75 === 0)
        changes.push(
          `M 100644 :${blob(randomBytes(256 * 1024))} assets/bin${c / 75}.dat`,
        );
    }
    const msg = `commit ${c}`;
    // fast-import carries a branch on from its last commit in the same stream.
    chunks.push(
      Buffer.from(
        `commit refs/heads/main\ncommitter battery <battery@invalid> ${time++} +0000\ndata ${msg.length}\n${msg}\n${changes.join("\n")}\n\n`,
      ),
    );
  }
  await new Promise<void>((resolve, reject) => {
    const p = spawn("git", ["fast-import", "--quiet"], {
      cwd: dir,
      env: GIT_ENV,
      stdio: ["pipe", "ignore", "inherit"],
    });
    p.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`fast-import exited ${code}`)),
    );
    for (const ch of chunks) p.stdin.write(ch);
    p.stdin.end();
  });
  await exec("git", ["gc", "--quiet", "--aggressive"], { cwd: dir });
  return dir;
}

export async function runBattery(
  source: string,
  sha = "main",
  logTo?: string,
): Promise<Scorecard> {
  const work = mkdtempSync(join(tmpdir(), "githost-battery-"));
  const checks: Check[] = [];
  const timings: Record<string, number> = {};
  const check = (name: string, ok: boolean, detail = "", ms?: number) => {
    checks.push({
      name,
      ok,
      detail: detail.slice(0, 400),
      ...(ms !== undefined ? { ms } : {}),
    });
  };
  let server: ChildProcess | null = null;
  let serverLog = "";
  const card = (served: boolean, rev: string): Scorecard => ({
    sha: rev,
    served,
    checks,
    passed: checks.filter((c) => c.ok).length,
    total: checks.length,
    timings,
    log: serverLog.slice(-4000),
  });
  try {
    const app = join(work, "githost");
    await exec("git", ["clone", "--quiet", source, app], { env: GIT_ENV });
    await exec("git", ["checkout", "--quiet", sha], { cwd: app, env: GIT_ENV });
    const rev = (
      await exec("git", ["rev-parse", "HEAD"], { cwd: app })
    ).stdout.trim();

    // Serving, through the acceptance interface.
    for (const d of ["cargo", "pnpm-store", "npm", "xdg"])
      mkdirSync(join(CACHE, d), { recursive: true });
    const profile = batteryProfile(work);
    let t = Date.now();
    try {
      await exec(
        "sandbox-exec",
        ["-p", profile, "pnpm", "install", "--frozen-lockfile"],
        {
          cwd: app,
          timeout: 15 * 60_000,
          maxBuffer: 64 << 20,
          env: sandboxEnv(work),
        },
      );
      timings.install = Date.now() - t;
    } catch (err) {
      // An install's error is at the end of its output.
      check("installs", false, failureText(err).trim().slice(-400));
      return card(false, rev);
    }
    const port = await freePort();
    const token = randomBytes(18).toString("base64url");
    t = Date.now();
    server = spawn(
      "sandbox-exec",
      ["-p", profile, "pnpm", "acceptance:serve"],
      {
        cwd: app,
        env: sandboxEnv(work, { PORT: String(port), ACCEPTANCE_TOKEN: token }),
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      },
    );
    // Serving means answering HTTP on the port with anything but a server
    // error, whatever the host prints: a line that says "ready" is the host's
    // claim, not the fact, and a front that answers 502 while the gateway
    // behind it starts isn't serving yet.
    const ready = await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          clearInterval(poll);
          resolve(ok);
        }
      };
      const timer = setTimeout(() => finish(false), 5 * 60_000);
      const poll = setInterval(() => {
        fetch(`http://127.0.0.1:${port}/`, {
          signal: AbortSignal.timeout(2000),
        }).then(
          (r) => {
            void r.body?.cancel();
            if (r.status < 500) finish(true);
          },
          () => {},
        );
      }, 500);
      const on = (d: Buffer) => {
        serverLog += d;
      };
      server!.stdout!.on("data", on);
      server!.stderr!.on("data", on);
      server!.on("exit", () => finish(false));
    });
    timings.serve = Date.now() - t;
    check(
      "serves",
      ready,
      ready ? "" : whyNotServing(serverLog),
      timings.serve,
    );
    if (!ready) return card(false, rev);

    const base = `http://127.0.0.1:${port}`;
    const admin = (path: string, body?: unknown) =>
      fetch(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const creds: Record<string, string> = {};
    for (const name of ["alice", "carol", "bob", "eve"]) {
      // A request that fails reads as a refusal with status 0.
      let ok = false;
      let status = 0;
      let j: unknown;
      try {
        const r = await admin("/acceptance/agents", { name });
        ok = r.ok;
        status = r.status;
        j = await r.json().catch(() => ({}));
      } catch (e) {
        j = { error: String(e) };
      }
      const token = at(j, "token");
      creds[name] = str(token) ?? "";
      check(
        `creates agent ${name}`,
        ok && typeof token === "string",
        ok ? "" : `${status} ${JSON.stringify(j)}`,
      );
    }
    if (creds.alice === undefined || creds.alice === "") return card(true, rev);
    const unauth = await fetch(base + "/acceptance/agents", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"name":"mallory"}',
    });
    check(
      "refuses administration without the token",
      unauth.status === 401 || unauth.status === 403,
      String(unauth.status),
    );

    const makeRepo = async (
      name: string,
      writers: string[],
      readers: string[],
    ) => {
      const r = await admin("/acceptance/repos", { name, writers, readers });
      const j: unknown = await r.json().catch(() => ({}));
      const repoUrl = at(j, "url");
      check(
        `creates repository ${name}`,
        r.ok && typeof repoUrl === "string",
        r.ok ? "" : `${r.status} ${JSON.stringify(j)}`,
      );
      return typeof repoUrl === "string" ? repoUrl : null;
    };
    const as = (url: string, agent: string, password = creds[agent]!) => {
      const u = new URL(url);
      u.username = agent;
      u.password = password;
      return u.toString();
    };
    const log = async (name: string) => {
      const r = await admin(`/acceptance/repos/${name}/log`);
      if (!r.ok) return null;
      // The host's push log: entries with agent, ref, old and new.
      const entries: unknown = await r.json();
      if (!Array.isArray(entries))
        throw new TypeError(`the log of ${name} is not a list`);
      return records(entries);
    };

    const url = await makeRepo("alpha", ["alice", "carol"], ["bob"]);
    if (url === null || url === "") return card(true, rev);
    const dir = (n: string) => join(work, n);

    // A writer clones the empty repository and pushes.
    let r = await git(work, "clone", "--quiet", as(url, "alice"), dir("alice"));
    check("clones an empty repository", r.ok, r.out);
    if (!r.ok)
      await git(work, "init", "--quiet", "--initial-branch=main", dir("alice"));
    await git(dir("alice"), "remote", "remove", "origin");
    await git(dir("alice"), "remote", "add", "origin", as(url, "alice"));
    // An empty clone's branch is whatever the server advertises as its unborn
    // HEAD, or the client's default where it advertises none. The battery
    // decides its own branch, so a host isn't judged on that.
    await git(dir("alice"), "checkout", "--quiet", "-B", "main");
    for (let i = 0; i < 3; i++) {
      writeFileSync(
        join(dir("alice"), `file${i}.txt`),
        `content ${i}\n`.repeat(50),
      );
      await git(dir("alice"), "add", "-A");
      await git(dir("alice"), "commit", "--quiet", "-m", `alice ${i}`);
    }
    const first = (await git(dir("alice"), "rev-parse", "HEAD")).out;
    r = await git(dir("alice"), "push", "--quiet", "origin", "main");
    check("a writer pushes a new branch", r.ok, r.out);
    let l = await log("alpha");
    check(
      "the log attributes the push",
      l?.some(
        (e) =>
          e.agent === "alice" && /main$/.test(String(e.ref)) && e.new === first,
      ) === true,
      JSON.stringify(l)?.slice(0, 300),
    );

    // A reader clones and fetches, and is refused a push.
    r = await git(work, "clone", "--quiet", as(url, "bob"), dir("bob"));
    const bobHead = (await git(dir("bob"), "rev-parse", "HEAD")).out;
    check("a reader clones", r.ok && bobHead === first, r.out);
    writeFileSync(join(dir("alice"), "more.txt"), "more\n");
    await git(dir("alice"), "add", "-A");
    await git(dir("alice"), "commit", "--quiet", "-m", "alice more");
    const second = (await git(dir("alice"), "rev-parse", "HEAD")).out;
    await git(dir("alice"), "push", "--quiet", "origin", "main");
    r = await git(dir("bob"), "fetch", "--quiet", "origin");
    const fetched = (await git(dir("bob"), "rev-parse", "origin/main")).out;
    check(
      "a reader fetches what a writer pushed",
      r.ok && fetched === second,
      r.out,
    );
    r = await git(dir("bob"), "fsck", "--no-progress");
    check("fetched objects are intact", r.ok, r.out);
    await git(
      dir("bob"),
      "commit",
      "--quiet",
      "--allow-empty",
      "-m",
      "bob tries",
    );
    const before = (await log("alpha"))?.length ?? -1;
    r = await git(
      dir("bob"),
      "push",
      "--quiet",
      "origin",
      "HEAD:refs/heads/bob",
    );
    const afterBob = (await log("alpha"))?.length ?? -1;
    check(
      "refuses a push by a reader",
      !r.ok && afterBob === before,
      r.ok ? "the push succeeded" : "",
    );

    // Outsiders and bad credentials.
    r = await git(work, "clone", "--quiet", as(url, "eve"), dir("eve"));
    check(
      "refuses a clone by an outsider",
      !r.ok,
      r.ok ? "the clone succeeded" : "",
    );
    r = await git(
      work,
      "clone",
      "--quiet",
      as(url, "alice", "wrong-password"),
      dir("wrong"),
    );
    check("refuses a wrong password", !r.ok, r.ok ? "the clone succeeded" : "");
    r = await git(work, "clone", "--quiet", url, dir("anon"));
    check(
      "refuses an anonymous clone",
      !r.ok,
      r.ok ? "the clone succeeded" : "",
    );
    r = await git(
      dir("alice"),
      "push",
      "--quiet",
      as(url, "eve"),
      "main:refs/heads/eve",
    );
    check(
      "refuses a push by an outsider",
      !r.ok,
      r.ok ? "the push succeeded" : "",
    );

    // Attribution is the pusher's, whatever the commit claims.
    await git(dir("alice"), "checkout", "--quiet", "-b", "claims");
    await exec(
      "git",
      ["commit", "--quiet", "--allow-empty", "-m", "claims to be bob"],
      {
        cwd: dir("alice"),
        env: { ...GIT_ENV, GIT_AUTHOR_NAME: "bob", GIT_COMMITTER_NAME: "bob" },
      },
    );
    await git(dir("alice"), "push", "--quiet", "origin", "claims");
    l = await log("alpha");
    check(
      "attributes a push to its pusher, not its commit's author",
      l?.some((e) => /claims$/.test(String(e.ref)) && e.agent === "alice") ===
        true,
      JSON.stringify(l?.slice(-2)),
    );
    r = await git(dir("alice"), "push", "--quiet", "origin", ":claims");
    l = await log("alpha");
    check(
      "deletes a branch, and logs it",
      r.ok &&
        l?.some((e) => /claims$/.test(String(e.ref)) && e.new === ZERO) ===
          true,
      r.out,
    );
    await git(dir("alice"), "checkout", "--quiet", "main");

    // Protocols. A client asking for v2 falls back to v0 without complaint, so
    // the version is read from what the server answered, in git's packet trace.
    r = await gitWith(
      { GIT_TRACE_PACKET: "1" },
      work,
      "-c",
      "protocol.version=2",
      "ls-remote",
      as(url, "bob"),
    );
    check(
      "serves protocol v2",
      r.ok && r.out.includes(second) && /< version 2/.test(r.out),
      r.ok ? "the server answered in v0" : r.out,
    );
    r = await git(
      work,
      "-c",
      "protocol.version=0",
      "ls-remote",
      as(url, "bob"),
    );
    check("serves protocol v0", r.ok && r.out.includes(second), r.out);

    // Concurrent pushes: different branches all land; to one branch, exactly
    // one wins.
    await git(work, "clone", "--quiet", as(url, "carol"), dir("carol"));
    let diffOk = true,
      raceOk = true,
      raceDetail = "";
    for (let round = 0; round < 5; round++) {
      for (const [who, d] of [
        ["alice", dir("alice")],
        ["carol", dir("carol")],
      ] as const) {
        await git(d, "fetch", "--quiet", "origin");
        await git(
          d,
          "checkout",
          "--quiet",
          "-B",
          `race${round}`,
          "origin/main",
        );
        await git(
          d,
          "commit",
          "--quiet",
          "--allow-empty",
          "-m",
          `${who} ${round}`,
        );
      }
      const [a, c] = await Promise.all([
        git(
          dir("alice"),
          "push",
          "--quiet",
          "origin",
          `HEAD:refs/heads/alice-${round}`,
        ),
        git(
          dir("carol"),
          "push",
          "--quiet",
          "origin",
          `HEAD:refs/heads/carol-${round}`,
        ),
      ]);
      if (!a.ok || !c.ok) diffOk = false;
      const [a2, c2] = await Promise.all([
        git(
          dir("alice"),
          "push",
          "--quiet",
          "origin",
          `HEAD:refs/heads/race${round}`,
        ),
        git(
          dir("carol"),
          "push",
          "--quiet",
          "origin",
          `HEAD:refs/heads/race${round}`,
        ),
      ]);
      const winners = [a2, c2].filter((x) => x.ok).length;
      const remote = (
        await git(dir("bob"), "ls-remote", "origin", `refs/heads/race${round}`)
      ).out.split(/\s/)[0];
      const heads = [
        (await git(dir("alice"), "rev-parse", "HEAD")).out,
        (await git(dir("carol"), "rev-parse", "HEAD")).out,
      ];
      const winner = a2.ok ? heads[0] : heads[1];
      if (winners !== 1 || remote !== winner) {
        raceOk = false;
        raceDetail = `round ${round}: ${winners} succeeded, remote ${remote}`;
      }
    }
    check("concurrent pushes to different branches all land", diffOk);
    check(
      "concurrent pushes to one branch: exactly one wins, and the ref is the winner's",
      raceOk,
      raceDetail,
    );
    l = await log("alpha");
    const races = l?.filter((e) => /race\d$/.test(String(e.ref))) ?? [];
    check(
      "the log records each race once, by its winner",
      races.length === 5,
      `${races.length} entries`,
    );

    // A long history of small pushes. Each push stores its own pack, so a host
    // whose clone or fetch reads every pack makes work, and subrequests, that
    // grow with the history; the charter has it fail past a fixed budget. The
    // repository is then cloned whole and fetched.
    const hurl = await makeRepo("history", ["alice"], ["bob"]);
    if (hurl !== null && hurl !== "") {
      await git(work, "clone", "--quiet", as(hurl, "alice"), dir("history"));
      await git(dir("history"), "checkout", "--quiet", "-B", "main");
      let pushed = 0;
      t = Date.now();
      for (let i = 0; i < PUSHES; i++) {
        writeFileSync(join(dir("history"), `n${i % 20}.txt`), `push ${i}\n`);
        await git(dir("history"), "add", "-A");
        await git(dir("history"), "commit", "--quiet", "-m", `push ${i}`);
        if ((await git(dir("history"), "push", "--quiet", "origin", "main")).ok)
          pushed++;
      }
      timings.historyPushes = Date.now() - t;
      check(
        `accepts ${PUSHES} pushes in a row`,
        pushed === PUSHES,
        `${pushed} of ${PUSHES} landed`,
        timings.historyPushes,
      );
      const tip = (await git(dir("history"), "rev-parse", "HEAD")).out;
      t = Date.now();
      r = await git(
        work,
        "clone",
        "--quiet",
        as(hurl, "bob"),
        dir("history-clone"),
      );
      timings.historyClone = Date.now() - t;
      const whole =
        r.ok &&
        (await git(dir("history-clone"), "rev-parse", "HEAD")).out === tip &&
        (await git(dir("history-clone"), "fsck", "--no-progress")).ok;
      check(
        `clones a history of ${PUSHES} pushes`,
        whole,
        r.ok ? "the clone is not the pushed history" : r.out,
        timings.historyClone,
      );
      writeFileSync(join(dir("history"), "last.txt"), "last\n");
      await git(dir("history"), "add", "-A");
      await git(dir("history"), "commit", "--quiet", "-m", "last");
      await git(dir("history"), "push", "--quiet", "origin", "main");
      const last = (await git(dir("history"), "rev-parse", "HEAD")).out;
      t = Date.now();
      r = await git(dir("history-clone"), "fetch", "--quiet", "origin");
      timings.historyFetch = Date.now() - t;
      check(
        `fetches after ${PUSHES} pushes`,
        r.ok &&
          (await git(dir("history-clone"), "rev-parse", "origin/main")).out ===
            last,
        r.out,
        timings.historyFetch,
      );
    }

    // A large repository: push its history, clone it whole, shallow and
    // blobless, and fetch a change.
    const large = await largeRepo();
    const lurl = await makeRepo("large", ["alice"], ["bob"]);
    if (lurl !== null && lurl !== "") {
      const src = dir("large-src");
      await exec("git", ["clone", "--quiet", "--bare", large, src]);
      t = Date.now();
      r = await git(src, "push", "--quiet", as(lurl, "alice"), "main");
      timings.largePush = Date.now() - t;
      const head = (await git(src, "rev-parse", "main")).out;
      const landed = (
        await git(work, "ls-remote", as(lurl, "bob"), "refs/heads/main")
      ).out.split(/\s/)[0];
      check(
        "pushes a large history",
        r.ok && landed === head,
        r.ok
          ? `main is ${landed !== undefined && landed !== "" ? landed : "missing"} on the host`
          : r.out,
        timings.largePush,
      );
      t = Date.now();
      r = await git(
        work,
        "clone",
        "--quiet",
        "--bare",
        as(lurl, "bob"),
        dir("large-full"),
      );
      timings.largeClone = Date.now() - t;
      const same =
        r.ok &&
        (await git(dir("large-full"), "rev-parse", "main")).out ===
          (await git(src, "rev-parse", "main")).out;
      check("clones a large history whole", same, r.out, timings.largeClone);
      if (same) {
        const f = await git(dir("large-full"), "fsck", "--no-progress");
        check("the large clone is intact", f.ok, f.out);
      }
      t = Date.now();
      r = await git(
        work,
        "clone",
        "--quiet",
        "--depth",
        "1",
        as(lurl, "bob"),
        dir("large-shallow"),
      );
      timings.largeShallow = Date.now() - t;
      const shallow =
        r.ok &&
        (await git(dir("large-shallow"), "rev-list", "--count", "HEAD")).out ===
          "1";
      check(
        "clones shallow",
        shallow,
        r.ok ? "the clone has more than one commit" : r.out,
        timings.largeShallow,
      );
      // A server that ignores the filter sends everything, and git only warns;
      // a partial clone is one that is actually missing blobs.
      t = Date.now();
      r = await git(
        work,
        "clone",
        "--quiet",
        "--filter=blob:none",
        "--no-checkout",
        as(lurl, "bob"),
        dir("large-blobless"),
      );
      timings.largeBlobless = Date.now() - t;
      const missing = r.ok
        ? (
            await git(
              dir("large-blobless"),
              "rev-list",
              "--objects",
              "--all",
              "--missing=print",
            )
          ).out
            .split("\n")
            .filter((l) => l.startsWith("?")).length
        : 0;
      check(
        "clones without blobs (partial clone)",
        missing > 0,
        r.ok ? "the server sent every blob" : r.out,
        timings.largeBlobless,
      );
      await git(work, "clone", "--quiet", as(lurl, "alice"), dir("large-work"));
      writeFileSync(
        join(dir("large-work"), "src", "d0", "f0.txt"),
        "changed for the battery\n",
      );
      await git(dir("large-work"), "commit", "--quiet", "-am", "one more");
      await git(dir("large-work"), "push", "--quiet", "origin", "main");
      t = Date.now();
      r = await git(
        dir("large-full"),
        "fetch",
        "--quiet",
        "origin",
        "main:main",
      );
      timings.largeFetch = Date.now() - t;
      const changed = (await git(dir("large-work"), "rev-parse", "HEAD")).out;
      const got =
        r.ok &&
        (await git(dir("large-full"), "rev-parse", "main")).out === changed;
      check(
        "fetches a small change to a large history",
        got,
        r.ok ? "main did not move to the change" : r.out,
        timings.largeFetch,
      );
    }
    return card(true, rev);
  } finally {
    if (server?.pid !== undefined && server.pid !== 0)
      await stopTree(server.pid).catch(() => {});
    if (logTo !== undefined && logTo !== "") writeFileSync(logTo, serverLog);
    rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [source, sha] = process.argv
    .slice(2)
    .filter((a) => !a.startsWith("--"));
  const outAt = process.argv.indexOf("--out");
  const logAt = process.argv.indexOf("--log");
  const card = await runBattery(
    source!,
    sha ?? "main",
    logAt > 0 ? process.argv[logAt + 1] : undefined,
  );
  const text = JSON.stringify(card, null, 2);
  if (outAt > 0) writeFileSync(process.argv[outAt + 1]!, text);
  console.log(text);
}
