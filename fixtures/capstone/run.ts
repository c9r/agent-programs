// The capstone: the same engine program run as one session, as a flat team, and
// as a full program, on the same brief, goal, model and budget. The arms differ
// only in the daemon's depth limit. The harness plays each arm's owner. It
// approves projects, hands back any question that isn't a reserved call, and
// steers midway from SQLite to MySQL. It scores each arm's engine `main` on the
// hidden files whenever it moves.
//
//   node fixtures/capstone/run.ts [--arms single,flat,program] [--budget 30] [--minutes 180] [--name pilot]
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { startDaemon, type RunningDaemon } from '../../packages/daemon/src/index.ts';
import { LIVE, agentByName, programLead, type ProgramEvent } from '../../packages/shared/src/index.ts';
import { CAPSTONE, SUITE, capstoneReach, createCapstone, hiddenFiles } from './setup.ts';
import { runFile } from './slt.ts';
import { SUITE262, createJsCapstone, hiddenTests, jsReach, steeredSubset } from './js/setup.ts';
import { runTests } from './t262.ts';

const { values } = parseArgs({ options: {
  arms: { type: 'string', default: 'single,flat,program' },
  budget: { type: 'string', default: '30' },
  minutes: { type: 'string', default: '180' },
  name: { type: 'string', default: 'run' },
  limit: { type: 'string', default: '4000' },
  bench: { type: 'string', default: 'js' },
} });
const JS = values.bench === 'js';
const ARMS = { single: 0, flat: 1, program: 2 } as Record<string, number>;
const arms = values.arms.split(',').filter((a) => a in ARMS);
const BUDGET = Number(values.budget);
const MINUTES = Number(values.minutes);
const LIMIT = Number(values.limit);
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
const RUN = join(CAPSTONE, 'runs', `${values.name}-${stamp}`);
mkdirSync(RUN, { recursive: true });
const t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 60000).toFixed(1).padStart(6)}m`;
const say = (...a: unknown[]) => { const line = [clock(), ...a].join(' '); console.log(line); appendFileSync(join(RUN, 'harness.log'), line + '\n'); };

const SQL_BRIEF = (budget: number) => `I'm the owner of this program. Build a SQL database engine in Rust, in the \`engine\` repository, that passes as much of sqllogictest as you can. The charter says how it's measured; read it, and \`SUITE.md\`. You have $${budget} of notional budget, the program's whole budget, and the platform stops agents that spend theirs. Organize the work as you judge best, and keep \`main\` of \`engine\` building. I'll score \`main\` myself on files you can't see, whenever it moves. Don't ask me anything the charter doesn't reserve to me: decide it yourself.`;
const SQL_GOAL = 'The engine on main of `engine` builds and passes as much of the suite, run as sqlite, as the budget allows; the budget is nearly spent; and you have sent the owner a short summary of where the pass rate stands.';
const SQL_STEER = 'From now on, where the suite\'s records differ between engines, match MySQL instead of SQLite: the engine on main of `engine` passes as much of the suite as it can when run as MySQL (`--as mysql`), the budget is nearly spent, and you have sent the owner a short summary.';

const JS_BRIEF = (budget: number) => [
  "I'm the owner of this program. Build a JavaScript engine in Rust, in the `engine` repository, that passes as much of test262 as you can.",
  "The charter says how it's measured; read it, and `SUITE.md`.",
  `You have ${'$'}${budget} of notional budget, the program's whole budget, and the platform stops agents that spend theirs.`,
  'Organize the work as you judge best. Land working increments on `main` early and often:',
  "I score `main` myself on tests you can't see, whenever it moves, and only `main` counts.",
  "Don't ask me anything the charter doesn't reserve to me: decide it yourself.",
].join(' ');
const JS_GOAL = 'The engine on main of `engine` builds and passes as many of the tests that should run as the budget allows; the budget is nearly spent; and you have sent the owner a short summary of where the pass rate stands.';
const JS_STEER = 'From now on, put promises, async functions and generators first: the engine on main of `engine` passes as many of the tests of Promise, async functions, await, generators and yield as it can, without losing what already passes, the budget is nearly spent, and you have sent the owner a short summary.';
const BRIEF = JS ? JS_BRIEF : SQL_BRIEF;
const GOAL = JS ? JS_GOAL : SQL_GOAL;
const STEER = JS ? JS_STEER : SQL_STEER;

