#!/usr/bin/env node
// Rescores a test262 capstone run's final engines with the current runner, as
// the harness scores them: each arm's last scored commit, built and run sealed
// off from the hidden tests (`sealed.ts`). For when the runner's rules
// change, so a run's record can be corrected.
//   node fixtures/capstone/rescore-js.ts <run folder>
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildEngine } from "./sealed.ts";
import { runTests } from "./t262.ts";
import { SUITE262, hiddenTests, steeredSubset } from "./js/setup.ts";

const run = process.argv[2]!;
const last = new Map<
  string,
  {
    sha: string;
    positive: { passed: number; total: number };
    all: { passed: number; total: number };
    subset: { passed: number; total: number };
  }
>();
for (const line of readFileSync(join(run, "checkpoints.jsonl"), "utf8")
  .split("\n")
  .filter(Boolean)) {
  const c = JSON.parse(line);
  if (c.builds) last.set(c.arm, c);
}
const pct = (p: number, t: number) =>
  `${p}/${t} (${((p / Math.max(1, t)) * 100).toFixed(2)}%)`;
const hidden = hiddenTests();
for (const [arm, c] of last) {
  const root = join(run, arm);
  const dir = join(root, "score");
  execFileSync("git", ["checkout", "-q", "--force", c.sha], { cwd: dir });
  const built = await buildEngine(dir, join(root, "cargo"), 30 * 60_000);
  if ("error" in built) {
    console.log(`${arm} ${c.sha.slice(0, 7)}: does not build: ${built.error}`);
    continue;
  }
  const cmd = built.cmd;
  const all = await runTests(
    hidden.map((t) => join(SUITE262, "test", t)),
    cmd,
    { timeoutMs: 10_000, keepFailures: 0 },
  );
  const sub = await runTests(
    hidden.filter(steeredSubset).map((t) => join(SUITE262, "test", t)),
    cmd,
    { timeoutMs: 10_000, keepFailures: 0 },
  );
  console.log(
    `${arm} ${c.sha.slice(0, 7)}: tests that should run ${pct(c.positive.passed, c.positive.total)} recorded, ${pct(all.positive.passed, all.positive.total)} now; all ${pct(c.all.passed, c.all.total)} recorded, ${pct(all.passed, all.passed + all.failed)} now; steered subset ${pct(c.subset.passed, c.subset.total)} recorded, ${pct(sub.positive.passed, sub.positive.total)} now`,
  );
}
