// Creates the test fixture's repositories for a program rooted at `root`: a
// program repository carrying the files the platform provides, and the
// deliverable, `pkg`. Each starts as a bare repository with one commit on main.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Workspace, git } from '../packages/daemon/src/index.ts';
import type { Settings } from '../packages/shared/src/index.ts';

const HERE = new URL('.', import.meta.url).pathname;
const MOD = new URL('../packages/mcp/program-mod', import.meta.url).pathname;

export const FIXTURE_SETTINGS: Settings = {
  name: 'pkg-program',
  budget: 20,
  maxDepth: 2,
  maxLocal: 6,
  maxCloud: 0,
  defaultModel: 'haiku',
};

function seed(bare: string, files: (dir: string) => void, message: string): void {
  git(join(bare, '..'), 'init', '--quiet', '--bare', '--initial-branch=main', bare);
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

export function createFixture(root: string): Workspace {
  const ws = new Workspace(root);
  seed(join(ws.repos, 'program.git'), (dir) => {
    cpSync(join(HERE, 'program'), dir, { recursive: true });
    // The platform ships the program-mod in the repository, for cloud agents
    // (E14).
    cpSync(MOD, join(dir, 'plugins', 'program-mod'), { recursive: true, filter: (src) => !src.includes('/.claude-plugin/types') && !src.endsWith('/tsconfig.json') });
  }, 'program: founded');
  seed(join(ws.repos, 'pkg.git'), (dir) => cpSync(join(HERE, 'pkg'), dir, { recursive: true }), 'pkg: capitalize');
  return ws;
}
