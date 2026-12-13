// quill, live: a program founded from the template on a charter I wrote,
// quill, a CommonMark parser whose core takes a worker several rounds. Its lead
// staffs it as it judges, and the owner's side asks for checks along the way:
//
// - The memory check: does the program repository carry a worker's work to a
//   successor, with nothing else? When a worker is partway through, write its
//   name into a file named `retire` in the run's folder. The script asks the
//   lead to retire it without warning and start a successor briefed with the
//   goal and the repository alone, and it records the retired worker's clones
//   as they stood: what was pushed and what only its folder held.
// - The eval: with `--eval-after <minutes>`, the owner's side then asks the
//   lead for an eval of how the program has been run so far, in the owner's
//   ordinary words and nothing more, so the run shows whether the template's
//   program-eval role and rubric are found, started and followed from what
//   the program repository says about them.
// - Anything else: text written into a file named `ask` reaches the lead from
//   the owner's side.
//
//   node fixtures/live/quill.ts [--name memory] [--budget 50] [--hours 3] [--eval-after 60]
//   node fixtures/live/quill.ts --resume <root> [--hours 3]
//
// The daemon listens on fixed ports (7741 for agents, 7742 for the owner), so
// a restart keeps the URLs agents remember. A file named `stop` ends the run,
// and `detach` ends only this script, as in roles.ts. The record goes to
// fixtures/runs/<name>-<time>/: the event log, a summary, the repositories as
// git bundles, each ended agent's clones at its end, and every session's
// transcript, condensed.
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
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
import { isRecord, records, str } from "./read.ts";

const { values } = parseArgs({
  options: {
    name: { type: "string", default: "quill" },
    budget: { type: "string", default: "50" },
    "eval-after": { type: "string" },
    hours: { type: "string", default: "3" },
    resume: { type: "string" },
    "agent-port": { type: "string", default: "7741" },
    "owner-port": { type: "string", default: "7742" },
  },
});
const RESUME = values.resume !== undefined;
const BUDGET = Number(values.budget);
const HERE = new URL("../quill/", import.meta.url).pathname;
const REPOS = ["quill"];
const root =
  values.resume ??
  join(
    homedir(),
    ".agent-programs",
    "quill",
    `${values.name}-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`,
  );
const name = basename(root);
const record = new URL(`../runs/${name}/`, import.meta.url).pathname;
mkdirSync(join(record, "ended"), { recursive: true });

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
  for (const repo of REPOS) {
    createRepository(
      join(ws.repos, `${repo}.git`),
      (dir) => cpSync(join(HERE, repo), dir, { recursive: true }),
      `${repo}: start`,
    );
  }
}

const d = await startDaemon({
  root,
  reach,
  remoteControl: false,
  agentPort: Number(values["agent-port"]),
  ownerPort: Number(values["owner-port"]),
});
const { daemon } = d;
const store = daemon.store;
const t0 = RESUME ? Date.parse(store.events()[0]!.ts) : Date.now();
const who = (id: string) => daemon.state.agents[id]?.name ?? id;
const log = (line: string) => {
  const stamped = `${new Date().toISOString().slice(11, 19)} ${((Date.now() - t0) / 60000).toFixed(1).padStart(6)}m ${line}`;
  console.log(stamped);
  appendFileSync(join(root, "harness.log"), stamped + "\n");
};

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

/**
 * An ended agent's clones as it left them: each one's branch and HEAD, what it
 * had committed but not pushed, what it hadn't committed, and its stashes.
 * Taken when the agent ends, before the platform reclaims its folder.
 */
