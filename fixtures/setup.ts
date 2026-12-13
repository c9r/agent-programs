// Creates the test fixture's repositories for a program rooted at `root`: the
// program repository, founded from the template with the fixture's charter,
// and the deliverable, `pkg`, with one commit on main.
import { cpSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  Workspace,
  createRepository,
  foundProgram,
} from "../packages/daemon/src/index.ts";
import type { Settings } from "../packages/shared/src/index.ts";

const HERE = new URL(".", import.meta.url).pathname;

export const FIXTURE_SETTINGS: Settings = {
  name: "pkg-program",
  budget: 20,
  maxDepth: 2,
  maxLocal: 6,
  maxCloud: 0,
  defaultModel: "opus",
};

export function createFixture(root: string): Workspace {
  const ws = new Workspace(root);
  foundProgram(ws, readFileSync(join(HERE, "program", "CHARTER.md"), "utf8"));
  createRepository(
    join(ws.repos, "pkg.git"),
    (dir) => cpSync(join(HERE, "pkg"), dir, { recursive: true }),
    "pkg: capitalize",
  );
  return ws;
}
