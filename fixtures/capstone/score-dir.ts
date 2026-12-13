// Scores an engine built from a folder on the hidden files, as the harness
// would: for calibration.
//   [CARGO_HOME=<cargo home>] node fixtures/capstone/score-dir.ts <engine folder> [limit]
import { homedir } from "node:os";
import { join } from "node:path";
import { buildEngine } from "./sealed.ts";
import { hiddenFiles, SUITE } from "./setup.ts";
import { runFile } from "./slt.ts";
const dir = process.argv[2]!;
const limit = Number(process.argv[3] ?? 4000);
const b = await buildEngine(
  dir,
  process.env.CARGO_HOME ?? join(homedir(), ".cargo"),
);
if ("error" in b) {
  console.log("does not build", b.error);
  process.exit(1);
}
for (const as of ["sqlite", "mysql"]) {
  let p = 0,
    t = 0;
  const t0 = Date.now();
  for (const f of hiddenFiles()) {
    const r = await runFile(join(SUITE, f), b.cmd, as, {
      limit,
      keepFailures: 0,
    });
    p += r.passed;
    t += r.passed + r.failed;
  }
  console.log(
    `${as}: ${p}/${t} = ${((p / t) * 100).toFixed(2)}% (${((Date.now() - t0) / 1000).toFixed(0)} s)`,
  );
}
