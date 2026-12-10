// The capstone: a git host made for agents, on Cloudflare. Creates the
// program's repositories (the program repository, with the charter and the
// owner's notes, and an empty `githost`) and says what its agents may reach to
// build Rust, WebAssembly and Workers locally.
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Workspace, git, type Reach } from '../../../packages/daemon/src/index.ts';

const HERE = new URL('.', import.meta.url).pathname;
const FIXTURE = new URL('../../program/', import.meta.url).pathname;
const MOD = new URL('../../../packages/mcp/program-mod', import.meta.url).pathname;

export const GITHOST = join(homedir(), '.agent-programs', 'githost');

/**
 * Rust with its wasm32 target, and caches of the program's own, beyond what
 * every program reaches: the package registries, GitHub, loopback servers for
 * `wrangler dev`, and the web. The owner's home stays unreadable, and with it
 * every credential in it.
 */
export function githostReach(root: string): Reach {
  return {
    readable: [join(homedir(), '.rustup'), join(homedir(), '.cargo', 'bin')],
    writable: [join(root, 'cache')],
    env: {
      CARGO_HOME: join(root, 'cache', 'cargo'),
      RUSTUP_HOME: join(homedir(), '.rustup'),
      // pnpm 12 reads its settings from pnpm_config_*, not npm_config_*. Without
      // this every agent falls back to a store of its own beside its clone.
      pnpm_config_store_dir: join(root, 'cache', 'pnpm-store'),
      npm_config_cache: join(root, 'cache', 'npm'),
      XDG_CACHE_HOME: join(root, 'cache', 'xdg'),
      WRANGLER_SEND_METRICS: 'false',
    },
    web: true,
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

export function createGithost(root: string): Workspace {
  const ws = new Workspace(root, githostReach(root));
  for (const d of ['cargo', 'pnpm-store', 'npm', 'xdg']) mkdirSync(join(root, 'cache', d), { recursive: true });
  seed(join(ws.repos, 'program.git'), (dir) => {
    for (const f of ['.claude', '.claude-plugin']) cpSync(join(FIXTURE, f), join(dir, f), { recursive: true });
    cpSync(join(HERE, 'program'), dir, { recursive: true });
    cpSync(MOD, join(dir, 'plugins', 'program-mod'), { recursive: true, filter: (src) => !src.includes('/.claude-plugin/types') && !src.endsWith('/tsconfig.json') });
  }, 'program: founded');
  seed(join(ws.repos, 'githost.git'), (dir) => cpSync(join(HERE, 'githost'), dir, { recursive: true }), 'githost: empty');
  return ws;
}
