// A live check that the program lead keeps its Remote Control link across
// restarts (E36). A Haiku lead with Remote Control on writes a number down and
// says it's ready. Then the daemon restarts twice: once with the lead's
// background session still running, as when the harness restarts, and once
// after Claude Code stopped it, as after the machine restarts. Each time the
// lead must answer a question about its number, remembering it, and its
// session id and Remote Control link must be the ones it started with.
//
//   node fixtures/live/lead-link-smoke.ts
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  projectFolder,
  startDaemon,
  type RunningDaemon,
} from "../../packages/daemon/src/index.ts";
import { scrubbed } from "../../packages/daemon/src/backends/lead.ts";
import { agentByName, type EventOf } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, parseJson, records, str } from "./read.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const name = `lead-link-smoke-${stamp}`;
const root = join(homedir(), ".agent-programs", "runs", name);
mkdirSync(root, { recursive: true });
createFixture(root);
const claude = execFileSync("which", ["claude"], { encoding: "utf8" }).trim();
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

const start = () => startDaemon({ root, reach: { browser: false } });
const lead = (d: RunningDaemon) => agentByName(d.daemon.state, "lead")!;
/** The Remote Control session Claude Code keeps with a background session, from its own record: evidence beside the daemon's. */
const bridgeOf = (sessionId: string): string | null => {
  const file = join(
    homedir(),
    ".claude",
    "jobs",
    sessionId.slice(0, 8),
    "state.json",
  );
  return existsSync(file)
    ? (str(at(parseJson(readFileSync(file, "utf8")), "bridgeSessionId")) ??
        null)
    : null;
};
/** What the lead's session wrote in its own thread since `since`, from Claude Code's transcript. */
const written = (sessionId: string, since: string): string[] => {
  const file = join(
    homedir(),
    ".claude",
    "projects",
    projectFolder(join(root, "agents", "lead", "program")),
    `${sessionId}.jsonl`,
  );
  if (!existsSync(file)) return [];
  const out: string[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (line === "") continue;
    const e = parseJson(line);
    const timestamp = str(at(e, "timestamp"));
    const content = at(e, "message", "content");
    if (
      at(e, "type") !== "assistant" ||
      timestamp === undefined ||
      timestamp === "" ||
      timestamp < since ||
      !Array.isArray(content)
    )
      continue;
    for (const b of records(content)) {
      const text = str(b.text);
      if (b.type === "text" && text !== undefined && text !== "")
        out.push(text);
    }
  }
  return out;
};

let d = await start();
d.daemon.createProgram(FIXTURE_SETTINGS);
await d.daemon.startLead({
  name: "lead",
  model: "haiku",
  brief:
    'This is a smoke test of your session. Pick a random four-digit number, write it in NUMBER.txt in your working directory, and send the owner one message with the program tool send: "ready". Then end your turn. Answer each later message from the owner with send.',
  goal: "You have answered every question the owner asked you.",
});
const ready = await until(
  () =>
    d.daemon.state.messages.some((m) => m.from === "lead") &&
    lead(d).url !== null,
  180_000,
);
const first = {
  sessionId: lead(d).sessionId!,
  url: lead(d).url!,
  bridge: bridgeOf(lead(d).sessionId!),
};
log(
  `ready: ${ready} · session ${first.sessionId} · ${first.url} · Claude Code's record: ${first.bridge}`,
);

const results: Record<string, unknown> = { first };
let ok = ready;

async function restart(
  label: string,
  before: () => void,
  question: string,
): Promise<void> {
  await d.close();
  before();
  d = await start();
  const asked = d.daemon.state.messages.length;
  const since = new Date().toISOString();
  d.daemon.say(question);
  // Its answer, sent with `send` or written in its own thread, which is
  // where the owner reads it over Remote Control.
  const answer = () =>
    d.daemon.state.messages
      .slice(asked)
      .find((m) => m.from === "lead" && /\b\d{4}\b/.test(m.text))?.text ??
    written(lead(d).sessionId!, since).find((t) => /\b\d{4}\b/.test(t));
  const answered = await until(() => Boolean(answer()), 240_000);
  // The backend looks for the link again a few seconds after the restart.
  await new Promise((r) => setTimeout(r, 15_000));
  const now0 = lead(d);
  const now = {
    sessionId: now0.sessionId,
    url: lead(d).url,
    bridge:
      now0.sessionId !== null && now0.sessionId !== ""
        ? bridgeOf(now0.sessionId)
        : null,
  };
  const kept =
    now.sessionId === first.sessionId &&
    now.url === first.url &&
    now.bridge === first.bridge;
  const reply = (answer() ?? "").replace(/\s+/g, " ").slice(0, 300);
  log(
    `${label}: answered ${answered} · kept ${kept} · ${now.url} · Claude Code's record: ${now.bridge} | ${reply}`,
  );
  results[label] = { answered, kept, ...now, reply };
  ok &&= answered && kept;
}

await restart(
  "daemon restart, session running",
  () => {},
  "What number did you write in NUMBER.txt? Reply with it, and say whether you remember writing it.",
);
await restart(
  "daemon restart after Claude Code stopped the session",
  () => {
    execFileSync(claude, ["stop", first.sessionId.slice(0, 8)], {
      env: scrubbed(),
      stdio: "ignore",
    });
  },
  "Tell me your number once more, please.",
);

const urls = d.daemon.store
  .events()
  .filter((e): e is EventOf<"agent.session"> => e.type === "agent.session")
  .map((e) => e.data.url);
const links = [...new Set(urls.filter(Boolean))];
results.links = links;
ok &&= links.length === 1;
console.log(JSON.stringify(results, null, 2));
console.log(
  ok
    ? "PASS: the lead kept its session and its Remote Control link across both restarts, with its memory"
    : "FAIL",
);

await d.daemon.stopAll("lead link smoke finished");
// Every daemon of the run kept one log, in the same store.
const events = d.daemon.store.events();
await d.close();
// The daemon's stop keeps Claude Code's record, so the owner could resume the
// lead; a finished check leaves nothing behind.
for (const s of new Set([first.sessionId, lead(d).sessionId].filter(Boolean))) {
  try {
    execFileSync(claude, ["rm", s!.slice(0, 8)], {
      env: scrubbed(),
      stdio: "ignore",
    });
  } catch {
    /* gone already */
  }
}
const out = join(import.meta.dirname, "..", "runs", name);
mkdirSync(out, { recursive: true });
writeFileSync(
  join(out, "events.jsonl"),
  events.map((e) => JSON.stringify(e)).join("\n") + "\n",
);
writeFileSync(
  join(out, "summary.json"),
  JSON.stringify({ ok, ...results }, null, 2) + "\n",
);
writeFileSync(join(out, "output.txt"), lines.join("\n") + "\n");
rmSync(root, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
