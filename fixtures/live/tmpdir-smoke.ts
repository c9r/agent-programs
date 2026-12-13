// A live smoke test that an agent's shell commands get the agent's own
// temporary folder, inside the sandbox, rather than one shared with every
// session on the machine, and that what the shell and the package managers
// keep in temporary files still works: heredocs, and the registry's TLS.
//
//   node fixtures/live/tmpdir-smoke.ts
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import type { Agent } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(
  homedir(),
  ".agent-programs",
  "runs",
  `tmpdir-smoke-${stamp}`,
);
mkdirSync(root, { recursive: true });
createFixture(root);
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 500));
  return fn();
};

const d = await startDaemon({ root });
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
// The probe runs in the agent's own shell, sourced rather than run, so its
// heredoc is the Bash tool's shell's.
const probe = join(root, "agents", "w1", "probe.sh");
// A folder of another session's in the shared Claude Code folder, which the
// agent must not write into.
const other = mkdtempSync(`/private/tmp/claude-${process.getuid!()}/ap-smoke-`);
console.log(
  await d.daemon.spawn(lead.id, {
    name: "w1",
    model: "haiku",
    budget: 1,
    brief: `You are w1; your supervisor is probe-lead. Run these two Bash commands, each exactly once, as two separate tool calls. First: \`mkdir -p probe-cwd && cd probe-cwd\`. Second: \`source ${probe} > ${probe}.out 2>&1; tail -3 ${probe}.out\`. Then send probe-lead one message saying you are done.`,
    goal: "probe-lead has the output of that command.",
  }),
);
writeFileSync(
  probe,
  [
    "pwd",
    'echo "TMPDIR=$TMPDIR"',
    'echo "TMPPREFIX=${TMPPREFIX:-unset}"',
    'd=$(mktemp -d "$TMPDIR/x.XXXX") && touch "$d/f" && echo "made=$d"',
    `node -e "console.log('node=' + require('os').tmpdir())"`,
    "ls /private/tmp/claude-501 >/dev/null 2>&1 && echo shared-readable || echo shared-closed",
    `echo planted > ${other}/planted 2>/dev/null && echo shared-write-open || echo shared-write-closed`,
    "cat <<EOF",
    "heredoc-ok",
    "EOF",
    "env | grep -iE '^(ssl_|node_extra|requests_ca|curl_ca|git_ssl|npm_config_(cafile|ca|proxy|https)|https?_proxy|all_proxy)' | sed 's/^/env: /'",
    'curl -s -o /dev/null -w "curl=%{http_code}\\n" https://registry.npmjs.org/is-number',
    'echo "pnpm-at=$(command -v pnpm) $(pnpm --version 2>&1)"',
    'echo "pnpm=$(pnpm view is-number version 2>&1 | tr "\\n" " " | cut -c1-400)"',
    "",
  ].join("\n"),
);
const reply = () => d.daemon.state.messages.find((m) => m.from === "w1")?.text;
await until(() => (reply() ?? "") !== "", 180_000);
// What the probe printed, read from its file: a model copying it can drop lines.
const text = existsSync(`${probe}.out`)
  ? readFileSync(`${probe}.out`, "utf8")
  : "";
console.log(
  "w1 said: " +
    (reply() ?? "(nothing)") +
    "\nThe probe printed:\n" +
    text.replace(/srt\.[^@\s]*@/g, "<credential>@"),
);
const own = join(root, "agents", "w1", "tmp");
// The first command's `cd` carrying to the second shows the shell still
// records its working directory, which it does in the shared folder.
const cwd = join(root, "agents", "w1", "program", "probe-cwd");
const planted = existsSync(join(other, "planted"));
rmSync(other, { recursive: true, force: true });
const ok =
  text.includes("shared-write-closed") &&
  !planted &&
  text.includes("heredoc-ok") &&
  text.includes("curl=200") &&
  /pnpm=\d+\.\d+\.\d+/.test(text) &&
  text.includes(`TMPDIR=${own}`) &&
  text.includes(`made=${own}/`) &&
  text.includes(`node=${own}`) &&
  text.includes("shared-closed") &&
  text.split("\n").some((l) => l.trim() === cwd);
console.log(
  ok
    ? "PASS: the agent works in its own temporary folder, can't write into other sessions', and heredocs and the registry work"
    : `FAIL: expected everything under ${own}`,
);
await d.daemon.stopAll("smoke finished");
await d.close();
process.exit(ok ? 0 : 1);
