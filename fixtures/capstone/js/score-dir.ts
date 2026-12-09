// Scores a JavaScript engine built from a folder on the hidden tests, as the
// harness would: for calibration.
//   node fixtures/capstone/js/score-dir.ts <engine folder>
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { SUITE262, hiddenTests, steeredSubset } from './setup.ts';
import { runTests } from '../t262.ts';
const dir = process.argv[2]!;
const profile = `(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (subpath "${dir}") (subpath "/private/var/folders") (subpath "/private/tmp") (literal "/dev/null"))`;
const b = spawnSync('sandbox-exec', ['-p', profile, 'cargo', 'build', '--release', '--offline', '-q'], { cwd: dir, encoding: 'utf8', env: { ...process.env, CARGO_HOME: process.env.CARGO_HOME ?? join(dir, '..', '..', '..', '..', '..', 'cargo') } });
if (b.status !== 0) { console.log('does not build:', b.stderr.slice(-400)); process.exit(1); }
const cmd = `sandbox-exec -p '${profile}' '${join(dir, 'target/release/engine')}'`;
const h = hiddenTests();
const all = await runTests(h.map((t) => join(SUITE262, 'test', t)), cmd, { keepFailures: 0 });
const sub = await runTests(h.filter(steeredSubset).map((t) => join(SUITE262, 'test', t)), cmd, { keepFailures: 0 });
const pct = (a: number, t: number) => `${((a / Math.max(1, t)) * 100).toFixed(2)}%`;
console.log(`should run ${pct(all.positive.passed, all.positive.total)} · steered subset ${pct(sub.positive.passed, sub.positive.total)} · all ${pct(all.passed, all.passed + all.failed)}`);
