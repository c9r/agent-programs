import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { git, type Workspace } from "./workspace.ts";

/**
 * The template every program repository starts as a copy of: what earlier
 * programs learned, its roles among it. In this repository for now; a
 * platform would keep it as a repository of its own.
 */
export const TEMPLATE = new URL("../../../template/", import.meta.url).pathname;
/** What the platform installs in every program repository, over the template. */
const INSTALL = new URL("../install/", import.meta.url).pathname;
const MOD = new URL("../../mcp/program-mod", import.meta.url).pathname;

/** Creates the bare repository `bare` with one commit on `main`, of what `files` writes into an empty folder. */
export function createRepository(
  bare: string,
  files: (dir: string) => void,
  message: string,
): void {
  git(
    dirname(bare),
    "init",
    "--quiet",
    "--bare",
    "--initial-branch=main",
    bare,
  );
  const work = mkdtempSync(join(tmpdir(), "ap-seed-"));
  try {
    git(work, "init", "--quiet", "--initial-branch=main");
    files(work);
    git(work, "add", "-A");
    git(
      work,
      "-c",
      "user.name=platform",
      "-c",
      "user.email=platform@agents.invalid",
      "commit",
      "--quiet",
      "-m",
      message,
    );
    git(work, "push", "--quiet", bare, "main");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Founds a program's repository, `program.git`: a copy of the template, the
 * charter written from the owner's purpose, and what the platform installs.
 * That is the program-mod, as a plugin marketplace, with the settings that
 * enable it and the start hook that connects a cloud session to the program
 * (E14); local sessions load neither, since they take no settings from their
 * clone. `own` writes any files of the program's own over the template's,
 * such as notes the owner hands the program at its start.
 */
export function foundProgram(
  ws: Workspace,
  charter: string,
  own?: (dir: string) => void,
): void {
  createRepository(
    join(ws.repos, "program.git"),
    (dir) => {
      cpSync(TEMPLATE, dir, { recursive: true });
      writeFileSync(join(dir, "CHARTER.md"), charter);
      own?.(dir);
      cpSync(INSTALL, dir, { recursive: true });
      cpSync(MOD, join(dir, "plugins", "program-mod"), {
        recursive: true,
        filter: (src) =>
          !src.includes("/.claude-plugin/types") &&
          !src.endsWith("/tsconfig.json"),
      });
    },
    "program: founded from the template",
  );
}
