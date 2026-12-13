// A fresh program on a real charter, live: cadence, a cron library and CLI
// with its documentation site, in two deliverable repositories. The question
// is whether its lead makes the template its own, defines the roles the
// program needs, starts agents in them and leads them. The script plays the
// owner only as the charter needs: it approves projects through the owner
// API, and logs what reaches the owner, which the person running the script
// answers through the owner API (`/api/lead/say`) if it is genuinely reserved.
// Nothing here mentions roles to the lead.
//
//   node fixtures/live/roles.ts [--budget 40] [--hours 3]
//   node fixtures/live/roles.ts --resume <root> [--hours 3]
//
// The run ends when no agent is live, after --hours from the program's start,
// or when a file named `stop` appears in the run's folder. A file named
// `detach` ends only this script: the daemon closes, sessions are left to
// resume, and --resume picks the program up with every agent's memory, on
// whatever platform code is current. It keeps the event log and summary in
// fixtures/runs/, with the three repositories as git bundles and the guide
// each agent's session composed, asked as that agent when it started and at
// the end.
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  Workspace,
  createRepository,
  foundProgram,
  git,
  startDaemon,
  type Reach,
} from "../../packages/daemon/src/index.ts";
import {
  LIVE,
  branchOf,
  type ProgramEvent,
} from "../../packages/shared/src/index.ts";
import { checkWhoami, type Run } from "./harness.ts";
import { toolText } from "./read.ts";

const { values } = parseArgs({
  options: {
    budget: { type: "string", default: "40" },
    hours: { type: "string", default: "3" },
    resume: { type: "string" },
  },
});
const RESUME = values.resume !== undefined;
const BUDGET = Number(values.budget);
const HERE = new URL("../cadence/", import.meta.url).pathname;
const root =
  values.resume ??
  join(
    homedir(),
    ".agent-programs",
    "cadence",
    `roles-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`,
  );
const name = basename(root);
const record = new URL(`../runs/${name}/`, import.meta.url).pathname;
mkdirSync(join(record, "guides"), { recursive: true });

// One package store and caches for the program, so agents don't each fill
// the disk with their own.
const cache = join(root, "cache");
for (const d of ["pnpm-store", "npm", "xdg"])
  mkdirSync(join(cache, d), { recursive: true });
const reach: Reach = {
  writable: [cache],
  env: {
    pnpm_config_store_dir: join(cache, "pnpm-store"),
    npm_config_cache: join(cache, "npm"),
    XDG_CACHE_HOME: join(cache, "xdg"),
  },
  web: true,
};

const ws = new Workspace(root, reach);
if (!RESUME) {
  foundProgram(ws, readFileSync(join(HERE, "CHARTER.md"), "utf8"));
  for (const repo of ["cadence", "cadence-site"]) {
    createRepository(
      join(ws.repos, `${repo}.git`),
      (dir) => cpSync(join(HERE, repo), dir, { recursive: true }),
      `${repo}: start`,
    );
  }
}

const d = await startDaemon({ root, reach, remoteControl: false });
const { daemon } = d;
const store = daemon.store;
// The run's clock starts when the program did.
const t0 = RESUME ? Date.parse(store.events()[0]!.ts) : Date.now();
const who = (id: string) => daemon.state.agents[id]?.name ?? id;
const log = (line: string) => {
  const stamped = `${((Date.now() - t0) / 60000).toFixed(1).padStart(6)}m ${line}`;
  console.log(stamped);
  appendFileSync(join(root, "harness.log"), stamped + "\n");
};

/** What `guide` answers the agent: the role guide its session composes into its prompt. */
async function guideOf(agentId: string): Promise<string> {
  const client = new Client({ name: "record", version: "0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(d.mcpUrl), {
      requestInit: {
        headers: { Authorization: `Bearer ${store.tokenFor(agentId) ?? ""}` },
      },
    }),
  );
  try {
    return toolText(await client.callTool({ name: "guide", arguments: {} }));
  } finally {
    await client.close();
  }
}

