# Design

How the prototype in `notebooks/prototype.md` is built. The measurements are in `notebooks/validation.md`.

The platform enforces the hard limits the owner sets for each managed program: depth, concurrency, budget, reserved calls and credentials. They are the program's settings, which the daemon holds outside every repository. The charter doesn't set them. Messaging goes through the `program` MCP server. Everything else is agent judgment, guided by the charter.

## Packages

| Package | Holds |
| :- | :- |
| `shared` | types and event types, used by the daemon and the UI |
| `daemon` | the store, the spawn gate, the session backends, the repository hooks' receiver, the owner API, the event stream |
| `mcp` | the `program` MCP server's tools, served by the daemon over HTTP, and the `program-mod` |
| `ui` | Astro 7, rendered on the server by the daemon |

Node 26 runs `.ts` directly and has `node:sqlite` built in (E4), so only the UI has a build step. Its build is a module the daemon imports and its static assets (see Owner access).

## Toolchain

The toolchain is the owner's standard, taken from vizmode as it stands there, so that the owner's projects read and check alike. `pnpm check` type checks each package, `pnpm lint` runs oxlint and then oxfmt's check, `pnpm format` formats, and `pnpm test` runs the scripted tests. Each fails on any finding.

- **TypeScript 7,** the native compiler, checks every package against its own tsconfig, which extends `tsconfig.base.json` and adds only its `lib` and `types`: Node's for the daemon, the MCP server and the fixtures, none for `shared`, which the browser also runs, Cloudflare's Workers types for the relay, and a web worker's for the UI's service worker. The UI is checked by `astro check`, which reaches the `.astro` files and runs on TypeScript 6, pinned in the UI's own devDependencies as vizmode's site does, because astro check drives the compiler through its JavaScript API, which TypeScript 7's package doesn't ship.
- **The compiler settings** keep `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` and `erasableSyntaxOnly`, and add:
  - `exactOptionalPropertyTypes`: an absent property and one present as `undefined` differ in JSON, in spreads and to `in`, so the code says which it means. Fields filled from parsed input say `?: T | undefined`; calls into other libraries' options spread a field in only when it has a value.
  - `noImplicitReturns`, `noImplicitOverride`, `noUnusedLocals`, and `allowUnreachableCode` and `allowUnusedLabels` off, so dead and half-finished code is an error rather than a warning nobody reads.
  - `rewriteRelativeImportExtensions` with `allowImportingTsExtensions`: imports name the `.ts` file Node runs.
  - Left off, as vizmode leaves them: `noUnusedParameters`, since a callback's parameters are its signature; `noPropertyAccessFromIndexSignature`, since the records read here are mostly parsed JSON where `x.field` reads better than `x["field"]`, `noUncheckedIndexedAccess` already makes either `T | undefined`, and the linter's `dot-notation` is set to allow it; and `noFallthroughCasesInSwitch`, which nothing here would trip today and which belongs in the shared base if the standard takes it up.
- **oxlint,** type-aware through `oxlint-tsgolint`, with the typescript and oxc plugins and vizmode's rules. The ones that shape the code most:
  - `no-explicit-any` and the `no-unsafe-*` family: a value of unknown shape is `unknown` and narrowed by a check, at the boundary where it enters (a tool result, a request body, a line of a transcript), never passed along untyped.
  - `strict-boolean-expressions`: a condition says what it tests. A string from outside keeps the empty string's meaning (`x !== undefined && x !== ""`); one that can't be empty is compared with `undefined` or `null`; a boolean that may be absent is compared with `true`.
  - `no-floating-promises` and `no-misused-promises`: a promise is awaited, or let go with `void` where not waiting is the point.
  - `consistent-type-imports` and `consistent-type-exports`, which `verbatimModuleSyntax` needs, since type-only imports are erased as written; `no-unnecessary-type-assertion`, `only-throw-error`, `prefer-promise-reject-errors` and `return-await` (only where it changes error handling).
  - `no-unused-vars` is off because the compiler's `noUnusedLocals` reports the same.
- **No suppressions.** There are no disable comments, no `any`, and no `as unknown as`; a cast that remains has a comment saying why the types can't know.
- **oxfmt,** with vizmode's settings: 80 columns, double quotes, semicolons, trailing commas. Program content the platform installs (`packages/daemon/install`) and fixture programs' repositories (`fixtures/**/program`) are left as they are, since they are what agents read, not code.
- **The program-mod** imports nothing, since it is copied into every program and loaded by Claude Code, which generates its full API types at load. It states the shapes it relies on and narrows what the host returns.
- **The service worker** is TypeScript (`packages/ui/src/service-worker/sw.ts`) and is served as `/sw.js` by a prerendered endpoint that strips its types with Node's `module.stripTypeScriptTypes`, so the daemon serves it from the build like any static asset.
- **The relay** is checked against `@cloudflare/workers-types`, as vizmode's Workers are, rather than against types wrangler generates, so checking it needs no generation step.
- **The daemon is checked twice:** by its own program, with Node's globals, and inside the fixtures', which includes the DOM lib because live runs evaluate code in browsers. Where the two disagree (a `WebSocket` that takes headers, a request body handed to `Readable.fromWeb`, `duplex` on a `RequestInit`), the daemon names Node's type, with a comment, so both programs check.
- **What remains cast,** each with its reason beside it: an event read back from SQLite (`store.ts`), written from a `ProgramEvent` but typed only by its columns; a git child's stdout chunks, Buffers that Node's iterator types as `any` (`githttp.ts`); the two Node globals above; the UI's dev-only mirror of a daemon's JSON (`ui/src/lib/remote.ts`); a polymorphic element in the UI's layout primitives (`Layout.tsx`); the event log read back over HTTP in one scripted test; and a thrown primitive boxed by `Object()` in the JavaScript capstone's reference runner.

## Following vizmode

vizmode is the reference for how the owner's projects are set up. What agent-programs took from it on December 12, what it left, and what is a larger change to make on its own:

