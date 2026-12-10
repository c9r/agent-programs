// The JavaScript capstone's program: the program repository and the engine's,
// test262 split into a hidden part only the harness reads and a visible part
// the agents read, and what agents may reach to build Rust.
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { Workspace, git, type Reach } from '../../../packages/daemon/src/index.ts';
import { CAPSTONE } from '../setup.ts';
import { inScope, meta, testsUnder } from '../t262.ts';

export const SUITE262 = join(CAPSTONE, 'test262');
const HIDDEN_FILE = join(CAPSTONE, 'hidden-js.json');
const HERE = new URL('.', import.meta.url).pathname;
const FIXTURE = new URL('../../program/', import.meta.url).pathname;
const MOD = new URL('../../../packages/mcp/program-mod', import.meta.url).pathname;
const RUNNER = new URL('../t262.ts', import.meta.url).pathname;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** In-scope test files, relative to the suite's `test/`. */
function inScopeTests(): string[] {
  const root = join(SUITE262, 'test');
  return testsUnder(root).filter((f) => { const src = readFileSync(f, 'utf8'); return inScope(f, src, meta(src)); }).map((f) => relative(root, f));
}

/** The hidden tests: 2,000 in-scope tests drawn at random once and kept, for every arm and checkpoint. */
export function hiddenTests(): string[] {
  if (existsSync(HIDDEN_FILE)) return JSON.parse(readFileSync(HIDDEN_FILE, 'utf8'));
  const pool = inScopeTests();
  const rand = rng(20261209);
  const hidden: string[] = [];
  for (let i = 0; i < 2000; i++) hidden.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
  writeFileSync(HIDDEN_FILE, JSON.stringify(hidden.sort(), null, 2));
  return hidden;
}

/** The part of the suite the midway steer concerns: promises, async functions and generators. */
export function steeredSubset(test: string): boolean {
  return /Promise|async|await|generator|yield/i.test(test);
}

export function jsReach(root: string): Reach {
  return {
    readable: [join(root, 'suite'), join(homedir(), '.rustup'), join(homedir(), '.cargo', 'bin')],
    writable: [join(root, 'cargo')],
    // crates.io and nothing else: test262 is public, on GitHub, so the web and
    // the common hosts would hand agents the hidden tests.
    domains: ['crates.io', 'index.crates.io', 'static.crates.io'],
    common: false,
    web: false,
    env: { CARGO_HOME: join(root, 'cargo'), RUSTUP_HOME: join(homedir(), '.rustup'), TEST262: join(root, 'suite') },
  };
}

function seed(bare: string, files: (dir: string) => void, message: string): void {
  git(dirname(bare), 'init', '--quiet', '--bare', '--initial-branch=main', bare);
  const work = mkdtempSync(join(tmpdir(), 'ap-seed-'));
  try {
    git(work, 'init', '--quiet', '--initial-branch=main');
    files(work);
    git(work, 'add', '-A');
    git(work, '-c', 'user.name=platform', '-c', 'user.email=platform@agents.invalid', 'commit', '--quiet', '-m', message);
    git(work, 'push', '--quiet', bare, 'main');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function createJsCapstone(root: string): Workspace {
  const ws = new Workspace(root, jsReach(root));
  mkdirSync(join(root, 'cargo'), { recursive: true });
  // The visible suite, hard-linked: the harness, and every test but the hidden
  // ones.
  const hidden = new Set(hiddenTests());
  const visible = join(root, 'suite');
  const link = (from: string, to: string) => { mkdirSync(dirname(to), { recursive: true }); linkSync(from, to); };
  for (const f of testsUnder(join(SUITE262, 'harness'))) link(f, join(visible, relative(SUITE262, f)));
  for (const f of testsUnder(join(SUITE262, 'test'))) {
    const rel = relative(join(SUITE262, 'test'), f);
    if (!hidden.has(rel)) link(f, join(visible, 'test', rel));
  }
  seed(join(ws.repos, 'program.git'), (dir) => {
    for (const f of ['.claude', '.claude-plugin']) cpSync(join(FIXTURE, f), join(dir, f), { recursive: true });
    cpSync(join(HERE, 'program'), dir, { recursive: true });
    cpSync(MOD, join(dir, 'plugins', 'program-mod'), { recursive: true, filter: (src) => !src.includes('/.claude-plugin/types') && !src.endsWith('/tsconfig.json') });
    mkdirSync(join(dir, 'tools'), { recursive: true });
    cpSync(RUNNER, join(dir, 'tools', 't262.ts'));
    writeFileSync(join(dir, 'SUITE.md'), `# The suite\n\ntest262 is in \`${visible}\`, read-only: \`harness/\` and \`test/\`. The runner finds it through \`TEST262\` in your environment. ${hidden.size} in-scope tests are held out; the owner scores the engine on those.\n`);
  }, 'program: founded');
  seed(join(ws.repos, 'engine.git'), (dir) => cpSync(join(HERE, 'engine'), dir, { recursive: true, filter: (src) => !src.includes('/target') }), 'engine: the line protocol, nothing implemented');
  return ws;
}
