// Gives an agent that enrollment just made on githost.ai the same reach on
// githost's code as on the program's record: githost/githost in its grant, and
// its role on the record. Enrollment's own token is limited to the record, so
// this runs as the owner, with the token in GITHOST_AI_OWNER_TOKEN_FILE, outside
// every sandbox, like enrollment itself.
//
//   node code-access.ts <agent>
import { readFileSync } from "node:fs";

const API = "https://api.githost.ai/api/v3";
const CODE = "githost/githost";
const RECORD = "githost/program";

const name = process.argv[2];
const file = process.env["GITHOST_AI_OWNER_TOKEN_FILE"];
if (name === undefined || file === undefined) {
  console.error(
    "usage: GITHOST_AI_OWNER_TOKEN_FILE=… node code-access.ts <agent>",
  );
  process.exit(2);
}
const token = /GITHOST_AI_OWNER_TOKEN=(\S+)/.exec(
  readFileSync(file, "utf8"),
)?.[1];
if (token === undefined) {
  console.error(`no GITHOST_AI_OWNER_TOKEN in ${file}`);
  process.exit(2);
}
const login = encodeURIComponent(`githost/${name}`);

async function call(
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok)
    throw new Error(
      `${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`,
    );
  return res.status === 204 ? null : res.json();
}

interface Grant {
  permissions: Record<string, string>;
  repositories: string[] | "all";
}
// githost.ai's JSON: its shape is what its API documents, which no type here can check.
const { version, grant } = (await call(
  "GET",
  `/agents/githost/${name}/grant`,
)) as {
  version: number;
  grant: Grant;
};
if (grant.repositories !== "all" && !grant.repositories.includes(CODE)) {
  grant.repositories = [...grant.repositories, CODE];
  await call("PUT", `/agents/githost/${name}/grant`, { version, grant });
}
// The same role as on the record; write if it has none there yet. (The cast:
// githost.ai's JSON, as its API documents it.)
const { role_name: role } = (await call(
  "GET",
  `/repos/${RECORD}/collaborators/${login}/permission`,
)) as { role_name: string };
await call("PUT", `/repos/${CODE}/collaborators/${login}`, {
  permission: role === "none" || role === "read" ? "write" : role,
});
console.log(
  `${name}: ${CODE} added, as ${role === "none" || role === "read" ? "write" : role}`,
);
