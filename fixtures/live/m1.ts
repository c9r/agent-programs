// Milestone 1, live: a program lead starts a project lead, which starts two
// workers; the workers report to the project lead by message. The script plays
// the owner. It approves the project the lead proposes and, once both workers
// are running, steers the lead's goal. Then it checks the event log against the
// success criteria and keeps it in fixtures/runs/.
//
//   node fixtures/live/m1.ts
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import {
  agentByName,
  apply,
  emptyState,
  reportsOf,
  type ProgramEvent,
  type ProgramState,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const RUN = `m1-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
const root = join(homedir(), ".agent-programs", "runs", RUN);
const OUT = new URL("../runs/", import.meta.url).pathname;
mkdirSync(root, { recursive: true });
createFixture(root);

const BRIEF = `I'm the owner of this program. pkg needs two new functions, each with a test: \`slugify(s)\`, which turns a string into a lowercase, dash-separated URL slug, and \`clamp(n, lo, hi)\`. Organize the work as one project. Once I approve it, its lead should have two workers each add one of the functions in their own clone of pkg, commit it, and report the commit SHA back. Merging their work comes later; for now, collect the reports. When the project's lead has both results, tell me in a few lines.`;
const GOAL =
  "The project lead has reported both functions (slugify and clamp) with their commit SHAs to you, and you have sent the owner a short summary.";
const STEER = `${GOAL} Each new function also has a JSDoc comment with a usage example.`;
const LIMIT_MIN = 30;

const d = await startDaemon({ root });
const { daemon } = d;
const store = daemon.store;
const t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s`;
const name = (id: string) => daemon.state.agents[id]?.name ?? id;
store.subscribe((e) => {
  if (e.type === "usage.metered" || e.type === "inbox.delivered") return;
  const brief =
    e.type === "message.sent"
      ? `${name(e.actor)} -> ${e.data.to.join(",")}: ${e.data.text}`
      : JSON.stringify(e.data);
  console.log(
    clock(),
    e.type.padEnd(16),
    name(e.actor).padEnd(12),
    brief.replace(/\s+/g, " ").slice(0, 260),
  );
});

let steeredAt = 0;
store.subscribe((e) => {
  // The owner approves each project the lead proposes, as it would out of band.
  if (e.type === "project.created") {
    setTimeout(() => {
      daemon.approveProject(e.data.project.name);
      daemon.say(`Approved ${e.data.project.name}.`);
    }, 3000);
  }
  // Once both workers are running, the owner changes the lead's goal.
  if (e.type === "agent.spawned" && !steeredAt) {
    const workers = Object.values(daemon.state.agents).filter(
      (a) => a.role === "worker",
    );
    if (workers.length >= 2) {
      steeredAt = e.seq;
      setTimeout(() => daemon.steer(STEER), 1000);
    }
  }
});

daemon.createProgram(FIXTURE_SETTINGS);
await daemon.startLead({
  name: "lead",
  model: "opus",
  brief: BRIEF,
  goal: GOAL,
});

// Done when, after the steer, the lead has told the owner and has gone idle.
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
    steer &&
    store
      .events()
      .some(
        (e) =>
          e.seq > steer.seq &&
          e.type === "message.sent" &&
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
const before = store.events();

// Every agent's whoami, asked through the MCP server with the agent's own
// token, against the org chart the spawn records give.
const asked: Array<{ agent: string; supervisor: boolean; reports: boolean }> =
  [];
for (const a of Object.values(daemon.state.agents)) {
  const client = new Client({ name: "m1-check", version: "0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(d.mcpUrl), {
      requestInit: {
        headers: { Authorization: `Bearer ${store.tokenFor(a.id)}` },
      },
    }),
  );
  const r: any = await client.callTool({ name: "whoami", arguments: {} });
  await client.close();
  const ans = JSON.parse(r.content[0].text);
  const spawnedBy = (id: string) =>
    store
      .events()
      .find((e) => e.type === "agent.spawned" && e.data.agent.id === id)!.actor;
  const sup = spawnedBy(a.id) === "owner" ? "owner" : name(spawnedBy(a.id));
  const spawned = store
    .events()
    .filter((e) => e.type === "agent.spawned" && e.actor === a.id)
    .map((e: any) => e.data.agent.name)
    .sort();
  asked.push({
    agent: a.name,
    supervisor: ans.supervisor === sup,
    reports:
      JSON.stringify(ans.reports.map((x: any) => x.name).sort()) ===
      JSON.stringify(spawned),
  });
}
await daemon.stopAll("run finished");

// ---- Checks against the success criteria ----
const events = store.events();
const at = (seq: number): ProgramState => {
  const s = emptyState();
  for (const e of events) {
    if (e.seq >= seq) break;
    apply(s, e);
  }
  return s;
};
const final = daemon.state;
const lead = agentByName(final, "lead")!;
const pls = Object.values(final.agents).filter(
  (a) => a.role === "project-lead",
);
const workers = Object.values(final.agents).filter((a) => a.role === "worker");

const whoamis = events
  .filter(
    (e): e is Extract<ProgramEvent, { type: "whoami" }> => e.type === "whoami",
  )
  .map((e) => {
    const s = at(e.seq);
    const a = s.agents[e.data.id]!;
    const ans = e.data.answer as {
      supervisor: string;
      reports: Array<{ name: string }>;
    };
    const sup =
      a.supervisor === "owner" ? "owner" : s.agents[a.supervisor]!.name;
    const reports = reportsOf(s, a.id)
      .map((r) => r.name)
      .sort();
    return {
      agent: a.name,
      supervisor: ans.supervisor === sup,
      reports:
        JSON.stringify(ans.reports.map((r) => r.name).sort()) ===
        JSON.stringify(reports),
    };
  });

const steer = events.find(
  (e) =>
    e.type === "goal.set" && e.actor === "owner" && e.data.condition === STEER,
);
const afterSteer = steer ? events.filter((e) => e.seq > steer.seq) : [];
const reached = new Set<string>();
for (const e of afterSteer) {
  if (
    e.type === "goal.set" &&
    e.actor !== "owner" &&
    /JSDoc|doc comment|usage example/i.test(e.data.condition)
  )
    reached.add(name(e.data.id));
  if (
    e.type === "message.sent" &&
    e.actor !== "owner" &&
    /JSDoc|doc comment|usage example/i.test(e.data.text)
  )
    for (const t of e.data.to) reached.add(t);
}

const toOwner = final.messages.filter((m) => m.to.includes("owner"));
const ownerActs = events.filter((e) => e.actor === "owner").map((e) => e.type);
const spend = Object.fromEntries(
  Object.values(final.agents).map((a) => [
    a.name,
    Math.round(a.spent * 10000) / 10000,
  ]),
);

const summary = {
  run: RUN,
  root,
  finished,
  minutes: Math.round((Date.now() - t0) / 600) / 100,
  hierarchy: {
    projectLeads: pls.map(
      (a) => `${a.name} (${a.model}) under ${name(a.supervisor as string)}`,
    ),
    workers: workers.map(
      (a) => `${a.name} (${a.model}) under ${name(a.supervisor as string)}`,
    ),
    workerReports: final.messages
      .filter((m) => workers.some((w) => w.name === m.from))
      .map((m) => `${m.from} -> ${m.to.join(",")}: ${m.text.slice(0, 160)}`),
  },
  whoami: {
    byAgents: {
      calls: whoamis.length,
      allCorrect: whoamis.every((w) => w.supervisor && w.reports),
      detail: whoamis,
    },
    everyAgent: {
      allCorrect: asked.every((w) => w.supervisor && w.reports),
      detail: asked,
    },
  },
  autonomy: {
    ownerActions: ownerActs,
    messagesToOwner: toOwner.map((m) => `${m.from}: ${m.text}`),
  },
  steering: {
    reached: [...reached],
    expected: [...pls.map((a) => a.name), ...workers.map((a) => a.name)],
  },
  decisions: events
    .filter(
      (e) =>
        e.type === "agent.spawned" ||
        e.type === "goal.set" ||
        e.type === "project.created" ||
        e.type === "gate.refused",
    )
    .map(
      (e) =>
        `${e.seq} ${name(e.actor)} ${e.type}: ${JSON.stringify(e.type === "agent.spawned" ? { name: e.data.agent.name, model: e.data.agent.model, budget: e.data.agent.budget, brief: e.data.agent.brief } : e.data).slice(0, 400)}`,
    ),
  spend,
  totalSpend:
    Math.round(
      Object.values(final.agents).reduce((s, a) => s + a.spent, 0) * 10000,
    ) / 10000,
  eventsBeforeStop: before.length,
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
copyFileSync(join(OUT, `${RUN}.jsonl`), join(root, "events.jsonl"));
await d.close();
process.exit(finished ? 0 : 1);
