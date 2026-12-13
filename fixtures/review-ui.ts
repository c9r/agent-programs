// Serves the owner's UI on a copy of a real program's record, for reviewing
// the UI on real data. A daemon starts on the copy with every agent played by a
// script that does nothing, so the agents that were live resume and go idle and
// no Claude session can start. The original is only read: its event log
// through a read-only SQLite backup, its repositories copied, and its agents'
// transcripts reached through links in a home folder of the copy's own.
//
//   node fixtures/review-ui.ts --from ~/.agent-programs/<program>/runs/<run> [--port 7741]
//
// The copy's log gains what any restart writes: each resumed agent is told the
// platform restarted, and on a large program an agent whose start waits behind
// another's clone of the repositories can time out and show as failed. Read
// the newest messages and states with that in mind.
//
// It prints the owner UI's address and token, and deletes the copy when it
// stops. A browser signs in with the token as `Authorization: Bearer <token>`,
// or with the login link it prints. Nothing here should send to an agent: the
// scripts read no messages, but the copy's log records whatever is sent.
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync, backup } from "node:sqlite";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    from: { type: "string" },
    port: { type: "string", default: "0" },
  },
});
if (values.from === undefined || values.from === "")
  throw new Error("usage: review-ui.ts --from <program root> [--port N]");
const from = realpathSync(values.from);
if (!existsSync(join(from, "daemon.db")))
  throw new Error(`${from} holds no daemon.db`);

const into = realpathSync(mkdtempSync(join(tmpdir(), "ap-review-")));
const stop = () => rmSync(into, { recursive: true, force: true });
const mangle = (path: string) => path.replace(/[^A-Za-z0-9]/g, "-");

// The record, read-only: a backup taken through a read-only connection is a
// consistent snapshot even while the original's daemon writes.
const source = new DatabaseSync(join(from, "daemon.db"), { readOnly: true });
await backup(source, join(into, "daemon.db"));
source.close();
if (existsSync(join(from, "repos")))
  cpSync(join(from, "repos"), join(into, "repos"), { recursive: true });

// The daemon finds an agent's transcript under ~/.claude/projects, by the
// path of the agent's folder. The copy's folders have other paths, so it gets
// a home of its own whose projects link to the original transcripts, under
// each session's id and under the id the agent's idle script will have.
const { Store, startDaemon } = await import("../packages/daemon/src/index.ts");
const realProjects = join(homedir(), ".claude", "projects");
const home = join(into, "home");
const store = new Store(join(into, "daemon.db"));
for (const a of Object.values(store.state.agents)) {
  if (a.sessionId === null || a.sessionId === "") continue;
  const prefix = mangle(join(from, "agents", a.name, "program"));
  const dir = existsSync(realProjects)
    ? readdirSync(realProjects)
        .filter((d) => d.startsWith(prefix))
        .sort((x, y) => x.length - y.length)
    : [];
  const file = dir
    .map((d) => join(realProjects, d, `${a.sessionId}.jsonl`))
    .find((f) => existsSync(f));
  if (file === undefined) continue;
  const linked = join(
    home,
    ".claude",
    "projects",
    mangle(join(into, "agents", a.name, "program")),
  );
  mkdirSync(linked, { recursive: true });
  for (const id of new Set([a.sessionId, `scripted-${a.id}`]))
    symlinkSync(file, join(linked, `${id}.jsonl`));
}
store.close();
process.env.HOME = home;

// Every agent is played by a script that returns at once: the scripted
// backend is the only one this daemon has, so nothing can start a model.
const d = await startDaemon({
  root: into,
  ownerPort: Number(values.port),
  scripts: () => async () => {},
  claude: "/usr/bin/false",
  relay: null,
  remoteControl: false,
  reach: { browser: false, web: false },
});
console.log(`copy of ${from} at ${into}`);
console.log(`owner UI: ${d.ownerUrl}`);
console.log(`login: ${d.loginUrl()}`);
console.log(`token: ${d.ownerToken}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void d.close().finally(() => {
      stop();
      process.exit(0);
    });
  });
}
