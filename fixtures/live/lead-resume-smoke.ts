// A live smoke test of the daemon restarting under a running program lead. The
// lead's background session outlives the daemon, cut off from it for good, so
// the new daemon must stop that session and resume its conversation in a new
// one. The lead must then answer a message sent after the restart, remembering
// what it did before.
//
//   node fixtures/live/lead-resume-smoke.ts
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import { agentByName } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(
  homedir(),
  ".agent-programs",
  "runs",
  `lead-resume-smoke-${stamp}`,
);
mkdirSync(root, { recursive: true });
createFixture(root);
const t0 = Date.now();
const log = (...a: unknown[]) =>
  console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`, ...a);
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 500));
  return fn();
};

let d = await startDaemon({ root, remoteControl: false });
d.daemon.createProgram(FIXTURE_SETTINGS);
await d.daemon.startLead({
  name: "lead",
  model: "haiku",
  brief:
    'This is a smoke test of your session. Pick a random four-digit number, write it in NUMBER.txt in your working directory, and send the owner one message with the program tool send: "ready". Then end your turn. Answer my next message with send too.',
  goal: "You have answered the owner's question about your number.",
});
const lead = () => agentByName(d.daemon.state, "lead")!;
log(
  "ready:",
  await until(
    () => d.daemon.state.messages.some((m) => m.from === "lead"),
    180_000,
  ),
);
const before = lead().sessionId;

await d.close();
log(
  "daemon closed; the lead's background session keeps running. Starting another daemon on the same root.",
);
d = await startDaemon({ root, remoteControl: false });
log(
  "session",
  lead().sessionId === before ? "kept (stale)" : "replaced",
  lead().sessionId,
);
d.daemon.say(
  "What number did you write in NUMBER.txt? Reply with it, and say whether you remember writing it.",
);
const asked = d.daemon.state.messages.length;
const answer = () =>
  d.daemon.state.messages
    .slice(asked)
    .find((m) => m.from === "lead" && /\b\d{4}\b/.test(m.text));
const answered = await until(() => Boolean(answer()), 180_000);
const reply = answer()?.text ?? "";
log(
  "answered after the restart:",
  answered,
  "|",
  reply.replace(/\s+/g, " ").slice(0, 200),
);
await d.daemon.stopAll("lead resume smoke finished");
await d.close();
process.exit(answered ? 0 : 1);
