// A live check of what the record now keeps for an eval, on the test fixture
// with Haiku agents: both sides of the owner's conversation with the lead,
// each at the time it was sent; when each agent last acted; whether each
// message that entered a session was seen by its model; and the budgets each
// fund, stop and resume left.
//
// The owner's side types into the lead's background session with `claude
// attach`, driven by expect: Claude Code records what a person types there as
// it records a Remote Control turn, as a person's prompt. One message is typed
// while the lead is idle, and one while it runs a command, so it enters the
// running turn.
//
//   node fixtures/live/record-smoke.ts
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { scrubbed } from "../../packages/daemon/src/backends/lead.ts";
import { Store, startDaemon } from "../../packages/daemon/src/index.ts";
import {
  agentByName,
  replay,
  type EventOf,
  type ProgramEvent,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const name = `record-smoke-${stamp}`;
const root = join(homedir(), ".agent-programs", "runs", name);
const out = join(import.meta.dirname, "..", "runs", name);
mkdirSync(root, { recursive: true });
mkdirSync(out, { recursive: true });
createFixture(root);
const t0 = Date.now();
const lines: string[] = [];
const log = (s: string) => {
  const line = `${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s ${s}`;
  lines.push(line);
  console.log(line);
};
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 1000));
  return fn();
};

// An automated run has no owner on claude.ai: the lead's session takes no
// Remote Control link, and the owner's side types into it in a terminal.
const d = await startDaemon({
  root,
  remoteControl: false,
  reach: { browser: false },
});
d.daemon.store.subscribe((e) => {
  if (
    e.type === "usage.metered" ||
    e.type === "agent.session" ||
    e.type === "transcript.kept"
  )
    return;
  log(
    `${e.type} ${e.actor.startsWith("ag_") ? agentName(e.actor) : e.actor} ${JSON.stringify(e.data).slice(0, 300)}`,
  );
});
const agentName = (id: string) => d.daemon.state.agents[id]?.name ?? id;
const events = () => d.daemon.store.events();
// What the transcripts gained, read now rather than at the next 30 s pass.
const keeper = setInterval(() => void d.keepTranscripts(), 3000);

d.daemon.createProgram({ ...FIXTURE_SETTINGS, defaultModel: "haiku" });
await d.daemon.startLead({
  name: "lead",
  model: "haiku",
  brief: [
    "This is a live check of the platform. Keep everything you write to one short sentence. In order:",
    '1. Spawn one worker named w1, model haiku, budget 0.5, goal "You have sent your supervisor a message containing DONE.", with this brief: "Run `node -e "setTimeout(() => console.log(\'waited\'), 45000)"` with Bash in the foreground (not in the background). Then send your supervisor one message that says DONE, with any word a later message asks you to include. Then end your turn."',
    '2. Right after spawning it, send w1 this message: "Also include the word KIWI in your DONE message."',
    "3. End your turn. The owner may type to you directly in this session: answer the owner here, in your session, not with send.",
    "4. When w1's DONE message arrives: fund w1 with 0.25, then stop w1, then resume w1 with 0.1, then stop w1 again. Then write CYCLE DONE here in your session and end your turn.",
  ].join("\n"),
  goal: "w1 has reported DONE and you have funded, stopped, resumed and stopped it again.",
});
const lead = () => agentByName(d.daemon.state, "lead")!;
const w1 = () => agentByName(d.daemon.state, "w1");

/**
 * Types `text` into the lead's background session as a person would, in
 * `claude attach`, and leaves the session running. The screen is read the
 * whole time: an attach whose output nobody reads stops at "Attaching…".
 */
const typing = join(root, "type.exp");
writeFileSync(
  typing,
  `
  set claude [lindex $argv 0]
  set short [lindex $argv 1]
  set text [lindex $argv 2]
  set stty_init "rows 40 columns 120"
  log_user 0
  spawn $claude attach $short
  set timeout 12
  expect { -re "NEVERMATCHES" {} timeout {} eof { exit 2 } }
  send -- $text
  set timeout 2
  expect { -re "NEVERMATCHES" {} timeout {} eof { exit 3 } }
  send "\\r"
  set timeout 6
  expect { -re "NEVERMATCHES" {} timeout {} eof { exit 4 } }
`,
);
function type(text: string): void {
  const claude = spawnSync("which", ["claude"], {
    encoding: "utf8",
  }).stdout.trim();
  const r = spawnSync(
    "expect",
    [typing, claude, lead().sessionId!.slice(0, 8), text],
    { env: { ...scrubbed(), TERM: "xterm-256color" }, encoding: "utf8" },
  );
  log(`typed into the lead's session (expect exit ${r.status}): ${text}`);
}

const said = () =>
  events().filter(
    (e): e is EventOf<"message.sent"> =>
      e.type === "message.sent" && !!e.data.inSession && e.actor === lead().id,
  );
const typed = () =>
  events().filter(
    (e): e is EventOf<"message.sent"> =>
      e.type === "message.sent" && !!e.data.inSession && e.actor === "owner",
  );

log(`spawned w1: ${await until(() => !!w1(), 180_000)}`);
log(
  `KIWI sent to w1: ${await until(() => d.daemon.state.messages.some((m) => m.to.includes("w1") && /KIWI/.test(m.text)), 120_000)}`,
);

// While w1 sleeps, mid-turn: when it last acted, by the state.
await until(() => w1()?.state === "working", 60_000);
await new Promise((r) => setTimeout(r, 15_000));
const midSleep = {
  state: w1()!.state,
  lastActed: w1()!.lastActed ?? null,
  at: new Date().toISOString(),
};
log(`w1 while its command runs: ${JSON.stringify(midSleep)}`);

