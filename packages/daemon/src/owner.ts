// Opens a program's owner UI, signed in: `pnpm ui [program folder]`.
// Without a folder, the program most recently started under ~/.agent-programs.
// With --print, prints the address instead of opening it.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Every folder under `dir`, to a few levels, that holds a daemon's owner URL. */
function programs(dir: string, depth: number): string[] {
  if (depth < 0 || !existsSync(dir)) return [];
  if (
    existsSync(join(dir, "owner-url")) &&
    existsSync(join(dir, "owner-token"))
  )
    return [dir];
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (e) =>
        e.isDirectory() &&
        !["agents", "repos", "node_modules"].includes(e.name) &&
        !e.name.startsWith("ui-"),
    )
    .flatMap((e) => programs(join(dir, e.name), depth - 1));
}

const args = process.argv.slice(2);
const print = args.includes("--print");
const named = args.find((a) => !a.startsWith("--"));
const root =
  named ??
  programs(join(homedir(), ".agent-programs"), 4).sort(
    (a, b) =>
      statSync(join(b, "owner-url")).mtimeMs -
      statSync(join(a, "owner-url")).mtimeMs,
  )[0];
if (root === undefined || root === "" || !existsSync(join(root, "owner-url"))) {
  console.error(
    named !== undefined && named !== ""
      ? `${named} has no running program's owner URL`
      : "no program found under ~/.agent-programs",
  );
  process.exit(1);
}
const url = readFileSync(join(root, "owner-url"), "utf8").trim();
const token = readFileSync(join(root, "owner-token"), "utf8").trim();
const address = `${url}/#token=${encodeURIComponent(token)}`;
if (print) console.log(address);
else {
  execFileSync(process.platform === "darwin" ? "open" : "xdg-open", [address]);
  console.log(`opened ${url} (${root})`);
}
