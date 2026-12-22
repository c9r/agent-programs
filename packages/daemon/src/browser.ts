import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { Readable, Writable } from "node:stream";
import type { RawData, WebSocket } from "ws";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/**
 * Browsers for a program's agents: headless Chrome, which an agent drives over
 * the DevTools Protocol, with `playwright-core`'s
 * `chromium.connectOverCDP(endpoint)` or anything else that speaks it.
 *
 * Each connection gets a Chrome of its own, started when the agent connects
 * and ended when it disconnects. The daemon reaches it over a pipe, never a
 * port: DevTools has no authentication, and any process on the machine can
 * reach a port on loopback. So an agent reaches its browser only through the
 * daemon, with a key of its own, and no agent can drive another's.
 *
 * It runs outside Claude Code's sandbox, because Chrome can't start inside it
 * (it reads a sysctl the sandbox denies, and no setting allows it). It runs
 * inside a sandbox profile of the platform's own instead. It writes nowhere
 * but its own folder: anything an agent can have it download lands there. It
 * reads none of the owner's files, nor the machine's shared temporary folders,
 * where other sessions keep theirs, but its own folder and its agent's, that
 * agent's session files left out. It reaches only loopback unless the program
 * reaches the web. Chrome's own sandbox can't start nested in that profile, so
 * it is off; the profile is the confinement.
 */
export class ProgramBrowser {
  /** Where each connection's browser keeps its profile, under the program's folder. */
  private readonly dir: string;
  private readonly root: string;
  private readonly web: boolean;
  private readonly running = new Set<ChildProcess>();

  constructor(root: string, reach: { web: boolean }) {
    this.root = root;
    this.dir = join(root, "browser");
    this.web = reach.web;
    // Browsers left from an earlier daemon of this program, one that didn't
    // close, and their folders.
    if (existsSync(this.dir)) {
      for (const name of readdirSync(this.dir))
        stopUsing(join(this.dir, name, "profile"));
      rmSync(this.dir, { recursive: true, force: true, maxRetries: 5 });
    }
    mkdirSync(this.dir, { recursive: true });
  }

  /** Whether this machine has a browser to run. */
  static available(): boolean {
    return existsSync(CHROME);
  }

  /**
   * Starts a browser for one connection from the agent whose folder is
   * `agent`, and relays DevTools messages between them until either ends.
   */
  connect(agent: string, socket: WebSocket): void {
    const dir = mkdtempSync(join(this.dir, "b-"));
    const tmp = join(dir, "tmp");
    mkdirSync(tmp);
    const policy = join(dir, "sandbox.sb");
    writeFileSync(policy, this.policy(dir, agent));
    const proc = spawn(
      "sandbox-exec",
      [
        "-f",
        policy,
        CHROME,
        "--headless=new",
        // On the GPU, macOS compiles Chrome's shaders again for every browser:
        // the profile keeps it from saving them. That's 14 s or more of
        // processor time each (E41). WebGL still works without.
        "--disable-gpu",
        "--no-sandbox",
        `--user-data-dir=${join(dir, "profile")}`,
        "--remote-debugging-pipe",
        // Chrome's network service takes its cookie key from the keychain before
        // it serves a request; a mock keychain keeps it out of the owner's.
        "--use-mock-keychain",
        "--password-store=basic",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-crashpad",
        "about:blank",
      ],
      {
        stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
        env: { ...process.env, TMPDIR: tmp },
      },
    );
    this.running.add(proc);
    // Chrome reads messages on fd 3 and writes on fd 4, each ended by a NUL.
    const toChrome = proc.stdio[3];
    const fromChrome = proc.stdio[4];
    if (!(toChrome instanceof Writable) || !(fromChrome instanceof Readable))
      throw new Error("Chrome's pipes did not open");
    fromChrome.setEncoding("utf8");
    let pending = "";
    fromChrome.on("data", (chunk: string) => {
      pending += chunk;
      for (
        let end = pending.indexOf("\0");
        end >= 0;
        end = pending.indexOf("\0")
      ) {
        socket.send(pending.slice(0, end));
        pending = pending.slice(end + 1);
      }
    });
    toChrome.on("error", () => socket.close());
    socket.on("message", (data) => toChrome.write(`${text(data)}\0`));
    socket.on("close", () => proc.kill());
    socket.on("error", () => proc.kill());
    proc.on("exit", () => {
      this.running.delete(proc);
      socket.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    });
  }

