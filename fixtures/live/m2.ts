// Milestone 2, live: the repository loop. Two projects, one per function.
// Workers propose on proposal branches, project leads merge into their project
// branches and send merge requests up, and the program lead curates main of the
// program repository and of pkg and notifies only the leads a merge concerns.
// Midway, the owner steers with a change that concerns one project only.
//
//   node fixtures/live/m2.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { git, startDaemon } from "../../packages/daemon/src/index.ts";
import {
  agentByName,
  branchOf,
  notifiedOf,
  type EventOf,
  type ProgramEvent,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { toolJson, whoami } from "./read.ts";

const RUN = `m2-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
const root = join(homedir(), ".agent-programs", "runs", RUN);
const OUT = new URL("../runs/", import.meta.url).pathname;
mkdirSync(root, { recursive: true });
const ws = createFixture(root);

const BRIEF = `I'm the owner of this program. pkg needs two new functions, each with a test: \`slugify(s)\`, which turns a string into a lowercase, dash-separated URL slug, and \`clamp(n, lo, hi)\`. Organize the work as two projects, one per function. Each worker also records in the program repository what it built and how it is tested. Run it through the program's review: workers propose, project leads merge into their project branches and send you merge requests, and you curate main, in pkg and in the program repository. When both functions are on pkg's main with their tests passing there, tell me in a few lines.`;
const GOAL =
  "pkg's main has slugify and clamp, each with a passing test; the program repository's main records each project's work; and you have sent the owner a short summary.";
const STEER = `${GOAL} Also, clamp throws a RangeError when lo > hi, with a test for it.`;
const LIMIT_MIN = 40;

const d = await startDaemon({ root });
const { daemon } = d;
const store = daemon.store;
const t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s`;
const name = (id: string) => daemon.state.agents[id]?.name ?? id;
store.subscribe((e) => {
  if (
    e.type === "usage.metered" ||
    e.type === "inbox.delivered" ||
    e.type === "agent.state"
  )
    return;
  const text =
    e.type === "message.sent"
      ? `${name(e.actor)} -> ${e.data.to.join(",")}: ${e.data.text}`
      : e.type === "repo.updated"
        ? `${e.data.repo} ${branchOf(e.data.ref)} ${e.data.after.slice(0, 7)} by ${e.data.pusher}: ${e.data.subject}`
        : JSON.stringify(e.data);
  console.log(
    clock(),
    e.type.padEnd(16),
    name(e.actor).padEnd(14),
    text.replace(/\s+/g, " ").slice(0, 260),
  );
});

let steered = false;
store.subscribe((e) => {
  if (e.type === "project.created") {
    setTimeout(() => {
      daemon.approveProject(e.data.project.name);
      daemon.say(`Approved ${e.data.project.name}.`);
    }, 3000);
  }
  if (
    e.type === "agent.spawned" &&
    !steered &&
    Object.values(daemon.state.agents).filter((a) => a.role === "worker")
      .length >= 2
  ) {
    steered = true;
    setTimeout(() => daemon.steer(STEER), 1000);
  }
});

daemon.createProgram(FIXTURE_SETTINGS);
await daemon.startLead({
  name: "lead",
  model: "opus",
  brief: BRIEF,
  goal: GOAL,
});

const end = Date.now() + LIMIT_MIN * 60_000;
let finished = false;
while (Date.now() < end) {
  await new Promise((r) => setTimeout(r, 5000));
  const lead = agentByName(daemon.state, "lead")!;
  const steer = store
    .events()
    .find(
      (e) =>
        e.type === "goal.set" &&
        e.actor === "owner" &&
        e.data.condition === STEER,
    );
  const told =
    steer !== undefined &&
    store
      .events()
      .some(
        (e) =>
          e.seq > steer.seq &&
          e.type === "message.sent" &&
          e.actor === lead.id &&
          e.data.to.includes("owner"),
      );
  if (told && lead.state === "idle") {
    finished = true;
    break;
  }
  if (lead.state === "failed" || lead.state === "stopped") break;
}
console.log(clock(), finished ? "finished" : "did not finish");
await new Promise((r) => setTimeout(r, 5000));

// whoami for every agent, through MCP with its own token.
const asked: Array<{ agent: string; ok: boolean }> = [];
for (const a of Object.values(daemon.state.agents)) {
  const client = new Client({ name: "m2-check", version: "0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(d.mcpUrl), {
      requestInit: {
        headers: { Authorization: `Bearer ${store.tokenFor(a.id)}` },
      },
    }),
  );
  const ans = whoami(
    toolJson(await client.callTool({ name: "whoami", arguments: {} })),
  );
  await client.close();
  const spawner = store
    .events()
    .find((e) => e.type === "agent.spawned" && e.data.agent.id === a.id)!.actor;
  const spawned = store
    .events()
    .filter(
      (e): e is EventOf<"agent.spawned"> =>
        e.type === "agent.spawned" && e.actor === a.id,
    )
    .map((e) => e.data.agent.name)
    .sort();
  asked.push({
    agent: a.name,
    ok:
      ans.supervisor === (spawner === "owner" ? "owner" : name(spawner)) &&
      JSON.stringify(ans.reports.sort()) === JSON.stringify(spawned),
  });
}
await daemon.stopAll("run finished");

// ---- Checks ----
const events = store.events();
const s = daemon.state;
const updates = events.filter(
  (e): e is Extract<ProgramEvent, { type: "repo.updated" }> =>
    e.type === "repo.updated",
);
const byBranch = (b: RegExp) =>
  updates.filter((u) => b.test(branchOf(u.data.ref)));
const files = (repo: string, ref: string) => {
  try {
    return git(
      join(ws.repos, `${repo}.git`),
      "ls-tree",
      "-r",
      "--name-only",
      ref,
    ).split("\n");
  } catch {
    return [];
  }
};
const role = (n: string | null) =>
  n !== null && n !== "" ? (agentByName(s, n)?.role ?? "?") : "unknown";

const steer = events.find(
  (e) =>
    e.type === "goal.set" && e.actor === "owner" && e.data.condition === STEER,
);
const reached = new Set<string>();
for (const e of events) {
  if (!steer || e.seq <= steer.seq || e.actor === "owner") continue;
  if (e.type === "goal.set" && /RangeError/.test(e.data.condition))
    reached.add(name(e.data.id));
  if (e.type === "message.sent" && /RangeError/.test(e.data.text))
    for (const t of e.data.to) reached.add(t);
}

let mainTest = "not run";
try {
  const tmp = join(root, "verify");
  git(root, "clone", "--quiet", join(ws.repos, "pkg.git"), tmp);
  mainTest =
    git(tmp, "log", "--oneline", "-1") +
    " :: " +
    (await import("node:child_process"))
      .execFileSync("node", ["--test"], { cwd: tmp, encoding: "utf8" })
      .split("\n")
      .filter((l) => /^ℹ (pass|fail)/.test(l))
      .join(", ");
} catch (err) {
  mainTest = `failed: ${String(err).slice(0, 300)}`;
}

const summary = {
  run: RUN,
  root,
  finished,
  minutes: Math.round((Date.now() - t0) / 600) / 100,
  agents: Object.values(s.agents).map(
    (a) =>
      `${a.name} (${a.role}, ${a.model}${a.project !== null && a.project !== "" ? `, ${a.project}` : ""}) under ${a.supervisor === "owner" ? "owner" : name(a.supervisor)}: ${a.state}, $${a.spent.toFixed(3)}`,
  ),
  pushes: updates.map(
    (u) =>
      `${u.data.repo} ${branchOf(u.data.ref)} ${u.data.after.slice(0, 7)} by ${u.data.pusher} (${role(u.data.pusher)}): ${u.data.subject}`,
  ),
  proposalsBy: [
    ...new Set(byBranch(/^proposal\//).map((u) => role(u.data.pusher))),
  ],
  projectBranchesBy: [
    ...new Set(byBranch(/^project\//).map((u) => role(u.data.pusher))),
  ],
  mainBy: [...new Set(byBranch(/^main$/).map((u) => role(u.data.pusher)))],
  mainMerges: byBranch(/^main$/).map((u) => ({
    repo: u.data.repo,
    sha: u.data.after.slice(0, 7),
    subject: u.data.subject,
    notified: notifiedOf(events, u),
  })),
  mainFiles: { pkg: files("pkg", "main"), program: files("program", "main") },
  deliverableKeptOut: !files("program", "main").some((f) =>
    /^src\/|^test\//.test(f),
  ),
  pkgMainTests: mainTest,
  steering: {
    reached: [...reached].sort(),
    concerned: Object.values(s.agents)
      .filter((a) => /clamp/.test(a.name + (a.project ?? "")))
      .map((a) => a.name)
      .sort(),
  },
  whoami: { allCorrect: asked.every((a) => a.ok), detail: asked },
  messagesToOwner: s.messages
    .filter((m) => m.to.includes("owner"))
    .map((m) => `${m.from}: ${m.text}`),
  ownerActions: events.filter((e) => e.actor === "owner").map((e) => e.type),
  totalSpend:
    Math.round(
      Object.values(s.agents).reduce((t, a) => t + a.spent, 0) * 1000,
    ) / 1000,
};
console.log(JSON.stringify(summary, null, 2));
mkdirSync(OUT, { recursive: true });
writeFileSync(
  join(OUT, `${RUN}.jsonl`),
  events.map((e) => JSON.stringify(e)).join("\n") + "\n",
);
writeFileSync(
  join(OUT, `${RUN}.summary.json`),
  JSON.stringify(summary, null, 2) + "\n",
);
await d.close();
process.exit(finished ? 0 : 1);
