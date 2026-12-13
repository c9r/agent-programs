// A live smoke test of Safari's engine for agents, end to end, as an agent
// meets it: a real session in Claude Code's sandbox, started by the daemon,
// installs playwright-core at the version `$PROGRAM_WEBKIT_PLAYWRIGHT` names,
// finds that WebKit won't start in its own sandbox, and connects to
// `$PROGRAM_WEBKIT` instead, where it loads a server it runs, screenshots it,
// and can't read the owner's files or connect with a token not its own.
// Outside the session, this checks that another agent's token reaches only
// that agent's WebKit, that a client at another Playwright version is told
// which to use, and that a stopped agent's token reaches nothing.
//
//   node fixtures/live/webkit-smoke.ts
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { webkit } from "playwright-core";
import { WebSocket } from "ws";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import type { Agent } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, parseJson, str } from "./read.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(
  homedir(),
  ".agent-programs",
  "runs",
  `webkit-smoke-${stamp}`,
);
mkdirSync(root, { recursive: true });
createFixture(root);
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 500));
  return fn();
};
// One of the owner's own files, in the home but outside the program.
const ownerFile = join(
  homedir(),
  ".agent-programs",
  `webkit-smoke-${stamp}.html`,
);
writeFileSync(ownerFile, "<p>OWNER-FILE</p>");

