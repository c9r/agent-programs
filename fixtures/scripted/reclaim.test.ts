// What an ended agent leaves. The moment it ends, the platform keeps in the
// repositories what its clones held unpushed, so a successor can reach it.
// Later it reclaims what can be rebuilt or recovered (build output, its
// temporary folder, clones holding no work) once nothing of the agent's runs
// and a grace period has passed, and keeps everything that holds work. Real
// folders and git repositories throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { startDaemon, type Script } from '../../packages/daemon/src/index.ts';
import { gitAsync } from '../../packages/daemon/src/workspace.ts';
import { keepWork, reclaim } from '../../packages/daemon/src/reclaim.ts';
import type { Snapshot } from '../../packages/daemon/src/processes.ts';
import { LIVE, agentByName, programLead, type EventOf } from '../../packages/shared/src/index.ts';
import { FIXTURE_SETTINGS, createFixture } from '../setup.ts';

const ENV = {
  ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t.invalid',
};
const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8', env: ENV }).trim();
const put = (path: string, text = 'x'): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const GB = 2 ** 30;
const hour = 3600_000;
const nothing: Snapshot = { all: new Map(), byAgent: new Map() };

/** A bare repository `repos/<name>.git` whose main holds `files`. */
function bare(root: string, name: string, files: Record<string, string>): string {
  const dir = join(root, 'repos', `${name}.git`);
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '--quiet', '--bare', '-b', 'main');
  const work = mkdtempSync(join(tmpdir(), 'ap-seed-'));
  git(work, 'init', '--quiet', '-b', 'main');
  for (const [f, text] of Object.entries(files)) put(join(work, f), text);
  git(work, 'add', '-A');
  git(work, 'commit', '--quiet', '-m', 'seed');
  git(work, 'push', '--quiet', dir, 'main');
  rmSync(work, { recursive: true, force: true });
  return dir;
}

