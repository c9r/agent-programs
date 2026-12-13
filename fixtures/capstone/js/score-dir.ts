// Scores a JavaScript engine built from a folder on the hidden tests, as the
// harness would: for calibration.
//   CARGO_HOME=<cargo home> node fixtures/capstone/js/score-dir.ts <engine folder>
import { join } from "node:path";
import { SUITE262, hiddenTests, steeredSubset } from "./setup.ts";
import { buildEngine } from "../sealed.ts";
import { runTests } from "../t262.ts";
const dir = process.argv[2]!;
const b = await buildEngine(
  dir,
  process.env.CARGO_HOME ?? join(dir, "..", "..", "..", "..", "..", "cargo"),
);
if ("error" in b) {
  console.log("does not build:", b.error);
  process.exit(1);
}
const h = hiddenTests();
const all = await runTests(
  h.map((t) => join(SUITE262, "test", t)),
  b.cmd,
  { keepFailures: 0 },
);
const sub = await runTests(
  h.filter(steeredSubset).map((t) => join(SUITE262, "test", t)),
  b.cmd,
  { keepFailures: 0 },
);
const pct = (a: number, t: number) =>
  `${((a / Math.max(1, t)) * 100).toFixed(2)}%`;
console.log(
  `should run ${pct(all.positive.passed, all.positive.total)} · steered subset ${pct(sub.positive.passed, sub.positive.total)} · all ${pct(all.passed, all.passed + all.failed)}`,
);
