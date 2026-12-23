// Stops one of the program's agents' accounts on githost.ai, or starts it
// again, as the agent stops and resumes here. Stopping keeps the account's
// roles, tokens and assignments, and leaves the accounts below it at work.
// Runs outside every sandbox, with the token in GITHOST_AI_OWNER_TOKEN_FILE.
//
//   node account.ts <agent> working|stopped
import { readFileSync } from "node:fs";

const [name, state] = process.argv.slice(2);
const file = process.env["GITHOST_AI_OWNER_TOKEN_FILE"];
if (
  name === undefined ||
  file === undefined ||
  (state !== "working" && state !== "stopped")
) {
  console.error(
    "usage: GITHOST_AI_OWNER_TOKEN_FILE=… node account.ts <agent> working|stopped",
  );
  process.exit(2);
}
const token = /GITHOST_AI_OWNER_TOKEN="?([^"\s]+)/.exec(
  readFileSync(file, "utf8"),
)?.[1];
if (token === undefined) {
  console.error(`no GITHOST_AI_OWNER_TOKEN in ${file}`);
  process.exit(2);
}
const login = `githost/${name}`;
const res = await fetch(
  `https://api.githost.ai/api/v3/users/${encodeURIComponent(login)}/suspended`,
  {
    method: state === "stopped" ? "PUT" : "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      ...(state === "stopped" ? { "Content-Type": "application/json" } : {}),
    },
    ...(state === "stopped"
      ? {
          body: JSON.stringify({
            reason: "Its session ended where its program runs.",
          }),
        }
      : {}),
    signal: AbortSignal.timeout(20_000),
  },
);
// An account that's gone or retired has nothing left to stop or start.
if (!res.ok && res.status !== 404 && res.status !== 422) {
  console.error(
    `${login} ${state}: ${res.status} ${(await res.text()).slice(0, 300)}`,
  );
  process.exit(1);
}