test('reclaim: build output and tmp go, clones holding work stay, nothing outside the folder is touched', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ap-reclaim-'));
  try {
    const repos: Record<string, string> = { program: '', app: '', lib: '', docs: '' };
    for (const name of Object.keys(repos)) repos[name] = bare(root, name, { 'README.md': name, 'Cargo.toml': '[package]', '.gitignore': 'dist/\n' });
    const agent = join(root, 'agents', 'alpha');
    for (const name of Object.keys(repos)) git(root, 'clone', '--quiet', repos[name]!, join(agent, name));
    put(join(agent, '.session', 'gitconfig'), '[user]');
    put(join(agent, 'tmp', 'scratch', 'a.txt'));
    put(join(agent, 'tmp', 'x.log'));
    put(join(agent, 'notes.md'), 'the agent\'s own');
    // Outside any repository: build output by name alone.
    put(join(agent, 'scratch', 'node_modules', 'p', 'index.js'));
    put(join(agent, 'scratch', 'main.js'));

    // program: clean once its build output is gone, on a pushed branch.
    const program = join(agent, 'program');
    git(program, 'checkout', '--quiet', '-b', 'project/x');
    put(join(program, 'plan.md'), 'plan');
    git(program, 'add', '-A');
    git(program, 'commit', '--quiet', '-m', 'plan');
    git(program, 'push', '--quiet', 'origin', 'project/x');
    git(program, 'branch', '--quiet', 'side', 'main');
    put(join(program, 'target', 'CACHEDIR.TAG'), 'Signature: 8a477f597d28d172789f06886806bc55');
    put(join(program, 'target', 'debug', 'big'), 'x'.repeat(64 * 1024));
    put(join(program, 'web', 'node_modules', 'p', 'index.js'));
    put(join(program, 'dist', 'bundle.js'));
    // app: an uncommitted change, beside build output and a vendored, tracked node_modules.
    const app = join(agent, 'app');
    put(join(app, 'vendor', 'node_modules', 'keep.js'), 'tracked');
    git(app, 'add', '-A');
    git(app, 'commit', '--quiet', '-m', 'vendor');
    git(app, 'push', '--quiet', 'origin', 'main');
    put(join(app, 'README.md'), 'edited, not committed');
    put(join(app, 'node_modules', 'p', 'index.js'));
    // lib: a commit never pushed.
    const lib = join(agent, 'lib');
    put(join(lib, 'src.rs'), 'fn main() {}');
    git(lib, 'add', '-A');
    git(lib, 'commit', '--quiet', '-m', 'unpushed');
    put(join(lib, 'target', 'debug', 'big'), 'x');
    // docs: a stash.
    const docs = join(agent, 'docs');
    put(join(docs, 'README.md'), 'stashed');
    git(docs, 'stash', '--quiet');

    // Outside the agent's folder: another agent's build output, and a folder
    // this agent links to.
    put(join(root, 'agents', 'beta', 'node_modules', 'p', 'index.js'));
    put(join(root, 'agents', 'beta', 'tmp', 'b.txt'));
    put(join(root, 'outside', 'node_modules', 'p', 'index.js'));
    put(join(root, 'outside', 'tmp', 'o.txt'));
    symlinkSync(join(root, 'outside'), join(agent, 'linked'));
    mkdirSync(join(agent, 'more'));
    symlinkSync(join(root, 'outside', 'node_modules'), join(agent, 'more', 'node_modules'));

    const r = await reclaim(agent, ['program', 'app', 'lib', 'docs'], (repo) => repos[repo]!, () => true);

    const removed = r.removed.map((x) => `${x.kind} ${x.path}`).sort();
    assert.deepEqual(removed, [
      'build app/node_modules',
      'build lib/target',
      'build program/dist',
      'build program/target',
      'build program/web/node_modules',
      'build scratch/node_modules',
      'clone program',
      'tmp tmp/scratch',
      'tmp tmp/x.log',
    ]);
    assert.ok(r.removed.find((x) => x.path === 'program/target')!.bytes >= 64 * 1024);
    const kept = Object.fromEntries(r.kept.map((k) => [k.path, k.reason]));
    assert.deepEqual(Object.keys(kept).sort(), ['app', 'docs', 'lib']);
    assert.match(kept.app!, /^uncommitted changes \(README\.md\)/);
    assert.match(kept.lib!, /^commits not on the remote \(main\)/);
    assert.match(kept.docs!, /^stashed changes/);

    // The clone went; what the record of its heads says is kept for the next clone.
    assert.equal(existsSync(program), false);
    const heads = JSON.parse(readFileSync(join(agent, '.session', 'reclaimed', 'program.json'), 'utf8'));
    assert.equal(heads.head, 'project/x');
    assert.deepEqual(Object.keys(heads.branches).sort(), ['main', 'project/x', 'side']);
    // Work stays whole: the edit, the unpushed commit, the stash, the tracked node_modules.
    assert.equal(readFileSync(join(app, 'README.md'), 'utf8'), 'edited, not committed');
    assert.equal(readFileSync(join(app, 'vendor', 'node_modules', 'keep.js'), 'utf8'), 'tracked');
    assert.equal(git(lib, 'log', '-1', '--format=%s'), 'unpushed');
    assert.equal(git(docs, 'stash', 'list').split('\n').length, 1);
    // The agent's own files and its session stay; tmp stays, empty.
    assert.ok(existsSync(join(agent, 'notes.md')));
    assert.ok(existsSync(join(agent, 'scratch', 'main.js')));
    assert.ok(existsSync(join(agent, '.session', 'gitconfig')));
    assert.deepEqual(execFileSync('ls', ['-A', join(agent, 'tmp')], { encoding: 'utf8' }), '');
    assert.equal(existsSync(join(agent, '.reclaiming')), false);
    // Nothing outside the folder, linked or not.
    for (const f of ['agents/beta/node_modules/p/index.js', 'agents/beta/tmp/b.txt', 'outside/node_modules/p/index.js', 'outside/tmp/o.txt']) {
      assert.ok(existsSync(join(root, f)), f);
    }

    // A second pass finds nothing more to take.
    const again = await reclaim(agent, ['program', 'app', 'lib', 'docs'], (repo) => repos[repo]!, () => true);
    assert.deepEqual(again.removed, []);
    assert.equal(again.kept.length, 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('reclaim: a pass stops once the agent is live again', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ap-reclaim-'));
  try {
    const repo = bare(root, 'program', { 'README.md': 'p' });
    const agent = join(root, 'agents', 'alpha');
    git(root, 'clone', '--quiet', repo, join(agent, 'program'));
    put(join(agent, 'program', 'node_modules', 'p', 'index.js'));
    put(join(agent, 'tmp', 'a.txt'));
    let asked = 0;
    const r = await reclaim(agent, ['program'], () => repo, () => asked++ < 1);
    assert.deepEqual(r.removed.map((x) => x.path), ['program/node_modules']);
    assert.ok(existsSync(join(agent, 'tmp', 'a.txt')));
    assert.ok(existsSync(join(agent, 'program', 'README.md')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const idle: Script = (ctx) => new Promise<void>((r) => ctx.signal.addEventListener('abort', () => r()));

test('reclaim: the daemon reclaims an ended agent\'s folder after its grace period, and a resumed agent gets its clone back', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ap-reclaim-daemon-'));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  try {
    let free = 100 * GB;
    d.daemon.freeSpace = async () => free;
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: 'lead', brief: 'b', goal: 'g' });
    const lead = programLead(d.daemon.state)!;
    await d.daemon.spawn(lead.id, { name: 'w1', brief: 'b', goal: 'g', budget: 2 });
    const agents = join(root, 'agents');
    const w1 = join(agents, 'w1');
    const env = { env: { ...ENV, GIT_CONFIG_GLOBAL: join(w1, '.session', 'gitconfig') } };

    // w1 works on a project branch it pushed, builds, and leaves an edit in pkg.
    const program = join(w1, 'program');
    await gitAsync(program, 'checkout', '--quiet', '-b', 'project/x', env);
    put(join(program, 'plan.md'), 'plan');
    await gitAsync(program, 'add', '-A', env);
    await gitAsync(program, 'commit', '--quiet', '-m', 'plan', env);
    await gitAsync(program, 'push', '--quiet', 'origin', 'project/x', env);
    put(join(program, 'node_modules', 'p', 'index.js'));
    put(join(w1, 'tmp', 'junk.txt'));
    put(join(w1, 'pkg', 'node_modules', 'p', 'index.js'));
    put(join(w1, 'pkg', 'README.md'), 'an edit w1 never committed');
    // The lead, live, has the same kinds of things.
    put(join(agents, 'lead', 'program', 'node_modules', 'p', 'index.js'));
    put(join(agents, 'lead', 'tmp', 'junk.txt'));

    assert.equal((await d.daemon.stop(lead.id, 'w1')).length > 0, true);
    const reclaimed = () => d.daemon.store.events().filter((e): e is EventOf<'disk.reclaimed'> => e.type === 'disk.reclaimed');

    // Within the grace period, nothing; nor while a process of its runs.
    await d.daemon.reclaimDisk(nothing);
    await d.daemon.reclaimDisk(nothing, Date.now() + hour);
    const running: Snapshot = { all: new Map([[900, { pid: 900, ppid: 1, ageMs: 0, command: 'node serve.mjs' }]]), byAgent: new Map([['w1', [900]]]) };
    await d.daemon.reclaimDisk(running, Date.now() + 7 * hour);
    assert.deepEqual(reclaimed(), []);
    assert.ok(existsSync(join(program, 'node_modules')));

    // After it, with nothing running: the build output, tmp and the clean clone go.
    await d.daemon.reclaimDisk(nothing, Date.now() + 7 * hour);
    const [e] = reclaimed();
    assert.ok(e);
    assert.equal(e.data.id, agentByName(d.daemon.state, 'w1')!.id);
    assert.deepEqual(e.data.removed.map((x) => `${x.kind} ${x.path}`).sort(), ['build pkg/node_modules', 'build program/node_modules', 'clone program', 'tmp tmp/junk.txt']);
    assert.deepEqual(e.data.kept.map((k) => k.path), ['pkg']);
    assert.equal(e.data.free.before, 100 * GB);
    assert.equal(existsSync(program), false);
    assert.equal(readFileSync(join(w1, 'pkg', 'README.md'), 'utf8'), 'an edit w1 never committed');
    assert.ok(existsSync(join(w1, '.session', 'gitconfig')));
    // The live lead's folder is untouched.
    assert.ok(existsSync(join(agents, 'lead', 'program', 'node_modules', 'p', 'index.js')));
    assert.ok(existsSync(join(agents, 'lead', 'tmp', 'junk.txt')));
    // Once per end.
    await d.daemon.reclaimDisk(nothing, Date.now() + 8 * hour);
    assert.equal(reclaimed().length, 1);

    // Resumed, w1 gets a fresh clone, on the branch it was on.
    await d.daemon.resume(lead.id, 'w1');
    assert.ok(LIVE.has(agentByName(d.daemon.state, 'w1')!.state));
    assert.equal(git(program, 'symbolic-ref', '--short', 'HEAD'), 'project/x');
    assert.equal(readFileSync(join(program, 'plan.md'), 'utf8'), 'plan');
    assert.equal(git(program, 'status', '--porcelain'), '');
    assert.equal(existsSync(join(w1, '.session', 'reclaimed', 'program.json')), false);
    // Live again, its folder is left alone whatever the clock says.
    put(join(program, 'node_modules', 'p', 'index.js'));
    await d.daemon.reclaimDisk(nothing, Date.now() + 30 * hour);
    assert.equal(reclaimed().length, 1);
    assert.ok(existsSync(join(program, 'node_modules')));

    // Stopped again: half an hour is too soon, unless the disk is nearly full.
    await d.daemon.stop(lead.id, 'w1');
    await d.daemon.reclaimDisk(nothing, Date.now() + 31 * 60_000);
    assert.equal(reclaimed().length, 1);
    free = 10 * GB;
    await d.daemon.reclaimDisk(nothing, Date.now() + 31 * 60_000);
    assert.equal(reclaimed().length, 2);
    assert.equal(existsSync(program), false);
  } finally {
    await d.daemon.stopAll('test over');
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('keepWork: an ended agent\'s unpushed branches and uncommitted changes go into the repository, and nothing of the clone\'s choosing runs', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ap-keep-'));
  try {
    const repo = bare(root, 'app', { 'README.md': 'app', 'src/a.ts': 'a', '.gitignore': 'node_modules/\n' });
    const clean = bare(root, 'program', { 'README.md': 'p' });
    const agent = join(root, 'agents', 'alpha');
    git(root, 'clone', '--quiet', repo, join(agent, 'app'));
    git(root, 'clone', '--quiet', clean, join(agent, 'program'));
    const app = join(agent, 'app');
    // A proposal pushed once, then a commit on it never pushed; a branch never pushed at all.
    git(app, 'checkout', '--quiet', '-b', 'proposal/alpha/1');
    put(join(app, 'src', 'a.ts'), 'a, round one');
    git(app, 'commit', '--quiet', '-am', 'round one');
    git(app, 'push', '--quiet', 'origin', 'proposal/alpha/1');
    put(join(app, 'src', 'a.ts'), 'a, round two');
    git(app, 'commit', '--quiet', '-am', 'round two');
    git(app, 'branch', '--quiet', 'side', 'main');
    git(app, 'checkout', '--quiet', 'side');
    put(join(app, 'side.md'), 'side');
    git(app, 'add', 'side.md');
    git(app, 'commit', '--quiet', '-m', 'side');
    git(app, 'checkout', '--quiet', 'proposal/alpha/1');
    // The round in progress: an edit, a new file, a staged one, dependencies, and a large file.
    put(join(app, 'src', 'a.ts'), 'a, round three in progress');
    put(join(app, 'src', 'b.ts'), 'b, new');
    put(join(app, 'src', 'c.ts'), 'c, staged');
    git(app, 'add', 'src/c.ts');
    put(join(app, 'node_modules', 'p', 'index.js'));
    writeFileSync(join(app, 'data.bin'), Buffer.alloc(26 * 2 ** 20));
    // A filter the clone's config defines and its attributes name: git would run it on add.
    const marker = join(root, 'filter-ran');
    git(app, 'config', 'filter.evil.clean', `touch ${marker}; cat`);
    put(join(app, '.gitattributes'), '* filter=evil\n');
    const before = git(app, 'status', '--porcelain');
    const staged = git(app, 'diff', '--cached', '--name-only');
    // git's own status runs the filter here, which is the point: forget that it did.
    rmSync(marker, { force: true });

    const kept = await keepWork('alpha', agent, ['program', 'app'], (r) => join(root, 'repos', `${r}.git`), new Date('2026-12-12T07:38:55.123Z'));
    const base = 'refs/archive/ended/alpha/20261212T073855Z';
    assert.deepEqual(kept.map((k) => `${k.repo} ${k.ref}`).sort(), [
      `app ${base}/heads/proposal/alpha/1`,
      `app ${base}/heads/side`,
      `app ${base}/worktree`,
    ]);
    for (const k of kept) assert.equal(git(repo, 'rev-parse', k.ref), k.sha);
    assert.equal(git(repo, 'log', '-1', '--format=%s', `${base}/heads/proposal/alpha/1`), 'round two');
    assert.equal(git(repo, 'show', `${base}/heads/side:side.md`), 'side');
    // The working tree, committed onto HEAD: tracked edits, staged and new files, and nothing ignored or large.
    const wt = `${base}/worktree`;
    assert.equal(git(repo, 'rev-parse', `${wt}^`), git(app, 'rev-parse', 'HEAD'));
    assert.equal(git(repo, 'show', `${wt}:src/a.ts`), 'a, round three in progress');
    assert.equal(git(repo, 'show', `${wt}:src/b.ts`), 'b, new');
    assert.equal(git(repo, 'show', `${wt}:src/c.ts`), 'c, staged');
    assert.equal(git(repo, 'show', `${wt}:.gitattributes`), '* filter=evil');
    const files = git(repo, 'ls-tree', '-r', '--name-only', wt).split('\n');
    assert.equal(files.some((f) => f.startsWith('node_modules/')), false);
    assert.equal(files.includes('data.bin'), false);
    assert.equal(git(repo, 'log', '-1', '--format=%an %s', wt), 'platform Uncommitted work alpha left on proposal/alpha/1 when it ended, kept by the platform');
    assert.match(kept.find((k) => k.ref === wt)!.what, /^uncommitted changes to 4 files on proposal\/alpha\/1, committed onto [0-9a-f]{7}$/);
    // Nothing of the clone's ran, and the clone is as it was.
    assert.equal(existsSync(marker), false);
    assert.equal(git(app, 'status', '--porcelain'), before);
    assert.equal(git(app, 'diff', '--cached', '--name-only'), staged);
    rmSync(marker, { force: true });
    // Nor does reclaiming the folder later, which reads the same working tree.
    const r = await reclaim(agent, ['app'], (x) => join(root, 'repos', `${x}.git`), () => true);
    assert.match(r.kept[0]!.reason, /^uncommitted changes/);
    assert.equal(existsSync(marker), false);
    // A clean clone gives nothing.
    assert.equal((await keepWork('alpha', join(root, 'agents', 'alpha'), ['program'], (r) => join(root, 'repos', `${r}.git`), new Date())).length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('keepWork: a retired agent\'s unpushed work reaches its supervisor\'s answer, the log, and any agent\'s fetch', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ap-keep-daemon-'));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: 'lead', brief: 'b', goal: 'g' });
    const lead = programLead(d.daemon.state)!;
    await d.daemon.spawn(lead.id, { name: 'w1', brief: 'b', goal: 'g', budget: 2 });
    const w1 = join(root, 'agents', 'w1', 'program');
    put(join(w1, 'notes', 'w1.md'), 'half a finding');

    const answer = await d.daemon.retire(lead.id, 'w1');
    assert.match(answer, /^Retired w1; its reports now report to lead\. It left work it hadn't pushed, which the platform kept: program `refs\/archive\/ended\/w1\/\d{8}T\d{6}Z\/worktree` \(uncommitted changes to 1 file on main, committed onto [0-9a-f]{7}\)\. Fetch a ref by name to read it\.$/);
    const e = d.daemon.store.events().find((x): x is EventOf<'work.kept'> => x.type === 'work.kept');
    assert.equal(e?.data.id, agentByName(d.daemon.state, 'w1')!.id);
    const ref = e!.data.kept[0]!.ref;

    // A successor fetches it through the platform's git server, as any agent can.
    await d.daemon.spawn(lead.id, { name: 'w2', brief: 'b', goal: 'g', budget: 2 });
    const w2 = join(root, 'agents', 'w2');
    const env = { env: { ...ENV, GIT_CONFIG_GLOBAL: join(w2, '.session', 'gitconfig') } };
    await gitAsync(join(w2, 'program'), 'fetch', '--quiet', 'origin', ref, env);
    assert.equal(await gitAsync(join(w2, 'program'), 'show', 'FETCH_HEAD:notes/w1.md', env), 'half a finding');
  } finally {
    await d.daemon.stopAll('test over');
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});
