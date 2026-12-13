// Shows the owner how to add a program's connector to claude.ai, so any of the
// owner's Claude chats can steer the program: `pnpm connector [program folder]`.
// Without a folder, the program most recently started under ~/.agent-programs
// that has one. The daemon makes a connector when it has a relay.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { connectorName } from "./connector.ts";
import { connectorRule } from "./connectors.ts";

/** Every folder under `dir`, to a few levels, that holds a daemon's connector URL. */
function programs(dir: string, depth: number): string[] {
  if (depth < 0 || !existsSync(dir)) return [];
  if (
    existsSync(join(dir, "connector-url")) &&
    existsSync(join(dir, "connector-token"))
  )
    return [dir];
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (e) =>
        e.isDirectory() &&
        !["agents", "repos", "node_modules", "transcripts"].includes(e.name) &&
        !e.name.startsWith("ui-"),
    )
    .flatMap((e) => programs(join(dir, e.name), depth - 1));
}

const named = process.argv
  .slice(2)
  .find((a) => !a.startsWith("--"))
  ?.replace(/^~/, homedir());
const root =
  named ??
  programs(join(homedir(), ".agent-programs"), 4).sort(
    (a, b) =>
      statSync(join(b, "connector-url")).mtimeMs -
      statSync(join(a, "connector-url")).mtimeMs,
  )[0];
if (
  root === undefined ||
  root === "" ||
  !existsSync(join(root, "connector-url"))
) {
  console.error(
    named !== undefined && named !== ""
      ? `${named} has no connector: its daemon makes one at its start when ~/.agent-programs/relay.json links it to the relay`
      : "no program with a connector found under ~/.agent-programs",
  );
  process.exit(1);
}
const url = readFileSync(join(root, "connector-url"), "utf8").trim();
const token = readFileSync(join(root, "connector-token"), "utf8").trim();
const name = connectorName(root);

console.log(`The owner's connector to ${root}

  Name   ${name}
  URL    ${url}
  Token  ${token}

Add it once, and it is in every Claude chat of yours, on every device:
  1. On claude.ai, open Customize > Connectors > Add custom connector.
  2. Name it exactly "${name}". Agents' sessions deny its tools by that name
     (${connectorRule(name)}), so use no other.
  3. Enter the URL. Choose API key, send it as Authorization: Bearer, and paste the token.
  4. Set ask_lead to Needs approval, and program_status and lead_replies to Always allow.
Then turn it on in a chat from the + menu, and ask how the program stands.

It acts as you. Keep the token out of every repository and chat. To revoke it,
remove the connector, delete ${join(root, "connector-token")} and restart the daemon,
which mints another.

Cloud agents get every connector on your account from their host. The platform
denies this one's tools in the program repository's settings, which cloud
sessions load; a program that runs cloud agents must keep that rule.
The connector works while the daemon runs; otherwise it answers that the
program is not connected.`);