- **Adopted:** the toolchain above; a `check` script in each package, which the root's `pnpm -r --no-bail check` runs; `lint` and `format` as vizmode names them; `.editorconfig`; `.gitignore` in commented groups, with secrets and agents' worktrees kept out; `allowBuilds` naming esbuild and workerd, which fetch their platform's binaries, and refusing every other install script; each package's manifest with vizmode's fields in its order (`version` 0.0.0, a one-line `description`, `license`); `astro.config.ts` in TypeScript; `LICENSE` (MIT, as vizmode) and `SECURITY.md`; the README's Security and License sections; a Conventions section in `CLAUDE.md`; and in tests, `void test(...)`, as vizmode writes them for `no-floating-promises`.
- **Kept, with reasons:**
  - `engines` (Node 26 or later): Node's own type stripping is what runs every package, and the field says so where pnpm checks it.
  - The `@ap/` scope: package names already match their folders, as vizmode's do; only the scope's spelling differs.
  - Preact for the UI's islands, where vizmode's site uses React on Radix: a framework is a design decision, and the UI's own design system (`notebooks/ui.md`) is built on Preact and plain CSS, as vizmode's is on plain CSS.
  - vizmode's Cloudflare-specific pieces, which have no counterpart here: the excluded `host-cf` package, `wrangler.deploy.jsonc`, `minimumReleaseAgeExclude` for one pinned package, and `.mcp.json` registering vizmode's own server.
- **Larger changes, each better made and reviewed on its own:**
  - *Tests beside their package.* vizmode keeps a package's tests in `packages/<package>/test/<module>.test.ts`, with a tsconfig of their own that the package's `check` runs. Here every scripted test is in `fixtures/scripted/`, named by milestone or feature, and reaches into packages by relative path (`../../packages/daemon/src/workspace.ts`). Recommended: move the tests of one module (`processes`, `reclaim`, `roles`, `webkit`, `program-plugin`, `views`) into its package's `test/`, keep the milestone flows (`m1`–`m4`, `lifecycle`, `delivery`), which cross packages, as end-to-end runs in `fixtures`, and import through the packages' exports, with subpaths added where a test needs one.
  - *A private temporary folder per test run.* vizmode runs its tests under `with-temp.ts`, which gives each run its own `TMPDIR` and removes it however the run ends. Here tests make and remove their own folders. Recommended, with the move above.
  - *CI.* vizmode's `ci.yml` runs build, check, lint and test on every push, with actions pinned to commits, read-only permissions and no secrets, and Dependabot keeps the actions current. Recommended here in the same form: the scripted tests call no model, so they can run on GitHub's runners as they run on this machine.
  - *Code style beyond what the tools check:* vizmode marks fields `readonly`, writes type-only imports as their own `import type` line, and opens each file with a `/** */` comment. Recommended for new code, and for existing code as it is next changed, not as a sweep.

## Types

```ts
type AgentId = string;                       // "ag_…"
type Principal = AgentId | 'owner';
type Role = 'program-lead' | 'project-lead' | 'worker';   // what the agent is to the platform; `worker` is any agent but the two leads
type AgentState = 'starting' | 'working' | 'idle' | 'stopped' | 'retired' | 'failed';   // idle: between turns, until a message starts the next

interface Agent {
  id: AgentId; name: string;                 // name is also its messaging name, unique in the program for good
  role: Role; roleName?: string;             // roleName: the role it works in, roles/<roleName>.md; absent before programs defined roles
  project: string | null;
  supervisor: AgentId | 'owner'; depth: number;
  backend: 'local' | 'lead' | 'cloud' | 'scripted'; sessionId: string | null; url: string | null;
  model: string; brief: string; goal: string | null; state: AgentState;
  budget: number; spent: number; delegated: number;   // notional USD, priced from the token usage the program-mod reports
}

interface Project { name: string; budget: number; purpose: string; createdBy: AgentId; approvedAt: string | null }   // approved by the owner, out of band
```

## Tools

| Tool | Does |
| :- | :- |
| `whoami` | name, role, project, supervisor, and peers and direct reports with their states. Not the whole program, which would grow without bound: anyone can be messaged by name, and found by asking. Also the program's colleagues: sessions outside it, such as the owner's that looks after the platform, which agents message by name and which message any agent (`Settings.colleagues`, `POST /api/messages`) |
| `spawn(name, brief, goal, role?, project?, model?, budget?, backend?)` | checks the hard limits and the role, and starts a direct report in `role` with its brief. Its `program-mod` then delivers the goal (E13, E22). Returns its name |
| `goal(name?, condition)` | sets a new goal for the caller or for a direct report. The recipient's `program-mod` delivers it (E13, E22) |
| `status(name?)` / `stop(name, moved_to?)` | a direct report's state and spend, or all of them, and for the program lead its projects and whether each is approved; stops one |
| `fund(name, amount)` | gives a direct report more of the caller's remaining budget |
| `retire(name, successor?)` | retires a direct report and reassigns its reports, to `successor` or to the caller |
| `send(to, text)` | sends a message to one or more agents by name, or to `owner`. The daemon queues it for each recipient and logs it |
| `log(after?, before?, since?, until?, agent?, types?, text?, limit?, last?, full?)` | reads the event log, filtered and paged, one event per line by its number, with agents' ids given as names. Metering and inbox deliveries only when `types` names them. SQLite filters the log (`Store.select`, with an index on type), since githost's ran past 170,000 events: a read there takes milliseconds to a third of a second, where parsing the whole log took six. Any agent may read all of it |
| `transcript(agent, session?, from?, to?, search?, full?)` | reads an agent's kept transcripts (Transcripts): with only `agent` its sessions, their sizes and spans; else a range of lines of one session, or the lines containing some text, numbered by line of the kept file so a finding can cite one. Files are streamed, since a session runs to hundreds of megabytes and the daemon serves every agent from one process. Any agent may read any agent's |
| `inbox` / `guide` / `meter(usage)` | for the `program-mod`, not for Claude: `inbox` returns and clears the caller's queued messages and goals, says whether its budget is spent, and gives its current goal. `guide` returns what the session adds to its system prompt (see Roles). `meter` records one model request's token usage |
| `project(name, budget)` | program lead only: creates a project with a budget from the program's remainder, as `spawn` creates an agent |

