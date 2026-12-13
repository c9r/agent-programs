// Checks the battery itself, before it judges anything the program builds. It
// runs against the reference host (stock git http-backend behind the acceptance
// interface) as it is, and with each fault switched on, and asserts exactly
// which checks fail: a battery that passes a broken host proves nothing.
//
//   node fixtures/capstone/githost/check-battery.ts
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { runBattery } from "./battery.ts";

const REF = new URL("./ref-host/", import.meta.url).pathname;

const CASES: Array<{
  name: string;
  faults: Record<string, boolean>;
  fails: string[];
}> = [
  { name: "the reference as it is", faults: {}, fails: [] },
  {
    name: "no authentication, everyone allowed, attribution by author",
    faults: { open: true, author: true },
    fails: [
      "the log attributes the push",
      "refuses a push by a reader",
      "refuses a clone by an outsider",
      "refuses a wrong password",
      "refuses an anonymous clone",
      "refuses a push by an outsider",
      "attributes a push to its pusher, not its commit's author",
    ],
  },
  {
    name: "protocol v0 only",
    faults: { v0: true },
    fails: ["serves protocol v2"],
  },
  {
    name: "filters ignored",
    faults: { nofilter: true },
    fails: ["clones without blobs (partial clone)"],
  },
  {
    name: "a front that answers 502 while its backend starts",
    faults: { slowfront: true },
    fails: [],
  },
];

/** A repository holding the reference host with the given faults, as the battery clones one. */
function host(faults: Record<string, boolean>): string {
  const dir = mkdtempSync(join(tmpdir(), "githost-ref-src-"));
  cpSync(REF, dir, {
    recursive: true,
    filter: (src) => !src.includes("node_modules"),
  });
  writeFileSync(join(dir, "faults.json"), JSON.stringify(faults));
  writeFileSync(
    join(dir, "pnpm-lock.yaml"),
    "lockfileVersion: '9.0'\n\nimporters:\n\n  .: {}\n",
  );
  const git = (...a: string[]) =>
    execFileSync("git", a, {
      cwd: dir,
      env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" },
    });
  git("init", "--quiet", "--initial-branch=main");
  git("add", "-A");
  git(
    "-c",
    "user.name=check",
    "-c",
    "user.email=check@invalid",
    "commit",
    "--quiet",
    "-m",
    "reference host",
  );
  return dir;
}

let ok = true;
const results = await Promise.all(
  CASES.map(async (c) => {
    const dir = host(c.faults);
    try {
      return { c, card: await runBattery(dir, "main") };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }),
);
for (const { c, card } of results) {
  const failed = card.checks
    .filter((x) => !x.ok)
    .map((x) => x.name)
    .sort();
  const expected = [...c.fails].sort();
  const right =
    card.served && JSON.stringify(failed) === JSON.stringify(expected);
  ok &&= right;
  console.log(
    `${right ? "ok  " : "FAIL"} ${c.name}: ${card.passed}/${card.total}${right ? "" : `\n     failed:   ${failed.join("; ") || "nothing"}\n     expected: ${expected.join("; ") || "nothing"}`}`,
  );
}
process.exit(ok ? 0 : 1);
