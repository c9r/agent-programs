// The capstone: one program builds githost, on Cloudflare. The
// harness plays only the owner's standing role: it approves projects. What to
// test, and when, is the program's. Reserved calls and the lead's questions are the real owner's to
// take up, in the UI or over Remote Control, when the owner chooses.
//
//   node fixtures/capstone/githost/run.ts [--budget 150] [--name run]
//   node fixtures/capstone/githost/run.ts --resume <root> [--note "owner message"]
//
// --resume picks up a program this harness started, after the harness itself
// had to restart: the daemon resumes its sessions, and the clock carries on.
// --note sends the lead a message from the owner.
import { setPriority } from "node:os";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { startDaemon } from "../../../packages/daemon/src/index.ts";
import {
  LIVE,
  programLead,
  type ProgramEvent,
} from "../../../packages/shared/src/index.ts";
import { GITHOST, createGithost, githostReach } from "./setup.ts";

const { values } = parseArgs({
  options: {
    budget: { type: "string", default: "150" },
    name: { type: "string", default: "run" },
    resume: { type: "string" },
    note: { type: "string" },
  },
});
const BUDGET = Number(values.budget);
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 16);
const RESUME = values.resume !== undefined;
const root = values.resume ?? join(GITHOST, "runs", `${values.name}-${stamp}`);
mkdirSync(root, { recursive: true });
let t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 60000).toFixed(1).padStart(6)}m`;
const say = (...a: unknown[]) => {
  const line = [clock(), ...a].join(" ");
  console.log(line);
  appendFileSync(join(root, "harness.log"), line + "\n");
};

// Written by this harness, which starts the program for its owner: it says
// so, and speaks for the owner only where it states the owner's request.
const BRIEF = [
  "This brief comes from agent-programs' harness, which starts this program for its owner. The owner asks you to build githost, on Cloudflare: the home where people delegate work to agents and stay accountable for it.",
  "The charter says what agents need from it and the constraints the owner set. Read it, and `NOTES.md`.",
  `You have $${BUDGET} of notional budget, the program's whole budget; an agent that spends its own is paused until it is funded.`,
  "What to build, in what order, and how to organize the work are yours to decide; that decision matters more than any other.",
  "Bring the owner the charter's reserved calls with your recommendation. Decide everything else yourself.",
].join(" ");
const GOAL =
  "githost is live; agents get attribution, scoping, cheap clones, pulled notifications and review; people can read and steer through the UI; the budget is nearly spent or githost is done; and you have sent the owner a short summary of where it stands.";

// Agents' builds and tests fill this machine, and they inherit this priority.
// Lowered, so what they all depend on, the record's server above all, and the
// owner's own work go first; they still use whatever is free.
setPriority(8);
if (!RESUME) createGithost(root);
const d = await startDaemon({
  root,
  reach: githostReach(root),
  remoteControl: true,
  ownerPort: 7712,
  agentPort: 7711,
});
const { daemon } = d;
const store = daemon.store;
const name = (id: string) => daemon.state.agents[id]?.name ?? id;
store.subscribe((e: ProgramEvent) => {
  if (e.type === "project.created") {
    // The owner's standing approval: projects within the program's budget go
    // ahead.
    setTimeout(() => {
      try {
        daemon.approveProject(e.data.project.name);
        say(
          "approved project",
          e.data.project.name,
          `$${e.data.project.budget}`,
        );
      } catch {
        /* already */
      }
    }, 10_000);
  }
  if (
    e.type === "message.sent" &&
    e.data.to.includes("owner") &&
    e.actor !== "owner"
  ) {
    say("TO OWNER from", name(e.actor) + ":", e.data.text.replace(/\s+/g, " "));
  }
  if (e.type === "agent.spawned")
    say(
      "spawned",
      e.data.agent.name,
      `(${e.data.agent.role}, ${e.data.agent.model}, $${e.data.agent.budget}) by`,
      name(e.actor),
    );
  if (e.type === "repo.updated" && e.data.ref === "refs/heads/main")
    say(
      "main",
      e.data.repo,
      e.data.after.slice(0, 7),
      "by",
      e.data.pusher,
      "-",
      e.data.subject,
    );
  if (e.type === "gate.refused")
    say("refused", name(e.actor), e.data.request, `(${e.data.limit})`);
});

if (RESUME) {
  // The run's clock starts when the program did.
  const first = store.events()[0];
  if (first) t0 = Date.parse(first.ts);
  say("resumed:", root);
} else {
  // 24 local sessions: what this machine (64 GB, 10 cores) carries with room
  // for builds; sessions mostly wait on the model.
  daemon.createProgram({
    name: "githost",
    budget: BUDGET,
    maxDepth: 2,
    maxLocal: 24,
    maxCloud: 0,
    defaultModel: "opus",
  });
  await daemon.startLead({
    name: "lead",
    model: "opus",
    brief: BRIEF,
    goal: GOAL,
  });
  say("started:", root);
}
if (values.note !== undefined && values.note !== "") {
  daemon.say(values.note);
  say("owner note:", values.note);
}
writeFileSync(
  join(root, "owner.txt"),
  `UI login (works once): ${d.loginUrl()}\nRemote Control: ${programLead(daemon.state)?.url ?? "see the UI"}\n`,
);
say("owner UI login:", d.loginUrl());

const spent = () =>
  Object.values(daemon.state.agents).reduce((t, a) => t + a.spent, 0);

// A signal ends the harness, not the program: sessions detach, resumable with
// --resume.
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    say(
      "harness stopping on",
      sig,
      "; the program can be resumed with --resume",
      root,
    );
    void d.close().then(() => process.exit(0));
  });
}

// The program runs until its lead has no live agents left. Nothing here ends
// it on a clock or on its budget: the platform holds each agent to its own
// budget, and a program that has spent the budget it was given waits, live,
// for the owner to give it more.
let stopReason = "the program lead finished";
while (true) {
  await new Promise((r) => setTimeout(r, 60_000));
  // A lead that stopped or failed can be resumed by the owner, so only a
  // program with no live agent at all is over.
  if (!Object.values(daemon.state.agents).some((a) => LIVE.has(a.state))) {
    stopReason = "no live agents";
    break;
  }
}
say("stopping:", stopReason);
await daemon.stopAll(`program over: ${stopReason}`);
writeFileSync(
  join(root, "summary.json"),
  JSON.stringify(
    {
      stopReason,
      minutes: (Date.now() - t0) / 60000,
      budget: BUDGET,
      spent: spent(),
      agents: Object.values(daemon.state.agents).map(
        (a) =>
          `${a.name} (${a.role}, ${a.model}${a.project !== null && a.project !== "" ? `, ${a.project}` : ""}) $${a.spent.toFixed(2)} ${a.state}`,
      ),
      messagesToOwner: daemon.state.messages
        .filter((m) => m.to.includes("owner"))
        .map((m) => `${m.from}: ${m.text}`),
    },
    null,
    2,
  ),
);
writeFileSync(
  join(root, "events.jsonl"),
  store
    .events()
    .map((e) => JSON.stringify(e))
    .join("\n") + "\n",
);
await d.close();
say("done:", root);
process.exit(0);
