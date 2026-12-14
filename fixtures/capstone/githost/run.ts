// The capstone: one program builds a git host for agents, on Cloudflare. The
// harness plays only the owner's standing role: it approves projects, and runs
// the battery on every move of `githost`'s main, telling the program lead what
// it found. Reserved calls and the lead's questions are the real owner's to
// take up, in the UI or over Remote Control, when the owner chooses.
//
//   node fixtures/capstone/githost/run.ts [--budget 150] [--name run]
//   node fixtures/capstone/githost/run.ts --resume <root> [--note "owner message"]
//
// --resume picks up a program this harness started, after the harness itself
// had to restart: the daemon resumes its sessions, and the clock and the
// battery's history carry on. --note sends the lead a message from the owner.
import { execFile } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { promisify } from "node:util";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { git, startDaemon } from "../../../packages/daemon/src/index.ts";
import {
  LIVE,
  programLead,
  type ProgramEvent,
} from "../../../packages/shared/src/index.ts";
import { at, isRecord, parseJson } from "../../live/read.ts";
import { scorecardOf, type Scorecard } from "./battery.ts";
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
mkdirSync(join(root, "battery"), { recursive: true });
let t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 60000).toFixed(1).padStart(6)}m`;
const say = (...a: unknown[]) => {
  const line = [clock(), ...a].join(" ");
  console.log(line);
  appendFileSync(join(root, "harness.log"), line + "\n");
};

const BRIEF = [
  "I'm the owner of this program. Build a git host made for AI agents, on Cloudflare, with a UI for the people who oversee them.",
  "The charter says what agents need from it, the constraints I set, and how I check it. Read it, and `NOTES.md`.",
  `You have $${BUDGET} of notional budget, the program's whole budget; an agent that spends its own is paused until it is funded.`,
  "What to build, in what order, and how to organize the work are yours to decide; that decision matters more than any other.",
  "Land working increments on `main` of `githost` early: I run my battery of git clients against `main` whenever it moves, and tell you what it finds.",
  "Bring me the charter's reserved calls with your recommendation. Decide everything else yourself.",
].join(" ");
const GOAL =
  "githost's main serves the host locally through the charter's acceptance interface and passes the owner's battery; agents get attribution, scoping, cheap clones, pulled notifications and review; people can read and steer through the UI; the budget is nearly spent or the host is done; and you have sent the owner a short summary of where it stands.";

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

// The battery, on every move of githost's main, one run at a time.
const bare = join(root, "repos", "githost.git");
// The seed commit is empty: there is nothing to check until the program lands
// something. A resumed run checks main again, in case the battery changed.
let tested: string | null = RESUME ? null : git(bare, "rev-parse", "main");
let last: Scorecard | null = null;
let running = false;
type Card = {
  minutes: number;
  spent: number;
  sha: string;
  passed: number;
  total: number;
  served: boolean;
  timings: Record<string, number>;
};
const history = join(root, "battery.jsonl");
/** A line of battery.jsonl, which this harness wrote, read back on resuming. */
function cardOf(line: string): Card {
  const v = parseJson(line);
  const minutes = at(v, "minutes");
  const spent = at(v, "spent");
  const sha = at(v, "sha");
  const passed = at(v, "passed");
  const total = at(v, "total");
  const served = at(v, "served");
  const timings = at(v, "timings");
  if (
    typeof minutes !== "number" ||
    typeof spent !== "number" ||
    typeof sha !== "string" ||
    typeof passed !== "number" ||
    typeof total !== "number" ||
    typeof served !== "boolean" ||
    !isRecord(timings)
  )
    throw new TypeError(`${history} holds a line that is not a scorecard`);
  const ms: Record<string, number> = {};
  for (const [k, t] of Object.entries(timings)) {
    if (typeof t !== "number")
      throw new TypeError(`${history} holds a timing that is not a number`);
    ms[k] = t;
  }
  return { minutes, spent, sha, passed, total, served, timings: ms };
}
const cards: Card[] = existsSync(history)
  ? readFileSync(history, "utf8")
      .trim()
      .split("\n")
      .filter((l) => l !== "")
      .map(cardOf)
  : [];
