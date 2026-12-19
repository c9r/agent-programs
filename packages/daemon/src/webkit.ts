import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { WebSocket, type RawData } from "ws";
import { ancestors } from "./browser.ts";
import { parseJson, stringField } from "./json.ts";

/** The platform's own playwright-core, which runs every agent's WebKit. */
const PACKAGE = dirname(
  realpathSync(
    createRequire(import.meta.url).resolve("playwright-core/package.json"),
  ),
);

/** Its version. A client must match it to the minor version: Playwright's protocol changes between them. */
export const PLAYWRIGHT_VERSION: string = versionOf(
  readFileSync(join(PACKAGE, "package.json"), "utf8"),
);

function versionOf(manifest: string): string {
  const version = stringField(parseJson(manifest), "version");
  if (version === undefined)
    throw new Error("playwright-core's package.json names no version");
  return version;
}

/**
 * The server each connection runs: Playwright's WebKit server, on loopback at
 * a random path, which it prints, and which only the daemon learns. It ends
 * when the daemon closes its input, so a daemon that dies takes it along.
 */
const SERVER = `
const { webkit } = await import(process.argv[1]);
const server = await webkit.launchServer({ headless: true, host: '127.0.0.1', port: 0 });
server.on('close', () => process.exit(0));
process.stdin.on('end', () => void server.close());
process.stdin.resume();
console.log(server.wsEndpoint());
`;

/**
 * Safari's engine for a program's agents: Playwright's WebKit, which an agent
 * drives with `playwright-core`'s `webkit.connect(endpoint)`, at the version
 * the platform runs. WebKit has no DevTools Protocol, so the agent speaks
 * Playwright's own, to a Playwright server.
 *
 * As with Chrome (`browser.ts`), each connection gets a WebKit of its own,
 * started when the agent connects and ended when it disconnects, and an agent
 * reaches it only through the daemon, with a key of its own. The server listens
 * on loopback at a random path that only the daemon learns, and the daemon
 * relays the agent's messages to it.
 *
 * WebKit can't start inside Claude Code's sandbox, which denies a system
 * service it looks up even headless (E33). So it runs outside, in a sandbox
 * profile of the platform's own, the server with it. The profile confines the
 * server and WebKit's own process as it does Chrome. WebKit's pages, network
 * and GPU run in processes launchd starts for it, which no profile of a
 * parent's reaches: each runs in WebKit's own sandbox, which lets a page's
 * process read the owner's files only with an extension WebKit's own process
 * issues. The profile lets it issue extensions only for its own folder and its
 * agent's, so the pages read what the server itself may. WebKit's sandbox lets
 * its network process reach any host, which no profile here can narrow, so a
 * program has WebKit only when it reaches the web.
 *
 * Neither the server nor WebKit is anything an agent can write: the server is
 * the platform's own playwright-core, and WebKit is the build it installs in
 * Playwright's default folder, in the owner's home, whatever a program sets
 * `PLAYWRIGHT_BROWSERS_PATH` to for its agents. An agent's own playwright-core,
 * or a browser in a program's shared cache, would run outside Claude Code's
 * sandbox as code an agent could have rewritten.
 */
export class ProgramWebKit {
  /** Where each connection's server and browser keep their files, under the program's folder. */
  private readonly dir: string;
  private readonly root: string;
  private readonly executable: string;
  private readonly running = new Set<ChildProcess>();
  /** Settles once WebKit is installed: at once, unless this machine lacks it. */
  private readonly ready: Promise<void>;

  constructor(root: string) {
    this.root = root;
    this.dir = join(root, "webkit");
    // Servers left from an earlier daemon of this program, one that didn't
    // close, and their folders.
    if (existsSync(this.dir)) {
      for (const name of readdirSync(this.dir)) stopUsing(join(this.dir, name));
      rmSync(this.dir, { recursive: true, force: true, maxRetries: 5 });
    }
    mkdirSync(this.dir, { recursive: true });
    this.executable = execFileSync(
      process.execPath,
      [
        "-e",
        `process.stdout.write(require(${JSON.stringify(PACKAGE)}).webkit.executablePath())`,
      ],
      {
        encoding: "utf8",
        env: serverEnv(tmpdir()),
      },
    );
    this.ready = existsSync(this.executable) ? Promise.resolve() : install();
    this.ready.catch(() => {});
  }

  /** Whether this machine can run it: the profile is macOS's. */
  static available(): boolean {
    return process.platform === "darwin";
  }