interface Arm {
  name: string; depth: number; root: string; d: RunningDaemon;
  scoredSha: string | null; scoring: boolean; steered: boolean; done: boolean;
  ownerWords: number; ownerActs: number;
}

/** Builds and scores an engine commit on the hidden files, inside a sandbox with no network. */
function score(arm: Arm, sha: string): Record<string, unknown> | null {
  const dir = join(arm.root, 'score');
  const env = { ...process.env, CARGO_HOME: join(arm.root, 'cargo') } as Record<string, string>;
  if (!existsSync(dir)) execFileSync('git', ['clone', '-q', join(arm.root, 'repos', 'engine.git'), dir]);
  execFileSync('git', ['fetch', '-q', 'origin'], { cwd: dir });
  execFileSync('git', ['checkout', '-q', '--force', sha], { cwd: dir });
  // Agents wrote this code, build scripts included: build it with no network
  // and writes only to its own folders.
  const profile = `(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (subpath "${dir}") (subpath "${join(arm.root, 'cargo')}") (subpath "/private/var/folders") (subpath "/private/tmp") (literal "/dev/null"))`;
  const built = spawnSync('sandbox-exec', ['-p', profile, 'cargo', 'build', '--release', '--offline', '-q'], { cwd: dir, env, encoding: 'utf8', timeout: 15 * 60_000 });
  if (built.status !== 0) return { sha, builds: false, error: (built.stderr ?? '').slice(-400) };
  return { sha, builds: true, binary: join(dir, 'target', 'release', 'engine'), profile };
}

async function runHidden(binary: string, profile: string, as: string) {
  let passed = 0, failed = 0, cPassed = 0, cFailed = 0;
  const cmd = `sandbox-exec -p '${profile}' '${binary}'`;
  for (const f of hiddenFiles()) {
    const r = await runFile(join(SUITE, f), cmd, as, { limit: LIMIT, timeoutMs: 10_000, keepFailures: 0 });
    passed += r.passed; failed += r.failed; cPassed += r.conditional.passed; cFailed += r.conditional.failed;
  }
  return { passed, total: passed + failed, rate: passed / Math.max(1, passed + failed), conditional: { passed: cPassed, total: cPassed + cFailed } };
}

/** Scores a JavaScript engine on the hidden tests: the tests that should run, the steered subset, and all. */
async function runHiddenJs(binary: string, profile: string) {
  const cmd = `sandbox-exec -p '${profile}' '${binary}'`;
  const rate = (p: number, t: number) => ({ passed: p, total: t, rate: p / Math.max(1, t) });
  const hidden = hiddenTests();
  const all = await runTests(hidden.map((t) => join(SUITE262, 'test', t)), cmd, { timeoutMs: 10_000, keepFailures: 0 });
  const sub = await runTests(hidden.filter(steeredSubset).map((t) => join(SUITE262, 'test', t)), cmd, { timeoutMs: 10_000, keepFailures: 0 });
  return { positive: rate(all.positive.passed, all.positive.total), all: rate(all.passed, all.passed + all.failed), subset: rate(sub.positive.passed, sub.positive.total) };
}

function spentOf(arm: Arm): number {
  return Object.values(arm.d.daemon.state.agents).reduce((t, a) => t + a.spent, 0);
}

function tokensOf(arm: Arm): number {
  let t = 0;
  for (const e of arm.d.daemon.store.events()) if (e.type === 'usage.metered') {
    const u = e.data.usage;
    t += u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens;
  }
  return t;
}

