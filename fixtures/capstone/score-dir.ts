// Scores an engine built from a folder on the hidden files, as the harness
// would: for calibration.
//   node fixtures/capstone/score-dir.ts <engine folder> [limit]
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { hiddenFiles, SUITE } from './setup.ts';
import { runFile } from './slt.ts';
const dir = process.argv[2]!;
const limit = Number(process.argv[3] ?? 4000);
const profile = `(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (subpath "${dir}") (subpath "/private/var/folders") (subpath "/private/tmp") (literal "/dev/null"))`;
const b = spawnSync('sandbox-exec', ['-p', profile, 'cargo', 'build', '--release', '--offline', '-q'], { cwd: dir, encoding: 'utf8' });
if (b.status !== 0) { console.log('does not build', b.stderr.slice(-500)); process.exit(1); }
for (const as of ['sqlite', 'mysql']) {
  let p = 0, t = 0;
  const t0 = Date.now();
  for (const f of hiddenFiles()) { const r = await runFile(join(SUITE, f), `sandbox-exec -p '${profile}' '${join(dir, 'target/release/engine')}'`, as, { limit, keepFailures: 0 }); p += r.passed; t += r.passed + r.failed; }
  console.log(`${as}: ${p}/${t} = ${((p / t) * 100).toFixed(2)}% (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