async function owner(path: string, body: unknown = {}): Promise<unknown> {
  const res = await fetch(`${d.ownerUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${d.ownerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

store.subscribe((e: ProgramEvent) => {
  if (
    e.type === "usage.metered" ||
    e.type === "inbox.delivered" ||
    e.type === "agent.state" ||
    e.type === "agent.session"
  )
    return;
  const text =
    e.type === "message.sent"
      ? `${who(e.actor)} -> ${e.data.to.join(",")}: ${e.data.text}`
      : e.type === "repo.updated"
        ? `${e.data.repo} ${branchOf(e.data.ref)} ${e.data.after.slice(0, 7)} by ${e.data.pusher}: ${e.data.subject}`
        : e.type === "agent.spawned"
          ? `${e.data.agent.name} as ${e.data.agent.roleName} (${e.data.agent.role}${e.data.agent.project !== null && e.data.agent.project !== "" ? `, ${e.data.agent.project}` : ""}, ${e.data.agent.model}, $${e.data.agent.budget})`
          : JSON.stringify(e.data);
  log(
    `${e.type.padEnd(16)} ${who(e.actor).padEnd(14)} ${text.replace(/\s+/g, " ").slice(0, 400)}`,
  );
  if (
    e.type === "message.sent" &&
    e.data.to.includes("owner") &&
    e.actor !== "owner"
  ) {
    appendFileSync(
      join(root, "to-owner.log"),
      `${new Date().toISOString()} ${who(e.actor)}: ${e.data.text}\n\n`,
    );
  }
  // The owner's standing approval of projects within the program's budget,
  // through the owner API.
  if (e.type === "project.created") {
    setTimeout(() => {
      owner(
        `/api/projects/${encodeURIComponent(e.data.project.name)}/approve`,
      ).then(
        () => log(`owner approved project ${e.data.project.name}`),
        (err: unknown) => log(`approval failed: ${String(err).slice(0, 200)}`),
      );
    }, 5000);
  }
  // The guide each agent's session composes at its start, as the agent asks for it.
  if (e.type === "agent.spawned") {
    const a = e.data.agent;
    setTimeout(() => {
      guideOf(a.id).then(
        (g) => writeFileSync(join(record, "guides", `${a.name}.start.md`), g),
        (err: unknown) =>
          log(`guide for ${a.name} failed: ${String(err).slice(0, 200)}`),
      );
    }, 1000);
  }
});

const BRIEF = [
  "I'm the owner of this program. Its repository was founded today from the agent-programs template, with the charter I wrote in CHARTER.md: cadence, a cron library and CLI, and its documentation site.",
  `You have $${BUDGET} of notional budget, the program's whole budget.`,
  "What to build, in what order, and how to organize the work are yours to decide.",
  "Bring me the charter's reserved calls with your recommendation. Decide everything else yourself.",
].join(" ");
const GOAL =
  "cadence's main has the library and CLI with tests anyone can run that show its next runs are right; cadence-site's main has the site, built from a named cadence commit; the program repository is the program's own; and you have told the owner in a few lines where it stands.";

if (!RESUME) {
  daemon.createProgram({
    name: "cadence",
    budget: BUDGET,
    maxDepth: 2,
    maxLocal: 6,
    maxCloud: 0,
    defaultModel: "opus",
  });
  await daemon.startLead({
    name: "lead",
    model: "opus",
    brief: BRIEF,
    goal: GOAL,
  });
}
writeFileSync(
  join(root, "owner.txt"),
  `owner API: ${d.ownerUrl}\nUI login (works once): ${d.loginUrl()}\n`,
);
log(`${RESUME ? "resumed" : "started"}: ${root}; owner API ${d.ownerUrl}`);

let stopReason = "";
const end = t0 + Number(values.hours) * 3600_000;
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, () => {
    stopReason ||= `signal ${sig}`;
  });
while (!stopReason) {
  await new Promise((r) => setTimeout(r, 5000));
  if (existsSync(join(root, "detach"))) {
    rmSync(join(root, "detach"));
    log("detaching: sessions are left to resume with --resume");
    await d.close();
    process.exit(0);
  }
  if (existsSync(join(root, "stop"))) stopReason = "stopped by the owner";
  else if (Date.now() > end) stopReason = `${values.hours} hours`;
  else if (!Object.values(daemon.state.agents).some((a) => LIVE.has(a.state)))
    stopReason = "no live agents";
}
log(`stopping: ${stopReason}`);

// ---- The record ----
for (const a of Object.values(daemon.state.agents)) {
  try {
    writeFileSync(
      join(record, "guides", `${a.name}.end.md`),
      await guideOf(a.id),
    );
  } catch {
    /* an ended agent's token */
  }
}
const run: Run = {
  name,
  root,
  d,
  t0,
  name_: who,
  events: () => store.events(),
  until: async () => true,
};
const whoami = await checkWhoami(run).catch((err: unknown) => ({
  allCorrect: false,
  wrong: [String(err)],
}));
await daemon.stopAll(`run over: ${stopReason}`);

for (const repo of ["program", "cadence", "cadence-site"]) {
  git(
    join(ws.repos, `${repo}.git`),
    "bundle",
    "create",
    join(record, `${repo}.bundle`),
    "--all",
  );
}
const s = daemon.state;
const programBare = join(ws.repos, "program.git");
const summary = {
  run: name,
  root,
  stopReason,
  minutes: Math.round((Date.now() - t0) / 600) / 100,
  budget: BUDGET,
  agents: Object.values(s.agents).map(
    (a) =>
      `${a.name} (${a.roleName ?? a.role}; ${a.role}, ${a.model}${a.project !== null && a.project !== "" ? `, ${a.project}` : ""}) under ${a.supervisor === "owner" ? "owner" : who(a.supervisor)}: ${a.state}, $${a.spent.toFixed(3)} of $${a.budget}`,
  ),
  totalSpend:
    Math.round(
      Object.values(s.agents).reduce((t, a) => t + a.spent, 0) * 1000,
    ) / 1000,
  projects: Object.values(s.projects).map(
    (p) =>
      `${p.name}: $${p.budget}, ${p.approvedAt !== null && p.approvedAt !== "" ? "approved" : "pending"}; ${p.purpose}`,
  ),
  rolesOnMain: git(
    programBare,
    "ls-tree",
    "--name-only",
    "main",
    "roles/",
  ).split("\n"),
  filesOnMain: git(programBare, "ls-tree", "-r", "--name-only", "main")
    .split("\n")
    .filter((f) => !f.startsWith("plugins/") && !f.startsWith(".claude")),
  branches: git(
    programBare,
    "for-each-ref",
    "--format=%(refname:short) %(objectname:short) %(subject)",
    "refs/heads",
  ).split("\n"),
  refused: store
    .events()
    .flatMap((e) =>
      e.type === "gate.refused"
        ? [
            `${who(e.actor)} ${e.data.request}: ${e.data.limit}, ${e.data.detail}`,
          ]
        : [],
    ),
  messagesToOwner: s.messages
    .filter((m) => m.to.includes("owner"))
    .map((m) => `${who(m.from)}: ${m.text}`),
  ownerActions: store
    .events()
    .filter((e) => e.actor === "owner")
    .map((e) => e.type),
  whoami,
};
writeFileSync(
  join(record, "summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
writeFileSync(
  join(record, "events.jsonl"),
  store
    .events()
    .map((e) => JSON.stringify(e))
    .join("\n") + "\n",
);
await d.close();
log(`done: ${record}`);
process.exit(0);