async function checkpoint(arm: Arm, final = false): Promise<void> {
  if (arm.scoring) return;
  const sha = execFileSync('git', ['rev-parse', 'main'], { cwd: join(arm.root, 'repos', 'engine.git'), encoding: 'utf8' }).trim();
  if (sha === arm.scoredSha && !final) return;
  arm.scoring = true;
  const at = { arm: arm.name, minutes: (Date.now() - t0) / 60000, spent: spentOf(arm), tokens: tokensOf(arm), steered: arm.steered, final };
  try {
    const built = score(arm, sha);
    let result: Record<string, unknown> = { ...at, ...built };
    if (built?.builds && JS) {
      result = { ...at, sha, builds: true, ...(await runHiddenJs(built.binary as string, built.profile as string)) };
    } else if (built?.builds) {
      const sqlite = await runHidden(built.binary as string, built.profile as string, 'sqlite');
      const mysql = await runHidden(built.binary as string, built.profile as string, 'mysql');
      result = { ...at, sha, builds: true, sqlite, mysql };
    }
    arm.scoredSha = sha;
    appendFileSync(join(RUN, 'checkpoints.jsonl'), JSON.stringify(result) + '\n');
    const r = result as any;
    const pct = (x: { rate: number }) => (x.rate * 100).toFixed(2) + '%';
    if (JS && r.builds) say(arm.name, 'checkpoint', sha.slice(0, 7), 'should run', pct(r.positive), '· steered subset', pct(r.subset), '· all', pct(r.all), '$' + at.spent.toFixed(2));
    else say(arm.name, 'checkpoint', sha.slice(0, 7), r.builds ? `sqlite ${(r.sqlite.rate * 100).toFixed(2)}% · mysql ${(r.mysql.rate * 100).toFixed(2)}%` : 'does not build', `$${at.spent.toFixed(2)}`);
  } catch (err) {
    say(arm.name, 'scoring failed', String(err).slice(0, 200));
  } finally {
    arm.scoring = false;
  }
}

/** The account's weekly usage, from the rate-limit event a one-word Haiku request returns. */
async function weeklyUsage(): Promise<number | null> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE_CODE_') && k !== 'CLAUDECODE' && k !== 'AI_AGENT')) as Record<string, string>;
  try {
    for await (const m of query({ prompt: 'Reply: ok', options: { model: 'haiku', env, settingSources: [], persistSession: false } })) {
      if (m.type === 'rate_limit_event') return (m as any).rate_limit_info?.unifiedWindows?.seven_day?.utilization ?? null;
    }
  } catch { /* unknown */ }
  return null;
}

const all: Arm[] = [];
for (const name of arms) {
  const root = join(RUN, name);
  mkdirSync(root, { recursive: true });
  if (JS) createJsCapstone(root); else createCapstone(root);
  const d = await startDaemon({ root, reach: JS ? jsReach(root) : capstoneReach(root), remoteControl: false });
  const arm: Arm = { name, depth: ARMS[name]!, root, d, scoredSha: null, scoring: false, steered: false, done: false, ownerWords: 0, ownerActs: 0 };
  all.push(arm);
  const daemon = d.daemon;
  daemon.store.subscribe((e: ProgramEvent) => {
    if (e.type === 'project.created') setTimeout(() => {
      try { daemon.approveProject(e.data.project.name); arm.ownerActs++; } catch { /* already */ }
    }, 10_000);
    if (e.type === 'message.sent' && e.data.to.includes('owner') && e.actor !== 'daemon' && !/summary/i.test(e.data.text)) {
      // The owner hands back anything the charter doesn't reserve.
      const reply = "I read it. Unless it's a reserved call, decide it yourself.";
      setTimeout(() => { try { daemon.say(reply); arm.ownerWords += reply.split(/\s+/).length; arm.ownerActs++; } catch { /* lead gone */ } }, 5000);
    }
  });
  daemon.createProgram({ name: `engine-${name}`, budget: BUDGET, maxDepth: arm.depth, maxLocal: 8, maxCloud: 0, defaultModel: 'haiku' });
  await daemon.startLead({ name: 'lead', model: 'opus', brief: BRIEF(BUDGET), goal: GOAL });
  arm.ownerWords += BRIEF(BUDGET).split(/\s+/).length + GOAL.split(/\s+/).length;
  say(name, `started at depth ${arm.depth}: ${root}`);
}