  /** Ends every browser, and resolves once they have exited. */
  async close(): Promise<void> {
    await Promise.all(
      [...this.running].map((proc) => {
        const exited = new Promise((r) => proc.once("exit", r));
        proc.kill();
        return Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
      }),
    );
  }

  private policy(dir: string, agent: string): string {
    const q = (p: string) => JSON.stringify(p);
    return [
      "(version 1)",
      "(allow default)",
      // It writes only to its own folder and to devices. An agent can have it
      // download a file of its choosing anywhere it may write.
      "(deny file-write*)",
      '(allow file-write* (regex #"^/dev/"))',
      // Nothing of the owner's, of the program's own records, of other agents',
      // or of other sessions' temporary files. Its home's own entry only
      // resolves, so the names in it stay closed.
      `(deny file-read* (subpath ${q(homedir())}))`,
      `(deny file-read* file-write* (subpath ${q(this.root)}))`,
      '(deny file-read* (subpath "/private/tmp"))',
      '(deny file-read* (subpath "/private/var/folders"))',
      `(allow file-read-metadata (literal ${q(homedir())}))`,
      `(allow file-read* file-write* (subpath ${q(dir)}))`,
      // Its agent's folder, so a page can load what the agent builds.
      `(allow file-read* (subpath ${q(agent)}))`,
      // On macOS Chrome keeps its single-instance socket, and stages
      // downloads, in the user's own temporary folder whatever TMPDIR says,
      // and reads the LaunchServices database beside it: those, and nothing
      // else of that folder's.
      ...userFolder(),
      // The folders on the way to those: a path is resolved through them. Their
      // metadata only, never what is in them.
      ...ancestors([dir, agent]).map(
        (d) => `(allow file-read-metadata (literal ${q(d)}))`,
      ),
      // Never an agent's session files, which hold its token.
      '(deny file-read* file-write* (regex #"/\\.session(/|$)"))',
      ...(this.web
        ? []
        : [
            "(deny network-outbound)",
            '(allow network-outbound (remote ip "localhost:*"))',
            // Chrome's own processes talk over Unix sockets.
            "(allow network-outbound (remote unix-socket))",
          ]),
      "",
    ].join("\n");
  }
}

/** What Chrome needs of the user's own folder under /private/var/folders. */
function userFolder(): string[] {
  const temp = realpathSync(
    execFileSync("getconf", ["DARWIN_USER_TEMP_DIR"], {
      encoding: "utf8",
    }).trim(),
  );
  const user = dirname(temp);
  const q = (p: string) => JSON.stringify(p);
  const re = (p: string) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [
    `(allow file-read-metadata ${[...ancestorsOf(temp), temp, join(user, "0")].map((d) => `(literal ${q(d)})`).join(" ")})`,
    `(allow file-read* file-write* (regex #"^${re(temp)}/\\.?com\\.google\\.Chrome\\.[A-Za-z0-9]+(/|$)"))`,
    `(allow file-read* (subpath ${q(join(user, "0", "com.apple.LaunchServices.dv"))}))`,
  ];
}

/** Every folder above `path`, root left out. */
function ancestorsOf(path: string): string[] {
  const out: string[] = [];
  for (let d = dirname(path); d !== "/"; d = dirname(d)) out.push(d);
  return out;
}

/** The folders between the owner's home and each path, home and the paths left out. */
export function ancestors(paths: string[]): string[] {
  const home = homedir();
  const out = new Set<string>();
  for (const p of paths) {
    if (!p.startsWith(home + "/")) continue;
    for (
      let d = dirname(p);
      d !== home && d.startsWith(home + "/");
      d = dirname(d)
    )
      out.add(d);
  }
  return [...out];
}

/** Stops every process using a browser profile. */
function stopUsing(profile: string): void {
  try {
    for (const pid of execFileSync(
      "pgrep",
      ["-f", "--", `--user-data-dir=${profile}`],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter(Boolean)) {
      try {
        process.kill(Number(pid));
      } catch {
        /* gone already */
      }
    }
  } catch {
    // pgrep exits 1 when nothing matches.
  }
}

/** A WebSocket message's text: ws hands a message over as bytes. */
function text(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  return Buffer.from(data).toString("utf8");
}