const exec = promisify(execFile);
const BATTERY = new URL("./battery.ts", import.meta.url).pathname;

// The battery runs as a process of its own, so a fix to it applies to the next
// run without restarting the program.
async function runBattery(sha: string, n: number): Promise<Scorecard> {
  const out = join(root, "battery", `${n}-${sha.slice(0, 7)}.json`);
  const log = join(root, "battery", `${n}-${sha.slice(0, 7)}.server.log`);
  await exec("node", [BATTERY, bare, sha, "--out", out, "--log", log], {
    maxBuffer: 64 << 20,
    timeout: 60 * 60_000,
  });
  return scorecardOf(parseJson(readFileSync(out, "utf8")));
}
const spent = () =>
  Object.values(daemon.state.agents).reduce((t, a) => t + a.spent, 0);

async function battery(final = false): Promise<void> {
  if (running) return;
  const sha = git(bare, "rev-parse", "main");
  if (sha === tested && !final) return;
  running = true;
  try {
    const card = await runBattery(sha, cards.length);
    tested = sha;
    cards.push({
      minutes: (Date.now() - t0) / 60000,
      spent: spent(),
      sha,
      passed: card.passed,
      total: card.total,
      served: card.served,
      timings: card.timings,
    });
    appendFileSync(
      join(root, "battery.jsonl"),
      JSON.stringify(cards.at(-1)) + "\n",
    );
    say(
      "battery",
      sha.slice(0, 7),
      `${card.passed}/${card.total}`,
      card.served ? "served" : "not served",
      `$${spent().toFixed(2)}`,
    );
    // The owner tells the lead what the battery found on every move of main,
    // in full when what fails changed, in a line when it didn't: the brief
    // promises a result, and silence reads as one still to come. The line
    // says it wants no answer: the lead had taken to acknowledging each.
    const failing = card.checks.filter((c) => !c.ok);
    // A change is any change in what fails, not only in how many.
    const failingNames = (c: Scorecard) =>
      c.checks
        .filter((x) => !x.ok)
        .map((x) => x.name)
        .sort()
        .join("\n");
    const changed =
      !last ||
      last.served !== card.served ||
      failingNames(last) !== failingNames(card);
    const lead = programLead(daemon.state);
    // What the lead was last told is what "unchanged" compares with: results
    // it never received, while it was down, don't count.
    const told = !final && lead !== undefined && LIVE.has(lead.state);
    if (told && !changed) {
      daemon.say(
        `My battery on githost main ${sha.slice(0, 7)}: unchanged, ${card.passed} of ${card.total} checks pass. No reply needed.`,
        "battery",
      );
    } else if (told) {
      const lines = [
        `My battery on githost main ${sha.slice(0, 7)}: ${card.passed} of ${card.total} checks pass${card.served ? "" : "; the host did not serve"}.`,
        ...failing
          .slice(0, 12)
          .map(
            (c) =>
              `- fails: ${c.name}${c.detail ? ` (${c.detail.replace(/\s+/g, " ").slice(0, 160)})` : ""}`,
          ),
        ...(card.served && Object.keys(card.timings).length
          ? [
              `Timings, ms: ${Object.entries(card.timings)
                .map(([k, v]) => `${k} ${v}`)
                .join(", ")}.`,
            ]
          : []),
      ];
      daemon.say(lines.join("\n"), "battery");
    }
    if (told) last = card;
  } catch (err) {
    say("battery error", String(err).slice(0, 300));
  } finally {
    running = false;
  }
}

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
  void battery();
  // A lead that stopped or failed can be resumed by the owner, so only a
  // program with no live agent at all is over.
  if (!Object.values(daemon.state.agents).some((a) => LIVE.has(a.state))) {
    stopReason = "no live agents";
    break;
  }
}
say("stopping:", stopReason);
await daemon.stopAll(`program over: ${stopReason}`);
while (running) await new Promise((r) => setTimeout(r, 2000));
await battery(true);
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
      battery: cards,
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