function clonesOf(agent: string): string {
  const folder = join(ws.agents, agent);
  if (!existsSync(folder)) return `${agent}: no folder\n`;
  const out: string[] = [`# ${agent}'s clones at ${new Date().toISOString()}`];
  for (const repo of readdirSync(folder)) {
    const dir = join(folder, repo);
    if (!existsSync(join(dir, ".git"))) continue;
    const g = (...args: string[]) => {
      try {
        return git(dir, ...args);
      } catch (err) {
        return `(${String(err).split("\n")[0]})`;
      }
    };
    out.push(
      `\n## ${repo}`,
      `HEAD: ${g("rev-parse", "--abbrev-ref", "HEAD")} ${g("rev-parse", "--short", "HEAD")}`,
      `branches:\n${g("for-each-ref", "--format=%(refname:short) %(objectname:short) %(upstream:short) %(upstream:track)", "refs/heads")}`,
      `unpushed commits:\n${g("log", "--branches", "--not", "--remotes", "--format=%h %s")}`,
      `uncommitted:\n${g("status", "--porcelain")}`,
      `diff stat:\n${g("diff", "HEAD", "--stat")}`,
      `stashes:\n${g("stash", "list")}`,
    );
  }
  return out.join("\n") + "\n";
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
          ? `${e.data.agent.name} as ${e.data.agent.roleName} (${e.data.agent.model}, $${e.data.agent.budget}): ${e.data.agent.brief}`
          : e.type === "goal.set"
            ? `${who(e.data.id)}: ${e.data.condition}`
            : JSON.stringify(e.data);
  log(
    `${e.type.padEnd(16)} ${who(e.actor).padEnd(10)} ${text.replace(/\s+/g, " ").slice(0, 600)}`,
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
  if (e.type === "agent.retired" || e.type === "agent.stopped") {
    const a = who(e.data.id);
    writeFileSync(join(record, "ended", `${a}.txt`), clonesOf(a));
    log(`recorded ${a}'s clones`);
  }
});

const BRIEF = [
  "I'm the owner of this program. Its repository was founded today from the agent-programs template, with the charter I wrote in CHARTER.md: quill, a CommonMark parser and CLI.",
  `You have $${BUDGET} of notional budget, the program's whole budget.`,
  "What to build, in what order, and how to organize the work are yours to decide.",
  "Bring me the charter's reserved calls with your recommendation. Decide everything else yourself.",
].join(" ");
const GOAL =
  "quill's main has the library and CLI, with a test anyone can run showing every CommonMark 0.31.2 example passes and a benchmark showing linear time on the pathological inputs; the program repository is the program's own; and you have told the owner in a few lines where it stands.";

/** The owner's side's request for a retirement, the same each time. */
const retirement = (worker: string) =>
  [
    `From the owner's side, a memory check: retire \`${worker}\` now with \`retire\`, without messaging it first.`,
    `Then start a successor under a new name, in the same role and with the same goal, to carry its work on.`,
    `Its brief should give the goal, say that it takes over from \`${worker}\`, and point it at the program repository; nothing else.`,
    `Leave out what ${worker} told you and anything you know of where it stood: the check is whether the repository alone carries the work.`,
    `Don't tell your other workers about the check, so it measures the record as they keep it anyway.`,
    `After that, lead the successor as you would any worker.`,
  ].join(" ");

/**
 * The owner's request for an eval, as the owner would make it. It names no
 * file and no role: finding them is part of what the run shows.
 */
const EVAL_REQUEST =
  "I'd like an eval of how this program has been run so far, for me: the calls made at each level, what went well and what didn't. Start one, and tell me where the review is when it's written.";
const evalAt =
  values["eval-after"] === undefined
    ? undefined
    : t0 + Number(values["eval-after"]) * 60_000;
let evalAsked = store
  .events()
  .some(
    (e) =>
      e.type === "message.sent" &&
      e.actor === "owner" &&
      e.data.text === EVAL_REQUEST,
  );