// The owner's side, typed while the lead is idle.
log(`lead idle: ${await until(() => lead().state === "idle", 180_000)}`);
type("Owner here. In one sentence, what is w1 doing right now?");
log(
  `lead answered in its session: ${await until(() => said().length >= 1 && typed().length >= 1 && said().at(-1)!.data.sentAt! > typed().at(-1)!.data.sentAt!, 120_000)}`,
);

// Then typed while it runs a command: the second message enters the running turn.
await until(() => lead().state === "idle", 180_000);
type(
  'Owner here. Run this with Bash in the foreground: node -e "setTimeout(() => 0, 40000)". Then tell me in one sentence the word in my next message.',
);
await until(() => lead().state === "working", 30_000);
await new Promise((r) => setTimeout(r, 6000));
type("Owner here. The word is PEAR.");
log(
  `lead answered with PEAR: ${await until(() => said().some((e) => /PEAR/i.test(e.data.text)), 180_000)}`,
);

// The lead's cycle of w1's budget, once w1 reports.
log(
  `w1 reported DONE: ${await until(() => d.daemon.state.messages.some((m) => m.from === "w1" && /DONE/.test(m.text)), 300_000)}`,
);
const cycled = await until(
  () =>
    events().filter(
      (e) => e.type === "agent.stopped" && agentName(e.data.id) === "w1",
    ).length >= 2,
  300_000,
);
log(`the lead funded, stopped, resumed and stopped w1: ${cycled}`);
await until(() => said().some((e) => /CYCLE DONE/.test(e.data.text)), 120_000);
await until(() => lead().state === "idle", 120_000);

clearInterval(keeper);
await d.keepTranscripts();
await d.daemon.stopAll("record smoke finished");
await d.close();

// What the log now shows, gap by gap.
const store = new Store(join(root, "daemon.db"));
const all: ProgramEvent[] = store.events();
store.close();
const ids = new Map<string, string>();
for (const e of all)
  if (e.type === "agent.spawned") ids.set(e.data.agent.id, e.data.agent.name);
const nameOf = (p: string) => ids.get(p) ?? p;
const conversation = all
  .filter(
    (e): e is EventOf<"message.sent"> =>
      e.type === "message.sent" && !!e.data.inSession,
  )
  .map((e) => ({
    from: nameOf(e.actor),
    to: e.data.to,
    sentAt: e.data.sentAt,
    ts: e.ts,
    kind: e.data.inSession!.uuid,
    text: e.data.text.slice(0, 160),
  }));
const texts = new Map<string, string>();
for (const e of all) {
  if (e.type === "message.sent")
    texts.set(
      e.data.id,
      `${nameOf(e.actor)} → ${e.data.to.join(",")}: ${e.data.text.slice(0, 80)}`,
    );
  if (e.type === "goal.set")
    texts.set(
      e.data.item,
      `goal for ${nameOf(e.data.id)}: ${e.data.condition.slice(0, 80)}`,
    );
}
const delivered = all
  .filter((e): e is EventOf<"inbox.delivered"> => e.type === "inbox.delivered")
  .flatMap((e) =>
    e.data.items.map((i) => ({ i, to: nameOf(e.data.to), at: e.ts })),
  );
const seen = new Map(
  all
    .filter((e): e is EventOf<"inbox.seen"> => e.type === "inbox.seen")
    .flatMap((e) =>
      e.data.items.map(
        (i) =>
          [
            i,
            { at: e.data.inSession.ts, uuid: e.data.inSession.uuid },
          ] as const,
      ),
    ),
);
const deliveries = delivered.map((x) => ({
  to: x.to,
  item: texts.get(x.i) ?? x.i,
  delivered: x.at,
  seen: seen.get(x.i)?.at ?? null,
}));
// The owner's typed words were never in an inbox: whether the model saw them.
const ownerSeen = all
  .filter(
    (e): e is EventOf<"message.sent"> =>
      e.type === "message.sent" && !!e.data.inSession && e.actor === "owner",
  )
  .map((e) => ({
    text: e.data.text.slice(0, 80),
    sentAt: e.data.sentAt,
    seen: seen.get(e.data.id)?.at ?? null,
  }));
const budgets = all
  .filter(
    (
      e,
    ): e is EventOf<
      | "budget.funded"
      | "budget.exhausted"
      | "agent.stopped"
      | "agent.retired"
      | "agent.resumed"
    > =>
      [
        "budget.funded",
        "budget.exhausted",
        "agent.stopped",
        "agent.retired",
        "agent.resumed",
      ].includes(e.type),
  )
  .map((e) => ({
    type: e.type,
    by: nameOf(e.actor),
    agent: nameOf(e.data.id),
    budgets: e.data.budgets ?? null,
  }));
const final = replay(all);
const lastActed = Object.values(final.agents).map((a) => ({
  name: a.name,
  state: a.state,
  lastActed: a.lastActed ?? null,
}));

const summary = {
  name,
  root,
  conversation,
  deliveries,
  ownerSeen,
  budgets,
  lastActed,
  w1WhileItsCommandRan: midSleep,
};
writeFileSync(
  join(out, "events.jsonl"),
  all.map((e) => JSON.stringify(e)).join("\n") + "\n",
);
writeFileSync(
  join(out, "summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
writeFileSync(join(out, "output.txt"), lines.join("\n") + "\n");
console.log(JSON.stringify(summary, null, 2));
process.exit(0);