A project needs the owner's approval before its lead can start. Approval is out of band: the owner gives it through the owner API, never through an agent's tools or session, and may change the budget in doing so. Nothing about it passes through the program lead, so no agent can approve a project. How the owner and the program lead reach the decision is up to them.

Every agent works toward a goal: the condition it keeps working on until it holds. The platform holds each agent's goal. The `program-mod` delivers a new goal into the session as a message from whoever set it, and says the current goal again after each compaction, which may have summarized that message away. Subagents an agent starts get no goal (E43): they are told what their job needs by whoever starts them. An agent with nothing to do until a message arrives ends its turn, and the next message starts its next turn. Goals are not Claude Code's `/goal` (E10): its check sends a waiting agent back about ten times per wait, and no wording of the condition makes it reliably accept waiting (E16, E22). The owner sets the program lead's goal from the UI. Each lead gives its reports their goals. Steering means changing a goal.

Agents message each other with `send`. A child reports its result to its supervisor by message. Escalations carry each level's recommendation in the message text.

## The spawn gate

`spawn` checks four things, and nothing else:

- **Depth:** the program's limit, from its settings.
- **Concurrency:** the program's limits on local and cloud sessions, from its settings.
- **Budget:** the child's budget fits in what the caller has left to hand out: `budget − spent − delegated`.
- **New projects:** a project lead can be started only for a project the owner has approved. Its budget is the project's budget.

It also refuses a name already taken, and a role the program doesn't define (see Roles). Neither is a limit, but an agent started under either would be wrong without anyone knowing.

A refusal names the limit that was hit. The agent decides what to do next.

**Budget:**
- **Metering:** every agent's `program-mod` reads each model request's token usage from a `turn.step` hook and reports it to the daemon, local or cloud alike. For local agents the SDK's own cost, written to each session's `sdk.log`, is a cross-check, which the live smoke compares with the metered cost (E1).
- **At the limit:** the daemon stops a local agent at the end of the turn that reaches its budget, and tells its supervisor by message, from `platform`. It does the same when a session fails. Nothing else would tell the supervisor, and a lead waiting on that report's result would wait for good. A cloud session can't be stopped from the CLI, so there the `program-mod` stops it instead: once the daemon reports the budget spent, its `turn.step` hook answers without calling the model.
- **Reservation:** budgets reserve downward. An agent's `delegated` is the sum of its direct reports' budgets, and for the program lead also its projects' budgets; its own headroom is `budget − spent − delegated`. A project's budget is reserved from the program lead when the project is created, and its leads draw on the project. When an agent stops, its unspent allowance returns to its supervisor, or to its project for a project lead. When a report moves to a new supervisor, its reservation moves with it up to where the two chains meet. The event log's reducer in `shared` does this, so the daemon and the UI agree.
- A lead can give a report more budget from its own remainder with `fund`. The program lead can fund project leads from the program's remainder. The program's budget is the owner's setting, changed out of band through the owner API.
- The agent can edit its own copy of the mod, so the mod's metering and stop are a convenience, not a guarantee. The plan's usage windows still bound everything (E1).

**Concurrency:**
- Every live session holds a slot. An agent stays live so it can receive messages, until its supervisor stops it.
- Stopping a cloud agent frees its slot. Its session lingers idle at claude.ai until someone archives it, because the CLI can't stop a cloud session.

## Reserved calls

- **Starting a project:** the program lead creates it with `project`, and the owner approves it out of band. The gate then admits that project's lead.
- **API billing, raising limits, publishing:** already impossible for agents. No API key, no raised limit and no publishing credential ever reaches them.
- **Changing the charter:** goes to the owner like any reserved call.
- **The escalation path:** a request reaches the owner through the program lead, one message per level, each adding its recommendation.

## Session backends

```ts
interface SessionSpec { agent: Agent; brief: string; token: string | null; cwd: string; extraDirs: string[] }

interface SessionBackend {
  start(spec: SessionSpec): Promise<{ sessionId: string; url?: string }>;
  stop(agent: Agent): Promise<void>;
}
```

**Local:** an Agent SDK session named after its agent, loading the `program-mod`. The mod polls the `program` server's `inbox` tool through the session's own MCP connection, submits each message and goal into the session (E13), and says the current goal again after each compaction (E43). The session gets the mod through the SDK's `plugins` option. Each local session gets:
- **Working directory:** a clone of the program repository, so `CLAUDE.md`, the charter and the repository's `.claude/settings.json` apply. Clones of the deliverable repositories are added as extra directories.
- **System prompt:** the `program-mod` adds the agent's role and the platform's part (see Roles). The brief, which names the supervisor, is the session's first message.
- **MCP:** the `program` server over HTTP, with the agent's token (E3), under a strict MCP config, which keeps out every other server, the owner's claude.ai connectors included. A program that names connectors in its reach, as githost names VizMode, gets those alone: the daemon looks each up on the owner's account when it starts and adds it to every session's config as a `claudeai-proxy` server, which names the connector and carries no credential (E34). The lead's MCP config is the same.
- **Environment:** built from an allowlist, with Bash running in the SDK sandbox, so the owner's credentials stay out of reach (E6). A program can name agents that run outside it (`unsandboxed` in its reach), for work the sandbox stops, such as starting a browser; those reach whatever the owner's account does.

