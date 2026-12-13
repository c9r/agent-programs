// A live smoke test of the program lead's backend: a Claude Code background
// session with Remote Control, the program-mod and the program MCP server. The
// lead (on Haiku, to keep it cheap) must call whoami, wait, and answer the
// owner's message by messaging the owner.
//
//   node fixtures/live/lead-smoke.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import { agentByName } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(homedir(), ".agent-programs", "runs", `lead-smoke-${stamp}`);
mkdirSync(root, { recursive: true });
createFixture(root);
const d = await startDaemon({ root });
const t0 = Date.now();
const clock = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`;
d.daemon.store.subscribe((e) => {
  if (e.type !== "usage.metered")
    console.log(clock(), e.type, JSON.stringify(e.data).slice(0, 200));
});
d.daemon.createProgram(FIXTURE_SETTINGS);
await d.daemon.startLead({
  name: "lead",
  model: "haiku",
  brief:
    "This is a smoke test of your session. Call the program tool whoami, then run `echo GCG=$GIT_CONFIG_GLOBAL` with Bash, and send the owner one message with your supervisor and that output. Then end your turn, and do what my next message says.",
  goal: "You have sent the owner a message containing the word MANGO.",
});
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 500));
  return fn();
};
const lead = () => agentByName(d.daemon.state, "lead")!;
console.log(
  clock(),
  "whoami:",
  await until(
    () => d.daemon.store.events().some((e) => e.type === "whoami"),
    120_000,
  ),
);
console.log(
  clock(),
  "idle:",
  await until(() => lead().state === "idle", 120_000),
);
d.daemon.say(
  "Send me, the owner, a message with the program tool send that contains the word MANGO.",
);
const ok = await until(
  () =>
    d.daemon.state.messages.some(
      (m) => m.to.includes("owner") && /MANGO/.test(m.text),
    ),
  120_000,
);
console.log(clock(), "owner got MANGO:", ok);
console.log(
  clock(),
  "url:",
  await until(() => lead().url !== null, 60_000),
  lead().url,
);
console.log(
  JSON.stringify({
    state: lead().state,
    spent: lead().spent,
    sessionId: lead().sessionId,
  }),
);
const reported =
  d.daemon.state.messages.find(
    (m) => m.to.includes("owner") && /GCG=/.test(m.text),
  )?.text ?? "";
const own = join(root, "agents", "lead", ".session", "gitconfig");
console.log(
  "git config is its own:",
  reported.includes(own),
  "|",
  reported.match(/GCG=\S*/)?.[0],
);
writeFileSync(
  join(root, "events.jsonl"),
  d.daemon.store
    .events()
    .map((e) => JSON.stringify(e))
    .join("\n") + "\n",
);
await d.daemon.stopAll("lead smoke finished");
await d.close();
process.exit(0);
