// Gives one of the program's agents its account on githost.ai: makes it (or a
// new token for one that's there), with its role on githost's code and on the
// program's repository, and writes its credentials into its folder's .githost/.
// Runs outside every sandbox, with the token in GITHOST_AI_OWNER_TOKEN_FILE.
//
//   node enroll.ts <agents dir> <agent> [--lead]
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const HOST = "https://githost.ai";
const API = "https://api.githost.ai";
const MCP = "https://githost.ai/mcp";
const ORG = "githost";
const REPOSITORIES = ["githost/githost", "githost/program"];

const [agents, name, lead] = process.argv.slice(2);
const file = process.env["GITHOST_AI_OWNER_TOKEN_FILE"];
if (agents === undefined || name === undefined || file === undefined) {
  console.error(
    "usage: GITHOST_AI_OWNER_TOKEN_FILE=… node enroll.ts <agents dir> <agent> [--lead]",
  );
  process.exit(2);
}
const owner = /GITHOST_AI_OWNER_TOKEN="?([^"\s]+)/.exec(
  readFileSync(file, "utf8"),
)?.[1];
if (owner === undefined) {
  console.error(`no GITHOST_AI_OWNER_TOKEN in ${file}`);
  process.exit(2);
}
const login = `${ORG}/${name}`;
const role = lead === "--lead" ? "maintain" : "write";

/** A REST call. Only a refusal's text is ever shown: an answer may hold a token. */
async function call(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; text: string }> {
  const res = await fetch(`${API}/api/v3${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${owner}`,
      Accept: "application/vnd.github+json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, text: await res.text() };
}

function refused(what: string, r: { status: number; text: string }): Error {
  return new Error(`${what}: ${r.status} ${r.text.slice(0, 300)}`);
}

let answer = await call("POST", `/orgs/${ORG}/agents`, {
  name,
  display_name: name,
  role,
  repositories: REPOSITORIES,
});
if (answer.status === 422 && answer.text.includes("already_exists")) {
  for (const repo of REPOSITORIES) {
    const given = await call(
      "PUT",
      `/repos/${repo}/collaborators/${encodeURIComponent(login)}`,
      { permission: role },
    );
    if (given.status >= 300) throw refused(`its role on ${repo}`, given);
  }
  // Its account may have been stopped when the agent last ended.
  const started = await call(
    "DELETE",
    `/users/${encodeURIComponent(login)}/suspended`,
  );
  if (started.status >= 300) throw refused(`starting ${login}`, started);
  answer = await call("POST", `/agents/${ORG}/${name}/token`);
}
if (answer.status !== 201) throw refused(`making ${login}`, answer);
// The cast: githost.ai's JSON, as its API documents it.
const { token } = JSON.parse(answer.text) as { token?: string };
if (token === undefined) throw new Error(`${login} came without a token`);

const dir = join(agents, name, ".githost");
mkdirSync(dir, { recursive: true, mode: 0o700 });
// The agent can write in its own folder, so a link there isn't followed.
if (!lstatSync(dir).isDirectory()) throw new Error(`${dir} isn't a folder`);
function write(base: string, text: string): void {
  rmSync(join(dir, base), { force: true });
  writeFileSync(join(dir, base), text, { flag: "wx", mode: 0o600 });
}
write("token", `${token}\n`);
write(
  "git-credentials",
  `https://${encodeURIComponent(login)}:${encodeURIComponent(token)}@${new URL(HOST).host}\n`,
);
// proactiveAuth: the repositories are public, so git would otherwise ask
// anonymously first, and githost limits anonymous git by address, which every
// agent on this machine shares.
write(
  "gitconfig",
  `[credential "${HOST}"]\n\thelper = store --file=${join(dir, "git-credentials")}\n\tusername = ${login}\n` +
    `[http "${HOST}/"]\n\tproactiveAuth = basic\n`,
);
// Last: its presence says the folder is finished.
write(
  "githost.env",
  `GITHOST_URL=${HOST}\nGITHOST_API_URL=${API}\nGITHOST_MCP_URL=${MCP}\nGITHOST_LOGIN=${login}\n`,
);
console.log(`${login}: ${role} on ${REPOSITORIES.join(" and ")}`);