**Cloud:** `claude --model <m> --cloud "<brief>"`, run under expect from the agent's clone of the program repository, starts the session (E5, E8). It uploads the clone's committed state, and the daemon reads the session's id from its output. In the container, the repository's `SessionStart` hook runs `.claude/cloud.sh`, which loads the `program-mod` from the repository's marketplace (E14), asks the daemon who the session is, and points git at the daemon. The mod then delivers messages and goals as it does locally.
- **Reaching the daemon:** through the relay (E21), a Worker and one Durable Object per program channel at `https://<relay>/<channel>`. The daemon holds a WebSocket open to the channel with the relay's key, and every request arriving there runs against the agents' port. The repository's `.mcp.json` points the `program` server at the channel, and git reaches the bare repositories at `<channel>/git/<repo>.git`, served by `git http-backend`. The socket carries bodies in 192 KiB chunks within a 2 MiB window per body: the reader acks each chunk as it passes it on, and the sender waits once a window is unacknowledged, so a slow reader of a large pack slows the daemon instead of filling the Durable Object's memory (December 17: 24 MiB echoed through the live relay to a reader pausing at every MiB came back identical). The relay accepts the socket for hibernation, and answers the daemon's 20-second ping without waking, so an idle channel leaves memory. A caller waits 100 s, Cloudflare's own wait for an origin, on the daemon's answer or its next chunk or ack, then gets a 504 and the daemon's handler is cancelled (measured the same day: 504 at 100 s, the handler's signal aborted). The daemon keeps each exchange's `Request`: Node's follows the abort signal it's given only through a weak reference to its own controller, which the request holds, so a handler waiting on nothing rooted was collected with its request and never heard the abort until the exchange held it. That the idle object actually hibernates is Cloudflare's API's promise, not something measured here; the pongs in the traces came while a request held the object awake. The daemon counts a socket silent for 60 s as gone and dials again, since a half-open one never closes by itself.
- **Identity:** the session's own id, `${CLAUDE_CODE_REMOTE_SESSION_ID}`, sent as `X-Agent-Session` by `.mcp.json` and by git. The daemon matches it to the agent it started, on the part after the prefix (`cse_` inside, `session_` outside). The relay's key stays with the daemon, in `~/.agent-programs/relay.json`.
- **What the container holds:** no credential. Local agents and the lead use strict MCP config, so the repository's `.mcp.json` is the cloud's alone.
- **Stopping:** nothing on the owner's machine can end a cloud session. When the platform stops a cloud agent, git refuses its id, and its inbox tells its mod to answer in the model's place.
- **Clones:** the program repository is the session's working directory. The setup script clones the deliverables beside it, at `../<repo>`, and tells the agent where they are.

**Program lead:** a Claude Code background session with Remote Control (E15): `claude --bg --remote-control <name>`, with the agent's settings file, the program's MCP config, the `program-mod` through `--plugin-dir`, the deliverables' clones through `--add-dir`, and its brief as the prompt. The daemon needs no terminal: the owner reaches the lead over Remote Control or with `claude attach`. An Agent SDK session refuses Remote Control, so the lead can't share the local backend. Before the first start, the daemon accepts Claude Code's trust prompt for each of the lead's clones, under `expect`, because `--bg` refuses an untrusted folder. It reads the session's id from `claude --bg`'s output, since `--bg` ignores `--session-id`. On a restart, of the daemon or after Claude Code stopped the session, the daemon restarts it in place with `claude respawn`, which keeps its id and its Remote Control session, so the owner's link and thread carry on (E36). `respawn` starts it with the options Claude Code kept from its first start, so everything that changes between starts lives in files those options name: the settings file, the MCP config with the new token, and one folder holding the program's plugins, rebuilt each time. The daemon keeps the options it last started the session with beside them, in `launch.json`. When they differ, or Claude Code no longer has the session, it stops the session and resumes its conversation in a copy, which has a new link.

**Scripted:** fixture scripts in place of a model, through the same MCP server, gate and repositories.

## Processes

No agent can see a process once the command that started it has ended: Claude Code's sandbox shows a command only its own. A server left running, or a push hung on its remote, then holds ports, memory and CPU until something else ends it, and on one machine it slows every agent's work. So the daemon ends them, as part of the concurrency limit it already enforces.

- **Whose a process is.** Every minute the daemon reads the owner's processes with `ps`. An agent's are those whose environment carries its own `TMPDIR` or `CLAUDE_CODE_TMPDIR`, `agents/<name>/tmp`, which every session and command of the agent has. A command line that only mentions the folder doesn't count. macOS hides the environment of its own binaries (`sh`, `zsh`, `sleep`), so a shell is known by what it started (E25).
- **A live agent's.** A tree is held while walking up from it meets a Claude Code session. One that reaches launchd first has been left behind; after 30 minutes the daemon ends it whole, and tells the agent what it stopped and how to keep a server its own. An unmarked process at the top of such a tree counts only when it is a system binary, which explains the missing mark, and holds no session and not the daemon. Anything else, such as the terminal the daemon runs in, is someone else's.
- **A stopped, retired or failed agent's.** Every one, at the next sweep.
- **Ending one:** TERM, then KILL after five seconds.
- **Cloud agents'** run in their own containers and aren't swept.

## Accounts on a githost

An agent with an account on the program's githost is known there apart from the platform, and until December 23 nothing told the githost when an agent ended. githost.ai went on showing every ended agent as at work, with its issues and its roles, and an issue assigned to one could start a second copy of it there. So the account follows the agent (`Reach.githost.follow`, `Daemon.tellHome`):

- **Stopped or retired here, stopped there,** once the platform has kept its unpushed work. A stop there takes no role, token or assignment, and leaves the agents below at work. **Resumed here, started again there,** before its session starts, and only where the platform had stopped it.
- **Never retired there.** Retiring an account can't be undone, while `resume` here brings back a retired agent; and a githost hands what the account held to whoever made it, which for a program's agents is a person.
- **The githost never holds up a stop.** `agent.home` records what the githost is due to hear and then that it has heard it, so a githost that doesn't answer is asked again on each sweep, across restarts too. Calls about one agent go one at a time, so a slow stop can't land after a resume.
- **An agent that ended before any of this** is due too: on githost's program, 80 accounts were still on when this went live.
- **Tests:** `fixtures/scripted/lifecycle.test.ts`. Tried on githost.ai on December 23 with throwaway agents: a stopped lead was refused everything while the agent below it went on commenting; started again, it had its token, role and issue; and what had been addressed to it meanwhile started no session in the 40 seconds watched.

## Disk

An agent leaves its folder full when it ends: build output (Rust's `target/`, `node_modules/`), its temporary folder, and clones of the program and deliverable repositories. On githost, with dozens of agents on one laptop, the owner's side deleted these by hand six times, 2 to 17 GB each time, while free space kept falling under 15 GB. Once an agent has ended and nothing of its runs, all of that can be rebuilt or recovered, and only the platform knows reliably when that is. So the daemon reclaims it (`reclaim.ts`, `Daemon.reclaimDisk`), in the same minute's sweep that ends processes.

- **When.** An agent stopped, retired or failed, not a cloud agent, with no process in the sweep's reading, once a grace period has passed since it ended: six hours, so an agent stopped or failed and resumed the same day doesn't pay a rebuild; half an hour for a retired agent, which handed its work on; and half an hour for every agent while the program's volume has under 40 GB free, since a full disk stops every agent's builds. When an agent ended is read from the log. Each folder is reclaimed once per end; resumed and ended again, it is reclaimed again.
- **What goes:**
  - *Build output,* anywhere in the folder: folders git doesn't track that a tool rebuilds. `node_modules`, framework and test caches (`.next`, `.astro`, `.turbo`, `__pycache__`, `.pytest_cache`, `coverage` and the like), `target` beside a `Cargo.toml` or `pom.xml`, any folder carrying the standard `CACHEDIR.TAG` (Cargo writes one), a Python virtual environment, and `dist`, `build` or `out` when their repository ignores them. A folder holding anything tracked is never build output, whatever its name.
  - *Its temporary folder's contents,* `tmp/`, which only its own sessions and commands used.
  - *Its clones holding no work:* the ones the platform made, of the program repository and the deliverables, when once their build output is gone they have no uncommitted, untracked or ignored files, no commit the platform's bare repository lacks, no stash, no linked worktree and no merge or rebase in progress. A commit counts as on the remote when the bare repository has it under any ref, `refs/archive/` included, which keeps every tip a push rewound or deleted; a clone's own remote-tracking refs can be stale, and the bare repository can't be.
- **What stays:** a clone holding work stays whole apart from its build output, and the event names what work. So does `.session/`, anything else the agent left in its folder, and clones it made itself, which nothing would make again. Nothing outside the folder is touched: symlinks are never followed. The record refers to nothing inside an agent's folder: transcripts are kept in the program's folder (Transcripts).
- **Removing safely:** whatever goes is first renamed into `.reclaiming/` inside the agent's folder, then deleted, so a pass the daemon dies in leaves nothing half-deleted under its own name for a resumed session to mistake for a clone. Git runs read-only there, with no global config, hooks or filesystem monitor, which would run a command of the clone's choosing outside the sandbox.
- **Resuming:** a session starting for the agent waits for a pass over its folder to finish, and the pass stops at its next step once the agent is live. `Workspace.prepare` clones a missing repository, as on the agent's first start, and puts it back on the branches the old clone had, which the pass recorded in `.session/reclaimed/<repo>.json`: HEAD where it was and every local branch whose commit the fresh clone has. A session finds its transcript by its working directory's path, which is unchanged.
- **The record:** `disk.reclaimed` names each thing removed, by its path in the agent's folder and kind (`build`, `tmp`, `clone`), with the space du counted for it, the clones kept and why, and the volume's free space before and after. du's count overstates what deleting pnpm's `node_modules` frees: on APFS pnpm clones files from its store, and deleting a clone frees only what it doesn't share (E31). Rust's `target/` is the agent's own and frees in full. Free space before and after is the volume's own number, moved by every other agent's writes as well. The owner's activity list shows each as one sentence: what went, its size, and each clone kept with the work it holds. Nothing is recorded for a folder with nothing to take or keep.
- **The agents' part:** the platform's guide tells every agent that its folder is reclaimed a while after it ends, and that what it would want back belongs in a pushed commit.
- **Idle agents, under pressure** (`Daemon.reclaimIdle`). On the owner's machine nearly all the disk is the owner's own data, and free space fell to 13–14 GB four times in a day with most of what could go held by agents still live: idle agents' Rust `target/` folders, 0.6 to 5 GB each, about 27 GB across nine. The owner's side deleted them by hand, and twice broke a build an idle agent's gate or background command was running there. So when ended agents' folders leave the volume under 40 GB free, the daemon takes idle agents' build output too:
  - *What:* the same classification as for an ended agent, less what the agent's commands run from: `node_modules`, Python environments and `.tox` stay, since without them the next build fails instead of starting cold, while `node_modules/.cache` goes. Its `tmp/` is searched for build output, as test instances leave there, but nothing else in it is taken, since its session's own files are there. Never a working agent's, tracked files or anything else in its folder.
  - *How much:* the largest folders first, across all idle agents, until the volume has 10 GB more free than the threshold, so most agents keep warm builds. Under pressure that persists, a pass runs at most every ten minutes.
  - *In use:* just before each removal the daemon reads every process of the owner's with ps and lsof, and leaves the folder if any has a file open under it (cargo holds `target/debug/.cargo-lock` for a whole build; a test binary's executable counts), if any command line names it (rustc's `--out-dir`), or if any has its working directory in the repository the folder belongs to, where a gate script between steps is about to write to it without holding anything open (`usersOf`). Then it renames the folder into `.reclaiming/`, so a build starting a moment later makes a fresh one. Without a reading of processes, as in scripted runs, nothing is taken.
  - *Near full,* under 8 GB free, working agents' build output goes too, and so does what any live agent left at the top of its `tmp/` with nothing in it changed for three hours, when it takes 10 MB or more and holds no socket. On December 27 the pass took everything that old, and with it the sockets two idle sessions' sandboxes reached the outside through (E44). Of the 684 things it took from `tmp/` in three folders, 680 were under 10 MB, 80 MB together: taking them could break a session and freed next to nothing.
  - *The record:* `disk.reclaimed` with `idle: true`, what went, and in `inUse` what was left and which process was using it. The agent hears in one line what went, so its next build starting cold is no surprise.
- **Tests:** `fixtures/scripted/reclaim.test.ts`, on real folders and repositories, and `fixtures/scripted/processes.test.ts` for reading what uses a folder on this machine. Live, `fixtures/live/idle-reclaim-smoke.ts` (`fixtures/runs/idle-reclaim-smoke-2026-12-12T21-44-53/`): a Haiku worker, reaching Rust as githost's agents do, built one crate and started a second in a background command whose build script sleeps three minutes, then went idle. With the threshold raised above the volume's free space, the daemon's own minute sweep took the first crate's `target/`, left the second's as in use by cargo and its build script (both holding files open in it), and told the worker in one line. The background build then finished with its output whole. Without the in-use check, the scripted test sees the in-use folder taken first, as the largest.

## Roles

A role is the prompt a session works under: `roles/<role>.md` in the program repository, guidance and nothing more. A program rewrites the roles it inherits from the template and adds its own, such as a designer or a researcher. Only two mean anything to the platform, because the hierarchy and projects depend on them: the program lead and a project's lead. That is the agent's `role`; the role it works in is `roleName`.

- **Naming one:** `spawn` takes `role`, by default `project-lead` for a project's lead and `worker` for anyone else; the owner starts the program lead in `program-lead`. The role must have a file on the program repository's `main`, or the spawn is refused with the roles that are there and their descriptions. Starting the agent anyway would leave it working without the guidance it was meant to have, and nobody would know. A role reaches agents only from `main`, so a new one is named once the program lead has merged it.
- **Loading it:** every agent's `program-mod` calls `guide` each time the system prompt is composed, at the session's start and after each compaction, and adds the answer with a `prompt.compose` hook. The daemon reads it afresh from `main`, so a change to a role reaches every new session in it and every running one at its next compaction. The same mod does this for local agents, cloud agents and the program lead. The section sits after the cache boundary.
- **Recording what it got:** the daemon reads every part of a guide at one commit of `main`, and logs `prompt.composed` whenever a session is given something different from what it last had, and once at the start of every session: the commit, the agent-programs commit the platform's part came from (`+modified` when the guides differ from it in the working tree), and a digest of the whole text. So the log answers what an agent knew when it decided, which role and which charter, and `git show <commit>:roles/<role>.md` shows it again. Every compose fetches the guide, so the last `prompt.composed` before a moment is what the session had then. A move of `main` that changes nothing a session is given isn't recorded: `main` moves hundreds of times a day. A cloud session reads `CLAUDE.md` from its clone, not from the commit recorded.
- **What the session gets,** in order: the role file without its front matter; the platform's part, `packages/daemon/guides/platform.md`; a line naming the role and its file, with the roles a report can be started in and their descriptions for an agent above the depth limit; and, except for cloud sessions, which read it from their clone, the program's `CLAUDE.md` from `main`.
- **Front matter:** a role file may start with a one-line `description`. It describes the role to whoever chooses one, in a refused spawn and in the list of roles a lead is shown, and never reaches the session itself.
- **The platform's part** is what no program can change, so rewriting a role can't drop it: how the `program` tools, messages, goals and budgets work, the branch mechanics (`project/<project>`, `main` only moving forward, `refs/archive/`), the sandbox, the processes the platform ends and the disk it reclaims, and the browser and what its screenshots cost (E26). The template's roles leave these out and are all practice.
- **`whoami` and `status`** give each agent's role as the role it works in.
- **Programs from before roles:** a program whose `main` has no `roles/` was founded before programs defined their roles, as githost was. Its agents get the platform's guides they started with, `packages/daemon/guides/without-roles/`, exactly as before, with no platform part, since those guides carry the platform's facts themselves. `spawn` there accepts only `program-lead`, `project-lead` and `worker`. Should such a program commit a `roles/` to `main`, it takes up roles from then on.

## Repositories

- **Program repository:** branches are `main` and one per project, `project/<name>`. The project's agents commit to its branch as they work: it is the project's working record. Nobody announces a commit: the program lead pulls the project branches periodically and merges them into `main` when it chooses. Agents push and merge with plain git.
- **What a program repository starts as:** a copy of the template, `template/` (`foundProgram` in `packages/daemon/src/found.ts`): `START.md` for the lead's first hour, `roles/`, reference charters, inherited lessons, `STRUCTURES.md` and a `CLAUDE.md` that pulls in the charter. The platform adds the charter written from the owner's purpose, and what it installs from `packages/daemon/install/`: the `program-mod` as a plugin marketplace. Its `.claude/settings.json` enables the mod, denies Claude Code's own `SendMessage` and `ListAgents` so every message takes the one path, and has a `SessionStart` hook that adds the marketplace from the clone (E14). The hook acts only in cloud sessions, so local agents, which get the mod through the SDK, leave the owner's user settings alone. Everything else in the repository is the program's own.
- **The program's skills and plugins.** Every agent's session loads what the program keeps in its repository: skills, subagents and commands under `.claude/{skills,agents,commands}` as one plugin named `program`, and each whole plugin under `.claude/plugins/<name>/`, with its manifest, under its own name, so a plugin brought in from elsewhere keeps its skills' names. That is how a program, or its owner, gives every agent a plugin, and how the owner's own plugins reach agents that load nothing from the owner's Claude Code setup. Each is rebuilt at session start from what the agent's clone of the program repository commits at HEAD, so it reaches a project's agents once their branch has it. Only skills, subagents and commands come through, with markdown defanged, never hooks or servers, which would run outside the sandbox, and nothing a symlink points at.
- **Deliverable repositories:** one branch per project as well, but code is reviewed on its way in. Workers commit to proposal branches, `proposal/<agent>/<n>`, their project lead merges them into the project branch, and the program lead merges into `main`. Merges are reversible, so they never wait on the owner.
- **Locally:** every repository is a bare repo on disk. A post-receive hook reports each push and merge to the daemon.
- **In the cloud:** every repository has a private GitHub copy. The daemon pushes local changes to it and fetches cloud agents' branches back.

## Event log

The event log records what the platform does, and what the owner does. It is the record an eval reads first, so it holds the facts a later reader can't reconstruct: who typed each of the owner's acts, the owner's own conversation with the lead, and what each session was given.

- **Format:** every state change is one JSON line: `seq`, `ts`, `type`, `actor` and `data`, and `source` on the owner's acts.
- **What it records**, as the variants of `EventBody` in `shared`:
  - spawns, each with its brief and goal
  - goals set, stops, retirements and reassignments
  - agents' state changes
  - refusals at the gate, naming the limit
  - turns and spend
  - projects created and approved, and changes to the program's settings
  - pushes and merges, as refs and SHAs, reported by the repositories' hooks
  - messages sent with `send`: sender, recipients and text, their delivery, and whether the recipient's model saw them (`inbox.seen`, below)
  - `whoami` calls with the answer given
  - both sides of the owner's conversation with the lead: what the owner typed into its session, and what the lead wrote there (below)
  - the budgets each fund, pause, stop and resume left (below)
  - what each session was given as its role and the program's instructions, by commit (`prompt.composed`, under Roles)
  - where each session's transcript is kept (`transcript.kept`, below)
- **What it doesn't record:** transcripts and file contents. The platform keeps each session's transcript beside the log, and the repositories hold the files.
- **Why it's enough for oversight:** every decision that goes through the platform is in the log, with its stated reason: a spawn's brief, a goal, a merge's commit message. The reasoning behind decisions that never touch the platform is in the transcripts and the program repository.
- **Storage:** the daemon appends to SQLite and rebuilds its state by replaying the log.
- **Reading it:** the `log` and `transcript` tools run on a thread of their own (`reader.ts`), with a read-only connection to the log. A search goes through hundreds of megabytes, and the daemon's one thread also carries every agent's messages, pushes and fetches, so a search there held all of them up.
- **Watching it:** a tool that polls reads `/api/events?after=N`, or opens `daemon.db` read-only. `/api/state` is the whole program, 48 MB for githost's, and nobody else is answered while it's written.
- **Audit:** the log is the audit log.

### Who typed it

Every event the owner is the actor of carries `source`, how the act reached the platform, which says who typed it. The daemon records it from the channel; nobody declares it, so it is right whether or not a caller remembers to say. Before December 11 only `via` told them apart, optional, used inconsistently and arriving mid-run on githost, where about 110 messages sent as the owner mixed the owner's own, relays of the owner's and the owner's side's observations.

| `source.channel` | How it came | Who typed it |
| :- | :- | :- |
| `ui` | the owner's UI, in a browser | the owner |
| `session` | typed straight into the agent's session, over Remote Control or `claude attach` | the owner |
| `api` | the owner API, from a client that isn't a browser | a tool acting for the owner, such as the owner's own Claude Code session |
| `script` | code running the daemon in its own process | a harness or test script playing the owner, such as the battery |

- **Telling the UI from a tool:** a browser marks a page's own requests `Sec-Fetch-Site: same-origin`, a header no page script can set; `curl` and Node's `fetch` send none. A tool driving a browser into the UI would count as the UI; nothing on githost does.
- **Names:** `source.name` is what a tool or script calls itself, from `via`. A message from a tool or script also keeps `data.via`, now always set for them (`owner API` or `script` when unnamed), so what reads `via` to find the owner's own words, the UI among them, is right with no change.
- **What it can't say:** whether a tool's message relays the owner's words or is the tool's own observation. That is in its text and in the tool's own session, which an eval reads beside the log.
- **Steers and approvals too:** goals, approvals, settings and the lead's start and resumption carry `source` like messages, since a steer from the owner's side is not a steer from the owner.

### The owner's conversation with the lead

The owner types into the lead's session over Remote Control, and none of it passed through the platform: on December 11 that was 82 messages, 28 of them in one hour, against 21 the lead sent the owner through the platform in the whole run. The lead's transcript holds them, as user entries whose `origin.kind` is `human` or `bridge`, beside the lead's replies.

They are imported into the log rather than read in place. The log is where every other act of the owner's is, so an eval sees the owner's attention and steering in one place, and the UI's chat shows the whole conversation with no change. The lead's transcripts are hundreds of megabytes across a dozen sessions, each resumed session repeating what came before, so finding the owner's side in them is the platform's job once rather than every reader's.

- **The event:** `message.sent` from the owner to the agent, with `source.channel` `session` and `inSession`: the session, the entry's `uuid` and its time. The reducer files it in the state's messages at the time it was sent and queues nothing: the session has it.
- **What counts:** a prompt marked `human` or `bridge`: a user entry when it starts a turn, and a `queued_command` attachment when it enters a running turn (before December 12 these were missed: 54 of about 340 the owner had typed into githost's lead by then). Not the session's opening prompt (the brief the platform passed it, which the log has), not what the `program-mod` submits (marked as a plugin's), and not tool results, hook text or compaction summaries. Each entry is recorded once, by `uuid`, however many transcripts repeat it.
- **The lead's side** (December 12): each response of the program lead's model that has text is recorded as the lead's `message.sent` to the owner, with `inSession` at the response. The owner reads the lead's whole session over Remote Control, not only its answers to the owner's own turns, so all of its text is the conversation. On githost that is about 1,400 responses over four days, read once each however many resumed transcripts repeat them. Other agents' sessions have no reader, and their text stays in their transcripts.
- **Two clocks:** such a message reaches the log after it was sent, so `ts` is when the platform read it, and `sentAt` when it was sent by the session's clock: Claude Code's `sentAtMs` on a prompt, which can precede the entry by seconds, or the entry's own time. Readers order messages by `sentAt ?? ts`; the state and the UI do.
- **When:** the same pass that keeps transcripts reads what each gained, every 30 seconds and when the daemon stops. Any agent's session is read the same way; only the lead's takes typing today.

### Whether a message was seen

`inbox.delivered` says the session took an item in: the `program-mod` submitted it and it entered the running turn or started one (E23). It doesn't say the model read it: a turn can end, or a session stop, before the model is asked again. `inbox.seen` says that: the first model response written after the item's prompt in the transcript, which was made with it in context. A reader can then tell a message read and set aside (seen, no change in what followed) from one never seen (delivered, no `inbox.seen`).

- **Matching:** the transcript has the prompt's text, not the item's id. The owner's typed messages are matched by entry; the `program-mod`'s by the text it submitted, which ends with the message's or goal's own text, against the oldest item the session took in and hasn't been seen to respond to. The mod acknowledges an item when `prompt.submit` resolves, which can come after the model has answered it (17 s later in the live check of December 12), so a response read before its item's delivery waits for it, and the delivery settles it. `inbox.delivered`'s `ts` is when the acknowledgement arrived, not when the item entered the turn; the transcript's times are the truer ones.
- **A response** is an assistant entry with a request id on the main thread; Claude Code's own stand-ins (`<synthetic>`) and API errors aren't one.
- **What it is:** the session's record, read by the platform. A reader who doubts it opens the transcript at `inSession.uuid`.

### Budgets and activity

- **Budgets at each change:** `budget.funded`, `budget.exhausted`, `agent.stopped`, `agent.retired` and `agent.resumed` carry `budgets`, worked out by applying the event to a copy of the state: the agent's budget, spent, delegated and headroom; its supervisor's (absent for the program lead); and for a project lead, its project's budget and what no lead of it holds. So a stop's return of a project lead's remainder to its project, and a resumed lead's taking it up again, are in the record. `spent` is priced from usage the session's `program-mod` reports: reported, not witnessed.
- **Last acted:** each agent's `lastActed` is folded from the events it is the actor of, its model requests metered above all, and for what is read from its transcript, `sentAt`. It is in the state, `status` and the agent panel, so a supervisor can tell an agent that works without spending from one that has stopped.

### Transcripts

Claude Code files each session's transcript under its working directory in `~/.claude/projects`, and deletes transcripts older than its cleanup period, 30 days unless the owner's settings say otherwise, whenever any session on the machine starts. githost's first transcripts would go in early January. So the platform keeps them with the program (`transcripts.ts`).

- **Where:** `transcripts/<agent>/<sessionId>.jsonl` in the program's folder, with the session's own folder (its subagents' transcripts, saved tool results) beside it. Agent names are unique in a program for good. Sessions an agent ran in a worktree are filed under the worktree's folder, and are kept with the agent's others. The folder is outside every agent's sandbox, like the rest of the program's folder, so no agent reads another's transcript or writes to its own record.
- **How a reader finds one:** `transcript.kept` names each session's kept transcript once, by agent and session, with its path relative to the program's folder. `agent.session` events give every session an agent had, and a `TranscriptRef` in an event names an entry by `uuid`.
- **By hard link:** each file is kept as a second name for Claude Code's own, which costs no disk while Claude Code's copy exists, is current to the moment, and outlives Claude Code deleting its own. githost's transcripts are 1.8 GB, on a disk with 30 GB free. A file found under a kept name that isn't the same file was replaced; what was kept is set aside under a timestamped name, never lost. Where a link can't be made, as across volumes, the platform copies instead, appending what each transcript gained up to its last complete line.
- **For how long:** as long as the program's folder. Nothing is deleted or compressed.
- **Cloud sessions' transcripts** are at claude.ai, and the log has each session's link. They aren't kept.
- **The owner's view** of an agent's transcript reads Claude Code's file while it exists and the kept one after.

## Owner access

- The owner talks to the program lead in its session, over Remote Control or in the UI's program lead chat.
- The UI is an Astro app in server mode, and the daemon is its server. `pnpm build` produces `packages/ui/dist/server/entry.mjs`, which exports `render(request, locals)`, and `dist/client/`, the static assets. The owner's port serves the assets and calls `render` for every other request, in the daemon's own process, with `Astro.locals` holding the program as the daemon has it (an `OwnerSource`, in `shared`: its state, its log, the transcripts on this machine, the repositories) and who is asking. So each page is HTML rendered from the state the daemon enforces limits against, with no second server and no copy of the state in the browser. Islands hydrate only what is interactive and act through Astro actions, which run the owner API's operations on the server. Everything the pages read and do goes through one module, `packages/ui/src/server/program.ts`, so moving the UI onto a Worker (`notebooks/architecture.md`) means replacing that module and the adapter, not the pages. A page stays current by following `/live`, which says when the program changed, and morphing itself into the server's newer render. `notebooks/ui.md` ("A server-rendered app") has the structure and its reasons.
- The UI reads local agents' transcripts through the daemon, from the platform's kept copy once Claude Code's is gone. For a cloud agent it links to the session at claude.ai.
- The owner API runs on a separate local port. It is the only way to approve a project or change the program's settings, and the UI is its client. The owner's token lives in the daemon's memory and in `owner-token`, a file in the program's folder that only the owner can read and that no agent's sandbox or browser reaches. The token survives restarts, so a browser signed in once stays signed in; deleting the file revokes it, and the next start mints another. It reaches a browser through `pnpm ui`, which opens the UI with the token in the address's fragment, never sent to a server or logged, which the page keeps and strips from the address. The daemon also prints a one-time login link when it starts, which redirects into the same fragment.
- The token travels as an `Authorization` header, never a cookie, page loads included. A server-rendered page is requested by the browser's own navigation, which a page's script can't add a header to, so the UI's service worker does: it reads the token from the origin's Cache Storage and adds the header to every request the origin's pages make. A cookie would be simpler and was weighed again for this, and rejected again: a browser sends a host's cookies to every port on the host, so an agent's server on this machine that the owner opens would receive the owner's token. A service worker and its storage belong to one origin, port included. The daemon refuses any change whose `Origin` isn't its own.
- The UI is for a running program and reads only a live daemon. A replay server that served recorded event logs to the UI, and the read-only mode the UI grew for it, were removed on December 11: the owner never asked for them, and a running program's UI has no business showing recorded runs. To review the UI on real data, `fixtures/review-ui.ts` starts a daemon on a copy of a program's record with every agent an idle script.
- The subscription login is checked once when the daemon starts (E7).

## Cloud setup for development

Needed only for cloud agents.
- **The owner's one step:** the cloud environment's network must reach `workers.dev`. The owner set the default environment to Full (E19–E21).
- **Everything else is development work:**
  - Deploy the relay with wrangler (`pnpm --filter @ap/daemon relay:deploy`). It uses the wrangler login already on this machine.
  - Set its key with `wrangler secret put RELAY_KEY`, and write the same key and the relay's URL to `~/.agent-programs/relay.json`.
