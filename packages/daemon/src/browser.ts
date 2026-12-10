import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** Where a program's browser may read and write, and whether it may leave this machine. */
export interface BrowserReach {
  /** Folders it may read: the agents' own, so a page can load what they build. Their `.session` folders stay closed. */
  readable: string[];
  /** Whether it may reach hosts beyond loopback. */
  web: boolean;
}

/**
 * A browser for a program's agents: headless Chrome, which agents drive over
 * the DevTools Protocol on loopback, with `playwright-core`'s
 * `chromium.connectOverCDP(endpoint)` or anything else that speaks it.
 *
 * It runs outside Claude Code's sandbox, because Chrome can't start inside it
 * (it reads a sysctl the sandbox denies, and no setting allows it). It runs
 * inside a sandbox profile of the platform's own instead. It writes nowhere
 * but its own folder: anything an agent can have it download lands there. It
 * reads none of the owner's files, nor the machine's shared temporary folders,
 * where other sessions keep theirs, but its own folder and the folders it is
 * given. It reaches only loopback unless the program reaches the web. Chrome's
 * own sandbox can't start nested in that profile, so it is off; the profile is
 * the confinement.
 */
export class ProgramBrowser {
  /** The DevTools endpoint agents connect to, once the browser is up. */
  endpoint: string | null = null;
  private proc: ChildProcess | null = null;
  /** Chosen once, so the endpoint in every session's environment stays right across restarts. */
  private port = 0;
  private closing = false;
  private readonly dir: string;
  private readonly root: string;
  private readonly reach: BrowserReach;

  constructor(root: string, reach: BrowserReach) {
    this.root = root;
    this.dir = join(root, 'browser');
    this.reach = reach;
  }

  /** Whether this machine has a browser to run. */
  static available(): boolean {
    return existsSync(CHROME);
  }

  /** Starts the browser and resolves with its endpoint, or null if it didn't come up. */
  async start(): Promise<string | null> {
    const profile = join(this.dir, 'profile');
    const tmp = join(this.dir, 'tmp');
    // A browser left from an earlier daemon of this program, one that didn't
    // close, still holds the profile.
    await stopUsing(profile);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    mkdirSync(profile, { recursive: true });
    mkdirSync(tmp, { recursive: true });
    const policy = join(this.dir, 'sandbox.sb');
    writeFileSync(policy, this.policy());
    this.port ||= await freePort();
    this.proc = spawn('sandbox-exec', ['-f', policy, CHROME,
      '--headless=new', '--no-sandbox', `--user-data-dir=${profile}`,
      '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${this.port}`,
      // Chrome's network service takes its cookie key from the keychain before
      // it serves a request; a mock keychain keeps it out of the owner's.
      '--use-mock-keychain', '--password-store=basic',
      '--no-first-run', '--no-default-browser-check', '--disable-crashpad', 'about:blank',
    ], { stdio: 'ignore', env: { ...process.env, TMPDIR: tmp } });
    this.proc.on('exit', () => {
      this.endpoint = null;
      // A browser that dies comes back on the same port.
      if (!this.closing) setTimeout(() => void this.start(), 2000);
    });
    const endpoint = `http://127.0.0.1:${this.port}`;
    for (let i = 0; i < 100 && !this.closing; i++) {
      // A connection made while Chrome starts can go unanswered: ask again.
      const up = await fetch(`${endpoint}/json/version`, { signal: AbortSignal.timeout(500) }).then((r) => r.ok, () => false);
      if (up) return (this.endpoint = endpoint);
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  }

  /** Stops the browser, and resolves once it has exited. */
  async close(): Promise<void> {
    this.closing = true;
    const proc = this.proc;
    if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
    const exited = new Promise((r) => proc.once('exit', r));
    proc.kill();
    await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
  }

  private policy(): string {
    const q = (p: string) => JSON.stringify(p);
    return [
      '(version 1)',
      '(allow default)',
      // It writes only to its own folder and to devices. An agent can have it
      // download a file of its choosing anywhere it may write.
      '(deny file-write*)',
      '(allow file-write* (regex #"^/dev/"))',
      // Nothing of the owner's, of the program's own records, or of other
      // sessions' temporary files: closed but for the folders it is given. Its
      // home's own entry only resolves, so the names in it stay closed.
      `(deny file-read* (subpath ${q(homedir())}))`,
      `(deny file-read* file-write* (subpath ${q(this.root)}))`,
      '(deny file-read* (subpath "/private/tmp"))',
      '(deny file-read* (subpath "/private/var/folders"))',
      `(allow file-read-metadata (literal ${q(homedir())}))`,
      `(allow file-read* file-write* (subpath ${q(this.dir)}))`,
      // On macOS Chrome keeps its single-instance socket, and stages
      // downloads, in the user's own temporary folder whatever TMPDIR says,
      // and reads the LaunchServices database beside it: those, and nothing
      // else of that folder's.
      ...userFolder(),
      ...this.reach.readable.map((d) => `(allow file-read* (subpath ${q(d)}))`),
      // The folders on the way to those: a path is resolved through them. Their
      // metadata only, never what is in them.
      ...ancestors([this.dir, ...this.reach.readable]).map((d) => `(allow file-read-metadata (literal ${q(d)}))`),
      // Never an agent's session files, which hold its token: one agent
      // reading another's could push as it.
      '(deny file-read* file-write* (regex #"/\\.session(/|$)"))',
      ...(this.reach.web ? [] : [
        '(deny network-outbound)',
        '(allow network-outbound (remote ip "localhost:*"))',
        // Chrome's own processes talk over Unix sockets.
        '(allow network-outbound (remote unix-socket))',
      ]),
      '',
    ].join('\n');
  }
}

/** What Chrome needs of the user's own folder under /private/var/folders. */
function userFolder(): string[] {
  const temp = realpathSync(execFileSync('getconf', ['DARWIN_USER_TEMP_DIR'], { encoding: 'utf8' }).trim());
  const user = dirname(temp);
  const q = (p: string) => JSON.stringify(p);
  const re = (p: string) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [
    `(allow file-read-metadata ${[...ancestorsOf(temp), temp, join(user, '0')].map((d) => `(literal ${q(d)})`).join(' ')})`,
    `(allow file-read* file-write* (regex #"^${re(temp)}/\\.?com\\.google\\.Chrome\\.[A-Za-z0-9]+(/|$)"))`,
    `(allow file-read* (subpath ${q(join(user, '0', 'com.apple.LaunchServices.dv'))}))`,
  ];
}

/** Every folder above `path`, root left out. */
function ancestorsOf(path: string): string[] {
  const out: string[] = [];
  for (let d = dirname(path); d !== '/'; d = dirname(d)) out.push(d);
  return out;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

/** The folders between the owner's home and each path, home and the paths left out. */
function ancestors(paths: string[]): string[] {
  const home = homedir();
  const out = new Set<string>();
  for (const p of paths) {
    if (!p.startsWith(home + '/')) continue;
    for (let d = dirname(p); d !== home && d.startsWith(home + '/'); d = dirname(d)) out.add(d);
  }
  return [...out];
}

/** Stops every process using a browser profile, and waits until none is left. */
async function stopUsing(profile: string): Promise<void> {
  const flag = `--user-data-dir=${profile}`;
  const pids = (): number[] => {
    try {
      return execFileSync('pgrep', ['-f', '--', flag], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number);
    } catch {
      return [];   // pgrep exits 1 when nothing matches
    }
  };
  for (const pid of pids()) try { process.kill(pid); } catch { /* gone already */ }
  for (let i = 0; i < 50 && pids().length; i++) await new Promise((r) => setTimeout(r, 100));
}