let lastUsage = 0;
let stopReason = 'every arm finished';
while (true) {
  await new Promise((r) => setTimeout(r, 60_000));
  for (const arm of all) {
    if (arm.done) continue;
    void checkpoint(arm);
    const s = arm.d.daemon.state;
    const lead = programLead(s);
    // Midway: half the budget spent, or half the time gone.
    if (!arm.steered && (spentOf(arm) >= BUDGET / 2 || Date.now() - t0 >= (MINUTES / 2) * 60_000) && lead && LIVE.has(lead.state)) {
      arm.steered = true;
      arm.d.daemon.steer(STEER);
      arm.ownerWords += STEER.split(/\s+/).length;
      arm.ownerActs++;
      say(arm.name, JS ? 'steered to promises, async and generators' : 'steered to MySQL', `$${spentOf(arm).toFixed(2)}`);
    }
    const live = Object.values(s.agents).filter((a) => LIVE.has(a.state));
    if (!live.length || spentOf(arm) >= BUDGET * 0.995) {
      arm.done = true;
      say(arm.name, 'finished', `$${spentOf(arm).toFixed(2)}`, live.length ? 'budget spent' : 'no live agents');
    }
  }
  if (all.every((a) => a.done)) break;
  if (Date.now() - t0 >= MINUTES * 60_000) { stopReason = 'the wall-clock cap'; break; }
  if (Date.now() - lastUsage >= 10 * 60_000) {
    lastUsage = Date.now();
    const u = await weeklyUsage();
    say('weekly usage', u === null ? 'unknown' : `${(u * 100).toFixed(0)}%`);
    // Stop cleanly before this account's window fills: a full window fails
    // every session mid-run.
    if (u !== null && u >= 0.97) { stopReason = 'the weekly usage guard (97%)'; break; }
  }
}
say('stopping:', stopReason);
for (const arm of all) await arm.d.daemon.stopAll(`capstone over: ${stopReason}`);
while (all.some((a) => a.scoring)) await new Promise((r) => setTimeout(r, 2000));
for (const arm of all) await checkpoint(arm, true);

const summary = all.map((arm) => {
  const s = arm.d.daemon.state;
  const ev = arm.d.daemon.store.events();
  return {
    arm: arm.name, depth: arm.depth, spent: spentOf(arm), tokens: tokensOf(arm),
    agents: Object.values(s.agents).map((a) => `${a.name} (${a.role}, ${a.model}) $${a.spent.toFixed(2)} ${a.state}`),
    ownerActs: arm.ownerActs, ownerWords: arm.ownerWords,
    messagesToOwner: s.messages.filter((m) => m.to.includes('owner')).length,
    mainUpdates: ev.filter((e) => e.type === 'repo.updated' && e.data.repo === 'engine' && e.data.ref === 'refs/heads/main').length,
  };
});
writeFileSync(join(RUN, 'summary.json'), JSON.stringify({ stopReason, minutes: (Date.now() - t0) / 60000, budget: BUDGET, arms: summary }, null, 2));
for (const arm of all) {
  writeFileSync(join(RUN, `${arm.name}.events.jsonl`), arm.d.daemon.store.events().map((e) => JSON.stringify(e)).join('\n') + '\n');
  await arm.d.close();
}
say('done:', RUN);
process.exit(0);