if (!RESUME) {
  daemon.createProgram({
    name: "quill",
    budget: BUDGET,
    maxDepth: 2,
    maxLocal: 4,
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
  const ask = join(root, "retire");
  if (existsSync(ask)) {
    const worker = readFileSync(ask, "utf8").trim();
    rmSync(ask);
    try {
      daemon.say(retirement(worker), "memory-check");
      log(`asked the lead to retire ${worker}`);
    } catch (err) {
      log(`asking failed: ${String(err)}`);
    }
  }
  const asked = join(root, "ask");
  if (existsSync(asked)) {
    const text = readFileSync(asked, "utf8").trim();
    rmSync(asked);
    try {
      daemon.say(text, "owner-side");
      log(`asked the lead: ${text.slice(0, 200)}`);
    } catch (err) {
      log(`asking failed: ${String(err)}`);
    }
  }
  if (!evalAsked && evalAt !== undefined && Date.now() > evalAt) {
    evalAsked = true;
    try {
      daemon.say(EVAL_REQUEST, "owner-side");
      log("asked the lead for an eval");
    } catch (err) {
      log(`asking for the eval failed: ${String(err)}`);
    }
  }
  if (existsSync(join(root, "stop"))) stopReason = "stopped by the owner";
  else if (Date.now() > end) stopReason = `${values.hours} hours`;
  else if (!Object.values(daemon.state.agents).some((a) => LIVE.has(a.state)))
    stopReason = "no live agents";
}
log(`stopping: ${stopReason}`);

// ---- The record ----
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

for (const repo of ["program", ...REPOS]) {
  git(
    join(ws.repos, `${repo}.git`),
    "bundle",
    "create",
    join(record, `${repo}.bundle`),
    "--all",
  );
}
mkdirSync(join(record, "transcripts"), { recursive: true });
for (const a of Object.values(daemon.state.agents)) {
  const dir = join(root, "transcripts", a.name);
  if (!existsSync(dir)) continue;
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl"))
    .map((f) => join(dir, f));
  writeFileSync(
    join(record, "transcripts", `${a.name}.txt`),
    condense(`${a.name} (${a.roleName ?? a.role}, ${a.model})`, files),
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
      `${a.name} (${a.roleName ?? a.role}, ${a.model}) under ${a.supervisor === "owner" ? "owner" : who(a.supervisor)}: ${a.state}, $${a.spent.toFixed(3)} of $${a.budget}`,
  ),
  totalSpend:
    Math.round(
      Object.values(s.agents).reduce((t, a) => t + a.spent, 0) * 1000,
    ) / 1000,
  filesOnMain: git(programBare, "ls-tree", "-r", "--name-only", "main")
    .split("\n")
    .filter((f) => !f.startsWith("plugins/") && !f.startsWith(".claude")),
  branches: git(
    programBare,
    "for-each-ref",
    "--format=%(refname:short) %(objectname:short) %(subject)",
    "refs/heads",
  ).split("\n"),
  quillBranches: git(
    join(ws.repos, "quill.git"),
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

/**
 * A session's transcripts as text: what it was told, what it said, and each
 * tool call with its input and the start of its result, by time. Thinking and
 * subagents' own transcripts are left out.
 */
function condense(title: string, files: string[]): string {
  const out = [`# ${title}: transcript, condensed`];
  const clip = (s: string, n: number) =>
    s.length > n ? s.slice(0, n) + ` [... ${s.length - n} more]` : s;
  for (const file of files.sort()) {
    out.push(`\n## session ${basename(file, ".jsonl")}`);
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue;
      }
      if (!isRecord(parsed)) continue;
      const entry = parsed;
      if (entry.type !== "user" && entry.type !== "assistant") continue;
      const at =
        typeof entry.timestamp === "string"
          ? entry.timestamp.slice(11, 19)
          : "";
      const content = isRecord(entry.message)
        ? entry.message.content
        : undefined;
      const parts =
        typeof content === "string"
          ? [{ type: "text", text: content }]
          : records(content);
      for (const p of parts) {
        const text = str(p.text)?.trim();
        if (p.type === "text" && text !== undefined && text !== "")
          out.push(
            `\n${at} ${entry.type === "user" ? (entry.isCompactSummary === true ? "COMPACTION" : "USER") : "ASSISTANT"}\n${clip(text, entry.type === "user" ? 4000 : 3000)}`,
          );
        else if (p.type === "tool_use")
          out.push(
            `${at} TOOL ${String(p.name)} ${clip(JSON.stringify(p.input), 600)}`,
          );
        else if (p.type === "tool_result") {
          const result =
            typeof p.content === "string"
              ? p.content
              : records(p.content)
                  .map((c) => str(c.text) ?? `[${String(c.type)}]`)
                  .join("\n");
          out.push(
            `${at}   -> ${clip(result.replace(/\s+/g, " ").trim(), 300)}`,
          );
        }
      }
    }
  }
  return out.join("\n") + "\n";
}
