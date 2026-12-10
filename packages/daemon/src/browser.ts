import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
 * inside a sandbox profile of the platform's own instead: none of the owner's
 * files but its own folder and the folders it is given, and only
 * loopback unless the program reaches the web. Chrome's own sandbox can't start
 * nested in that profile, so it is off; the profile is the confinement.
 */
export class ProgramBrowser {
  /** The DevTools endpoint agents connect to, once the browser is up. */
  endpoint: string | null = null;
  private proc: ChildProcess | null = null;
  /** Chosen once, so the endpoint in every session's environment stays right across restarts. */
  private port = 0;
  private closing = false;
  private readonly dir: string;
  private readonly reach: BrowserReach;

  constructor(root: string, reach: BrowserReach) {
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
    // A browser left from an earlier daemon of this program, one that didn't
    // close, still holds the profile.
    await stopUsing(profile);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    mkdirSync(profile, { recursive: true });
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
    ], { stdio: 'ignore' });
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
      // Nothing of the owner's: their home is closed but for the folders the
      // browser is given.
      `(deny file-read* file-write* (subpath ${q(homedir())}))`,
      `(allow file-read* (literal ${q(homedir())}))`,
      `(allow file-read* file-write* (subpath ${q(this.dir)}))`,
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