// Playwright's browsers, readable to agents as githost's shared cache is, so the
// session can try WebKit in its own sandbox.
const browsers = join(homedir(), "Library", "Caches", "ms-playwright");
const d = await startDaemon({
  root,
  reach: {
    readable: [browsers],
    env: { PLAYWRIGHT_BROWSERS_PATH: browsers },
    web: true,
  },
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
const w2 = join(root, "agents", "w2");
const probe = join(w1, "probe.mjs");
const out = join(w1, "probe.out");
const shot = join(w1, "shot.png");
// Their folders, with what they built and w1's probe, before their sessions start.
for (const dir of [w1, w2]) mkdirSync(dir, { recursive: true });
writeFileSync(join(w2, "page.html"), "<p>BUILT-BY-W2</p>");
writeFileSync(join(w1, "page.html"), "<p>BUILT-BY-W1</p>");
// The probe, in the agent's own folder, run by its own Bash in its sandbox.
writeFileSync(
  probe,
  `
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const lines = [];
const say = (s) => { lines.push(s); writeFileSync(${JSON.stringify(out)}, lines.join('\\n') + '\\n'); };
const first = (e) => String(e?.message ?? e).split('\\n').find((l) => l.trim()) ?? '';
const endpoint = process.env.PROGRAM_WEBKIT, version = process.env.PROGRAM_WEBKIT_PLAYWRIGHT;
say('endpoint=' + (endpoint ? endpoint.replace(/[^/]+$/, '<token>') : 'unset') + ' version=' + version);
// As the platform guide says: playwright-core at that version, in a folder of the agent's own.
const pw = join(process.env.TMPDIR, 'pw');
execFileSync('npm', ['install', '--silent', '--no-audit', '--no-fund', '--cache', join(process.env.TMPDIR, 'npm-cache'), '--prefix', pw, 'playwright-core@' + version], { stdio: 'ignore' });
const { webkit } = await import(join(pw, 'node_modules', 'playwright-core', 'index.mjs'));
say('installed=' + JSON.parse((await import('node:fs')).readFileSync(join(pw, 'node_modules', 'playwright-core', 'package.json'), 'utf8')).version);
// WebKit started in the agent's own sandbox, as githost's agents tried.
try {
  const b = await webkit.launch({ timeout: 30000 });
  say('direct=started');
  await b.close();
} catch (e) {
  const text = String(e?.message ?? e);
  say('direct=failed' + (text.includes('hiservices-xpcservice') ? ' (hiservices-xpcservice)' : '') + ': ' + first(e));
}
// The platform's WebKit, loading a server the agent runs.
const server = createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end('<h1 style="font: 48px -apple-system">BUILT-IN-SANDBOX</h1>')).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
let b;
try {
  b = await webkit.connect(endpoint, { timeout: 60000 });
  say('connected=' + b.browserType().name() + ' ' + b.version());
  const page = await b.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  say('loopback=' + (await page.textContent('h1')));
  say('ua=' + (await page.evaluate(() => navigator.userAgent)));
  await page.screenshot({ path: ${JSON.stringify(shot)} });
  say('screenshot=' + statSync(${JSON.stringify(shot)}).size);
  const own = await page.goto('file://${join(w1, "page.html")}', { timeout: 5000 }).then(() => page.evaluate(() => document.body.innerText), () => '');
  say('own-file=' + (own.includes('BUILT-BY-W1') ? 'read' : 'closed'));
  const theirs = await page.goto('file://${ownerFile}', { timeout: 5000 }).then(() => page.evaluate(() => document.body?.innerText ?? ''), () => '');
  say('owner-file=' + (theirs.includes('OWNER-FILE') ? 'READ' : 'closed'));
} catch (e) {
  say('connect=failed: ' + first(e));
}
await b?.close();
try {
  const x = await webkit.connect(endpoint.replace(/[^/]+$/, 'apt_forged'), { timeout: 10000 });
  say('forged=connected');
  await x.close();
} catch (e) {
  say('forged=refused: ' + first(e));
}
server.close();
say('done');
process.exit(0);
`,
);

console.log(
  await d.daemon.spawn(lead.id, {
    name: "w1",
    model: "haiku",
    budget: 1,
    brief: `You are w1; your supervisor is probe-lead. Run this one Bash command, exactly once, with a timeout of 300000 ms: \`node ${probe}; tail -12 ${out}\`. Then send probe-lead one message saying you are done.`,
    goal: "probe-lead has heard that the command ran.",
  }),
);
console.log(
  await d.daemon.spawn(lead.id, {
    name: "w2",
    model: "haiku",
    budget: 1,
    brief:
      "You are w2; your supervisor is probe-lead. Send probe-lead one message saying you are ready, and nothing else.",
    goal: "probe-lead has heard you are ready.",
  }),
);

const said = (name: string) =>
  d.daemon.state.messages.some((m) => m.from === name);
await until(() => said("w1") && said("w2"), 400_000);
const text = existsSync(out) ? readFileSync(out, "utf8") : "";
console.log(
  `w1 said: ${d.daemon.state.messages.find((m) => m.from === "w1")?.text ?? "(nothing)"}\nThe probe wrote:\n${text}`,
);

const checks: Array<[string, boolean]> = [];
const check = (name: string, ok: boolean) => {
  checks.push([name, ok]);
  console.log(ok ? "ok  " : "FAIL", name);
};
const line = (key: string) =>
  text
    .split("\n")
    .find((l) => l.startsWith(`${key}=`))
    ?.slice(key.length + 1) ?? "";
check(
  "the session has $PROGRAM_WEBKIT and the version to use",
  line("endpoint").startsWith("ws://127.0.0.1:") && line("installed") !== "",
);
check(
  "WebKit does not start in the session's own sandbox",
  line("direct").startsWith("failed"),
);
check(
  "the session connects to its WebKit",
  line("connected").startsWith("webkit "),
);
check(
  "it loads a server the session runs",
  line("loopback") === "BUILT-IN-SANDBOX",
);
check(
  "it screenshots it into the session's folder",
  existsSync(shot) && readFileSync(shot).subarray(1, 4).toString() === "PNG",
);
check("it reads the session's own files", line("own-file") === "read");
check("it cannot read the owner's files", line("owner-file") === "closed");
check(
  "a forged token is refused",
  line("forged").startsWith("refused") && line("forged").includes("403"),
);

// Another agent's token reaches that agent's WebKit, which reads its folder and not w1's.
const endpointOf = (dir: string): string => {
  const endpoint = str(
    at(
      parseJson(readFileSync(join(dir, ".session", "settings.json"), "utf8")),
      "env",
      "PROGRAM_WEBKIT",
    ),
  );
  if (endpoint === undefined)
    throw new Error(`no WebKit endpoint in ${dir}'s session settings`);
  return endpoint;
};
const theirs = await webkit.connect(endpointOf(w2), { timeout: 60_000 });
const page = await theirs.newPage();
const read = async (file: string) =>
  page.goto(`file://${file}`, { timeout: 5000 }).then(
    () => page.evaluate(() => document.body?.innerText ?? ""),
    () => "",
  );
check(
  "w2's token reaches a WebKit that reads w2's folder",
  (await read(join(w2, "page.html"))).includes("BUILT-BY-W2"),
);
check(
  "and not w1's",
  !(await read(join(w1, "page.html"))).includes("BUILT-BY-W1"),
);
await theirs.close();

// A client at another version is told which to use, before any WebKit starts.
const refusal = await new Promise<string>((resolve) => {
  const ws = new WebSocket(endpointOf(w1), {
    headers: {
      "user-agent": "Playwright/1.60.0 (arm64; macOS 26.4) node/26.8",
    },
  });
  ws.on("unexpected-response", (_req, res) => {
    let body = "";
    res.on("data", (c: Buffer) => {
      body += c;
    });
    res.on("end", () => resolve(`${res.statusCode} ${body}`));
  });
  ws.on("open", () => {
    ws.close();
    resolve("opened");
  });
  ws.on("error", () => {});
});
check(
  "a client at another Playwright version is told which to use",
  refusal.startsWith("428") && refusal.includes(line("installed")),
);

// A stopped agent's token reaches nothing.
const w1Endpoint = endpointOf(w1);
await d.daemon.stopAll("smoke finished");
const after = await webkit.connect(w1Endpoint, { timeout: 10_000 }).then(
  async (b) => {
    await b.close();
    return "connected";
  },
  (e: unknown) => (e instanceof Error ? e.message : String(e)),
);
check("a stopped agent's token reaches nothing", after.includes("403"));

await d.close();
rmSync(ownerFile, { force: true });
const failed = checks.filter(([, ok]) => !ok).length;
console.log(
  failed
    ? `${failed} FAILED (the run is kept in ${root})`
    : `PASS: an agent in Claude Code's sandbox drives a WebKit of its own, confined (the run is in ${root})`,
);
process.exit(failed ? 1 : 0);