  /**
   * Starts a WebKit for one connection from the agent whose folder is
   * `agent`, and relays Playwright's messages between them until either ends.
   */
  connect(agent: string, socket: WebSocket): void {
    const dir = mkdtempSync(join(this.dir, "w-"));
    const tmp = join(dir, "tmp");
    mkdirSync(tmp);
    // What the agent sends before the server is up waits for it.
    const queued: Array<[RawData, boolean]> = [];
    let upstream: WebSocket | null = null;
    let proc: ChildProcess | null = null;
    let ended = false;
    const end = (reason?: string) => {
      if (ended) return;
      ended = true;
      upstream?.close();
      if (proc) proc.kill();
      else rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
      // A close reason fits in 123 bytes.
      if (reason !== undefined && reason !== "")
        socket.close(1011, reason.replace(/[^\x20-\x7e]/g, "?").slice(0, 123));
      else socket.close();
    };
    socket.on("message", (data, binary) => {
      if (upstream?.readyState === WebSocket.OPEN)
        upstream.send(data, { binary });
      else queued.push([data, binary]);
    });
    socket.on("close", () => end());
    socket.on("error", () => end());

    const start = () => {
      if (ended) return;
      const policy = join(dir, "sandbox.sb");
      writeFileSync(policy, this.policy(dir, agent));
      // The folder rides along as an argument, so a later daemon can find a
      // server this one left.
      const p = spawn(
        "sandbox-exec",
        [
          "-f",
          policy,
          process.execPath,
          "--input-type=module",
          "-e",
          SERVER,
          pathToFileURL(join(PACKAGE, "index.mjs")).href,
          dir,
        ],
        {
          cwd: dir,
          env: serverEnv(tmp),
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      proc = p;
      this.running.add(p);
      let errors = "";
      p.stderr.on("data", (chunk: Buffer) => {
        errors = (errors + chunk.toString()).slice(-2000);
      });
      createInterface({ input: p.stdout }).once("line", (endpoint) => {
        if (ended) return;
        const up = new WebSocket(endpoint, { maxPayload: 256 * 1024 * 1024 });
        upstream = up;
        up.on("open", () => {
          for (const [data, binary] of queued.splice(0))
            up.send(data, { binary });
        });
        up.on("message", (data, binary) => socket.send(data, { binary }));
        up.on("close", () => end());
        up.on("error", () => end());
      });
      const exited = (why?: string) => {
        this.running.delete(p);
        const last = why ?? errors.trim().split("\n").filter(Boolean).pop();
        end(
          upstream
            ? undefined
            : `WebKit didn't start${last !== undefined && last !== "" ? `: ${last}` : ""}`,
        );
        rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
      };
      p.on("exit", () => exited());
      // sandbox-exec itself missing: no exit follows.
      p.on("error", (err) => exited(err.message));
    };
    this.ready.then(start, () =>
      end("WebKit is not installed on this machine, and installing it failed"),
    );
  }

  /** Ends every server and its WebKit, and resolves once they have exited. */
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
    const webkit = dirname(this.executable);
    const node = dirname(dirname(realpathSync(process.execPath)));
    return [
      "(version 1)",
      "(allow default)",
      // It writes only to its own folder and to devices.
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
      // What it runs: node, the platform's playwright-core and its WebKit.
      `(allow file-read* (subpath ${q(node)}) (subpath ${q(PACKAGE)}) (subpath ${q(webkit)}))`,
      // The folders on the way to those: a path is resolved through them. Their
      // metadata only, never what is in them.
      ...ancestors([dir, agent, node, PACKAGE, webkit]).map(
        (d) => `(allow file-read-metadata (literal ${q(d)}))`,
      ),
      // WebKit's pages read a file only with an extension its own process
      // issues them, the whole disk's for a file URL unless that is refused:
      // so only for what it may read itself.
      "(deny file-issue-extension)",
      `(allow file-issue-extension (subpath ${q(dir)}) (subpath ${q(agent)}))`,
      // Never an agent's session files, which hold its token.
      '(deny file-read* file-write* file-issue-extension (regex #"/\\.session(/|$)"))',
      "",
    ].join("\n");
  }
}

/**
 * The environment of the server and of what installs WebKit: no more of the
 * daemon's than a shell needs, and Playwright's default folder for browsers,
 * whatever the daemon's own environment names.
 */
function serverEnv(tmp: string): Record<string, string> {
  const env: Record<string, string> = { TMPDIR: tmp };
  for (const k of ["PATH", "HOME", "USER", "LOGNAME", "LANG"]) {
    const v = process.env[k];
    if (v !== undefined && v !== "") env[k] = v;
  }
  return env;
}

/** Installs WebKit for the platform's playwright-core, as the daemon, outside any sandbox. */
function install(): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(
      process.execPath,
      [join(PACKAGE, "cli.js"), "install", "webkit"],
      { env: serverEnv(tmpdir()), stdio: "ignore" },
    );
    p.on("error", reject);
    p.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`playwright-core install webkit exited ${code}`)),
    );
  });
}

/**
 * Why a client can't drive the platform's WebKit, from the User-Agent
 * Playwright's client sends, or null when it can.
 */
export function versionRefusal(userAgent: string | undefined): string | null {
  const minor = (v: string) => v.split(".").slice(0, 2).join(".");
  const theirs = userAgent?.match(/^Playwright\/(\d+\.\d+\.\d+)/)?.[1];
  if (theirs === undefined || minor(theirs) === minor(PLAYWRIGHT_VERSION))
    return null;
  return `This WebKit runs playwright-core ${PLAYWRIGHT_VERSION}, and your client is ${theirs}. Playwright's protocol changes between minor versions, so connect with playwright-core@${PLAYWRIGHT_VERSION}.`;
}

/** Stops the server serving from a folder, which takes its WebKit with it. */
function stopUsing(dir: string): void {
  try {
    for (const pid of execFileSync("pgrep", ["-f", "--", dir], {
      encoding: "utf8",
    })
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
