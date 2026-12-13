// A live check that, under disk pressure, the platform reclaims an idle
// agent's build output and leaves a folder a running build is using. A Haiku
// worker, reaching Rust as githost's agents do, builds two crates: one in the foreground, and one in a background
// command whose build script takes three minutes, so the agent is idle while
// cargo runs. The threshold is raised above the volume's free space for the
// run, and the daemon's own minute sweep does the rest. The background build
// must then finish: its output was never taken from under it.
//
//   node fixtures/live/idle-reclaim-smoke.ts
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import { freeBytes } from "../../packages/daemon/src/reclaim.ts";
import {
  agentByName,
  type Agent,
  type EventOf,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const name = `idle-reclaim-smoke-${stamp}`;
const root = join(homedir(), ".agent-programs", "runs", name);
mkdirSync(root, { recursive: true });
createFixture(root);
const t0 = Date.now();
const log = (s: string) =>
  console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s ${s}`);
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 1000));
  return fn();
};

// Rust as githost's agents reach it (fixtures/capstone/githost/setup.ts).
mkdirSync(join(root, "cache", "cargo"), { recursive: true });
const d = await startDaemon({
  root,
  reach: {
    readable: [join(homedir(), ".rustup"), join(homedir(), ".cargo", "bin")],
    writable: [join(root, "cache")],
    env: {
      CARGO_HOME: join(root, "cache", "cargo"),
      RUSTUP_HOME: join(homedir(), ".rustup"),
    },
    browser: false,
  },
});
d.daemon.store.subscribe((e) => {
  if (
    e.type === "usage.metered" ||
    e.type === "inbox.delivered" ||
    e.type === "agent.session"
  )
    return;
  log(`${e.type} ${JSON.stringify(e.data).slice(0, 400)}`);
});
d.daemon.createProgram(FIXTURE_SETTINGS);
const lead: Agent = {
  id: "ag_probe_lead",
  name: "probe-lead",
  role: "program-lead",
  project: null,
  supervisor: "owner",
  depth: 0,
  backend: "scripted",
  sessionId: null,
  url: null,
  model: "none",
  brief: "",
  goal: null,
  state: "idle",
  budget: FIXTURE_SETTINGS.budget,
  spent: 0,
  delegated: 0,
  createdAt: new Date().toISOString(),
};
d.daemon.store.append("owner", {
  type: "agent.spawned",
  data: { agent: lead },
});

const w1 = join(root, "agents", "w1");
const crate = (dir: string, buildRs?: string) => {
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(
    join(dir, "Cargo.toml"),
    `[package]\nname = "${dir.split("/").at(-1)}"\nversion = "0.1.0"\nedition = "2021"\n${buildRs !== undefined && buildRs !== "" ? 'build = "build.rs"\n' : ""}\n[workspace]\n`,
  );
  writeFileSync(
    join(dir, "src", "main.rs"),
    'fn main() { println!("hello"); }\n',
  );
  if (buildRs !== undefined && buildRs !== "")
    writeFileSync(join(dir, "build.rs"), buildRs);
};
console.log(
  await d.daemon.spawn(lead.id, {
    name: "w1",
    model: "haiku",
    budget: 1,
    brief: `You are w1; your supervisor is probe-lead. Two Rust crates are in your folder, ${join(w1, "quick")} and ${join(w1, "slow")}. Do exactly this, as three tool calls: (1) a Bash command \`cd ${join(w1, "quick")} && cargo build\`, waiting for it; (2) a Bash command \`cd ${join(w1, "slow")} && cargo build\` started as a background command (run_in_background), which takes about three minutes: do not wait for it or check on it; (3) send probe-lead one message saying "started". Then end your turn and wait.`,
    goal: "probe-lead has heard that both builds were started.",
  }),
);
crate(join(w1, "quick"));
crate(
  join(w1, "slow"),
  "fn main() { std::thread::sleep(std::time::Duration::from_secs(180)); }\n",
);

const said = () =>
  d.daemon.state.messages.some(
    (m) => m.from === "w1" && m.to.includes("probe-lead"),
  );
const w1State = () => agentByName(d.daemon.state, "w1")!.state;
const ready = await until(
  () =>
    said() &&
    w1State() === "idle" &&
    existsSync(join(w1, "quick", "target", "CACHEDIR.TAG")) &&
    existsSync(join(w1, "slow", "target", "CACHEDIR.TAG")),
  240_000,
);
log(
  `w1 ${w1State()}; quick/target ${existsSync(join(w1, "quick", "target"))}; slow/target ${existsSync(join(w1, "slow", "target"))}`,
);

let ok = false;
const results: Record<string, unknown> = { ready };
if (ready) {
  // Disk pressure for this run: a threshold above the volume's free space.
  const free = await freeBytes(w1);
  d.daemon.pressure = free + 100 * 2 ** 30;
  d.daemon.relief = 0;
  log(
    `pressure set at ${(d.daemon.pressure / 2 ** 30).toFixed(1)} GB, free ${(free / 2 ** 30).toFixed(1)} GB`,
  );
  const reclaimed = () =>
    d.daemon.store
      .events()
      .filter(
        (e): e is EventOf<"disk.reclaimed"> =>
          e.type === "disk.reclaimed" && !!e.data.idle,
      );
  await until(() => reclaimed().length > 0, 150_000);
  // Back to the volume's own threshold, so nothing more is taken.
  d.daemon.pressure = 0;
  const e = reclaimed()[0];
  const told = d.daemon.state.messages.find(
    (m) =>
      m.from === "platform" &&
      m.to.includes("w1") &&
      m.text.startsWith("The disk was nearly full"),
  );
  log(`told w1: ${told?.text ?? "(nothing)"}`);
  // The background build carries on, and finishes with its output whole.
  const binary = join(w1, "slow", "target", "debug", "slow");
  const built = await until(() => existsSync(binary), 240_000);
  Object.assign(results, {
    removed: e?.data.removed,
    inUse: e?.data.inUse,
    told: told?.text ?? null,
    quickTargetGone: !existsSync(join(w1, "quick", "target")),
    slowBuilt: built,
  });
  ok =
    !!e &&
    e.data.removed.some((r) => r.path === "quick/target") &&
    !e.data.removed.some((r) => r.path.startsWith("slow/")) &&
    e.data.inUse?.some((u) => u.path === "slow/target") === true &&
    !existsSync(join(w1, "quick", "target")) &&
    built &&
    !!told;
}
console.log(JSON.stringify(results, null, 2));
console.log(
  ok
    ? "PASS: an idle agent's build output was reclaimed under pressure, and the folder its background build was using was left, and the build finished"
    : "FAIL",
);

await d.daemon.stopAll("smoke finished");
const events = d.daemon.store.events();
await d.close();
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
rmSync(root, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
