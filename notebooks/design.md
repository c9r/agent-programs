# Design

How the prototype in `notebooks/prototype.md` is built. The measurements are in `notebooks/validation.md`.

The platform enforces the hard limits the owner sets for each managed program: depth, concurrency, budget, reserved calls and credentials. They are the program's settings, which the daemon holds outside every repository. The charter doesn't set them. Messaging goes through the `program` MCP server. Everything else is agent judgment, guided by the charter.

## Packages

| Package | Holds |
| :- | :- |
| `shared` | types and event types, used by the daemon and the UI |
| `daemon` | the store, the spawn gate, the session backends, the repository hooks' receiver, the owner API, the event stream |
| `mcp` | the `program` MCP server's tools, served by the daemon over HTTP, and the `program-mod` |
| `ui` | Astro 7 |

Node 26 runs `.ts` directly and has `node:sqlite` built in (E4), so only the UI has a build step.

## Types

```ts
type AgentId = string;                       // "ag_…"
type Principal = AgentId | 'owner';
type Role = 'program-lead' | 'project-lead' | 'worker';
type AgentState = 'starting' | 'working' | 'idle' | 'stopped' | 'retired' | 'failed';   // idle: between turns, until a message starts the next

interface Agent {
  id: AgentId; name: string;                 // name is also its messaging name, unique in the program for good
  role: Role; project: string | null;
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
| `whoami` | name, role, project, supervisor, and direct reports with their states |
| `spawn(name, brief, goal, project?, model?, budget?, backend?)` | checks the hard limits and starts a direct report with its brief. Its `program-mod` then delivers the goal (E13, E22). Returns its name |
| `goal(name?, condition)` | sets a new goal for the caller or for a direct report. The recipient's `program-mod` delivers it (E13, E22) |
| `status(name?)` / `stop(name)` | a direct report's state and spend, or all of them, and for the program lead its projects and whether each is approved; stops one |
| `fund(name, amount)` | gives a direct report more of the caller's remaining budget |
| `retire(name, successor?)` | retires a direct report and reassigns its reports, to `successor` or to the caller |
| `send(to, text)` | sends a message to one or more agents by name, or to `owner`. The daemon queues it for each recipient and logs it |
| `inbox` / `guide` / `meter(usage)` | for the `program-mod`, not for Claude: `inbox` returns and clears the caller's queued messages and goals, says whether its budget is spent, and gives its current goal. `guide` returns the caller's role guide. `meter` records one model request's token usage |
| `project(name, budget)` | program lead only: creates a project with a budget from the program's remainder, as `spawn` creates an agent |

A project needs the owner's approval before its lead can start. Approval is out of band: the owner gives it through the owner API, never through an agent's tools or session, and may change the budget in doing so. Nothing about it passes through the program lead, so no agent can approve a project. How the owner and the program lead reach the decision is up to them.

Every agent works toward a goal: the condition it keeps working on until it holds. The platform holds each agent's goal. The `program-mod` delivers a new goal into the session as a message from whoever set it, and puts the current goal in the context the session opens with and gets again after each compaction. An agent with nothing to do until a message arrives ends its turn, and the next message starts its next turn. Goals are not Claude Code's `/goal` (E10): its check sends a waiting agent back about ten times per wait, and no wording of the condition makes it reliably accept waiting (E16, E22). The owner sets the program lead's goal from the UI. Each lead gives its reports their goals. Steering means changing a goal.

Agents message each other with `send`. A child reports its result to its supervisor by message. Escalations carry each level's recommendation in the message text.

## The spawn gate

`spawn` checks four things, and nothing else:

- **Depth:** the program's limit, from its settings.
- **Concurrency:** the program's limits on local and cloud sessions, from its settings.
- **Budget:** the child's budget fits in what the caller has left to hand out: `budget − spent − delegated`.
- **New projects:** a project lead can be started only for a project the owner has approved. Its budget is the project's budget.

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

**Local:** an Agent SDK session named after its agent, loading the `program-mod`. The mod polls the `program` server's `inbox` tool through the session's own MCP connection, submits each message and goal into the session (E13), and adds the current goal to its context (E22). The session gets the mod through the SDK's `plugins` option. Each local session gets:
- **Working directory:** a clone of the program repository, so `CLAUDE.md`, the charter and the repository's `.claude/settings.json` apply. Clones of the deliverable repositories are added as extra directories.
- **System prompt:** the `program-mod` adds the role's guide (see Role guides). The brief, which names the supervisor, is the session's first message.
- **MCP:** the `program` server over HTTP, with the agent's token (E3).
- **Environment:** built from an allowlist, with Bash running in the SDK sandbox, so the owner's credentials stay out of reach (E6).

**Cloud:** `claude --model <m> --cloud "<brief>"`, run under expect from the agent's clone of the program repository, starts the session (E5, E8). It uploads the clone's committed state, and the daemon reads the session's id from its output. In the container, the repository's `SessionStart` hook runs `.claude/cloud.sh`, which loads the `program-mod` from the repository's marketplace (E14), asks the daemon who the session is, and points git at the daemon. The mod then delivers messages and goals as it does locally.
- **Reaching the daemon:** through the relay (E21), a Worker and one Durable Object per program channel at `https://<relay>/<channel>`. The daemon holds a WebSocket open to the channel with the relay's key, and every request arriving there runs against the agents' port. The repository's `.mcp.json` points the `program` server at the channel, and git reaches the bare repositories at `<channel>/git/<repo>.git`, served by `git http-backend`.
- **Identity:** the session's own id, `${CLAUDE_CODE_REMOTE_SESSION_ID}`, sent as `X-Agent-Session` by `.mcp.json` and by git. The daemon matches it to the agent it started, on the part after the prefix (`cse_` inside, `session_` outside). The relay's key stays with the daemon, in `~/.agent-programs/relay.json`.
- **What the container holds:** no credential. Local agents and the lead use strict MCP config, so the repository's `.mcp.json` is the cloud's alone.
- **Stopping:** nothing on the owner's machine can end a cloud session. When the platform stops a cloud agent, git refuses its id, and its inbox tells its mod to answer in the model's place.
- **Clones:** the program repository is the session's working directory. The setup script clones the deliverables beside it, at `../<repo>`, and tells the agent where they are.

**Program lead:** a Claude Code background session with Remote Control (E15): `claude --bg --remote-control <name>`, with the agent's settings file, the program's MCP config, the `program-mod` through `--plugin-dir`, the deliverables' clones through `--add-dir`, and its brief as the prompt. The daemon needs no terminal: the owner reaches the lead over Remote Control or with `claude attach`. An Agent SDK session refuses Remote Control, so the lead can't share the local backend. Before the first start, the daemon accepts Claude Code's trust prompt for each of the lead's clones, under `expect`, because `--bg` refuses an untrusted folder. It reads the session's id from `claude --bg`'s output, since `--bg` ignores `--session-id`.

**Scripted:** fixture scripts in place of a model, through the same MCP server, gate and repositories.

## Processes

No agent can see a process once the command that started it has ended: Claude Code's sandbox shows a command only its own. A server left running, or a push hung on its remote, then holds ports, memory and CPU until something else ends it, and on one machine it slows every agent's work. So the daemon ends them, as part of the concurrency limit it already enforces.

- **Whose a process is.** Every minute the daemon reads the owner's processes with `ps`. An agent's are those whose environment carries its own `TMPDIR` or `CLAUDE_CODE_TMPDIR`, `agents/<name>/tmp`, which every session and command of the agent has. A command line that only mentions the folder doesn't count. macOS hides the environment of its own binaries (`sh`, `zsh`, `sleep`), so a shell is known by what it started (E25).
- **A live agent's.** A tree is held while walking up from it meets a Claude Code session. One that reaches launchd first has been left behind; after 30 minutes the daemon ends it whole, and tells the agent what it stopped and how to keep a server its own. An unmarked process at the top of such a tree counts only when it is a system binary, which explains the missing mark, and holds no session and not the daemon. Anything else, such as the terminal the daemon runs in, is someone else's.
- **A stopped, retired or failed agent's.** Every one, at the next sweep.
- **Ending one:** TERM, then KILL after five seconds.
- **Cloud agents'** run in their own containers and aren't swept.

## Role guides

The daemon keeps one short guide per role, as Markdown: program lead, project lead and worker. Each is best practice from running programs: how a lead curates its branch and decides when to report, how it filters notifications, how it writes a message, how it decides instead of asking, how a program can use its repository. They are written the way Claude Code's own system prompt treats software work: practice that holds for almost any program, never specific to one kind of work and never a procedure to follow. They are guidance, not rules: nothing checks them, and a program's charter overrides them.

Every agent's `program-mod` reads its role's guide with `guide` and adds it to the system prompt with a `prompt.compose` hook, which can add, replace or drop any section of it. The same mod does this for local agents, cloud agents and the program lead. The section sits after the cache boundary, so agents of one role share their cached prefix up to it.

## Repositories

- **Program repository:** branches are `main` and one per project, `project/<name>`. The project's agents commit to its branch as they work: it is the project's working record. Nobody announces a commit: the program lead pulls the project branches periodically and merges them into `main` when it chooses. Agents push and merge with plain git.
- **What the platform puts in a program repository:** `CHARTER.md`, a `CLAUDE.md` that pulls it in, and the `program-mod` as a plugin marketplace. Its `.claude/settings.json` enables the mod, denies Claude Code's own `SendMessage` and `ListAgents` so every message takes the one path, and has a `SessionStart` hook that adds the marketplace from the clone (E14). The hook acts only in cloud sessions, so local agents, which get the mod through the SDK, leave the owner's user settings alone. Everything else in the repository is the program's own.
- **The program's skills and plugins.** Every agent's session loads what the program keeps in its repository: skills, subagents and commands under `.claude/{skills,agents,commands}` as one plugin named `program`, and each whole plugin under `.claude/plugins/<name>/`, with its manifest, under its own name, so a plugin brought in from elsewhere keeps its skills' names. That is how a program, or its owner, gives every agent a plugin, and how the owner's own plugins reach agents that load nothing from the owner's Claude Code setup. Each is rebuilt at session start from what the agent's clone of the program repository commits at HEAD, so it reaches a project's agents once their branch has it. Only skills, subagents and commands come through, with markdown defanged, never hooks or servers, which would run outside the sandbox, and nothing a symlink points at.
- **Deliverable repositories:** one branch per project as well, but code is reviewed on its way in. Workers commit to proposal branches, `proposal/<agent>/<n>`, their project lead merges them into the project branch, and the program lead merges into `main`. Merges are reversible, so they never wait on the owner.
- **Locally:** every repository is a bare repo on disk. A post-receive hook reports each push and merge to the daemon.
- **In the cloud:** every repository has a private GitHub copy. The daemon pushes local changes to it and fetches cloud agents' branches back.

## Event log

The event log records what the platform does, and nothing else.

- **Format:** every state change is one JSON line: `seq`, `ts`, `type`, `actor` and `data`.
- **What it records**, as the variants of `EventBody` in `shared`:
  - spawns, each with its brief and goal
  - goals set, stops, retirements and reassignments
  - agents' state changes
  - refusals at the gate, naming the limit
  - turns and spend
  - projects created and approved, and changes to the program's settings
  - pushes and merges, as refs and SHAs, reported by the repositories' hooks
  - messages sent with `send`: sender, recipients and text, and their delivery
  - `whoami` calls with the answer given
- **What it doesn't record:** transcripts and file contents. Each session's transcript is Claude Code's record of the session, and the repositories hold the files.
- **Why it's enough for oversight:** every decision that goes through the platform is in the log, with its stated reason: a spawn's brief, a goal, a merge's commit message. The reasoning behind decisions that never touch the platform is in the transcripts and the program repository.
- **Storage:** the daemon appends to SQLite and rebuilds its state by replaying the log.
- **Audit:** the log is the audit log.

## Owner access

- The owner talks to the program lead in its session, over Remote Control or in the UI's program lead chat.
- The UI reads local agents' transcripts through the daemon. For a cloud agent it links to the session at claude.ai.
- The owner API runs on a separate local port. It is the only way to approve a project or change the program's settings, and the UI is its client. The owner's token lives in the daemon's memory and in `owner-token`, a file in the program's folder that only the owner can read and that no agent's sandbox or browser reaches. The token survives restarts, so a browser signed in once stays signed in; deleting the file revokes it, and the next start mints another. It reaches a browser through `pnpm owner`, which opens the UI with the token in the address's fragment, never sent to a server or logged, which the page keeps and strips from the address. The daemon also prints a one-time login link when it starts.
- The UI is for a running program and reads only a live daemon. A replay server that served recorded event logs to the UI, and the read-only mode the UI grew for it, were removed on December 11: the owner never asked for them, and a running program's UI has no business showing recorded runs. To review the UI on real data, `fixtures/review-ui.ts` starts a daemon on a copy of a program's record with every agent an idle script.
- The subscription login is checked once when the daemon starts (E7).

## Cloud setup for development

Needed only for cloud agents.
- **The owner's one step:** the cloud environment's network must reach `workers.dev`. The owner set the default environment to Full (E19–E21).
- **Everything else is development work:**
  - Deploy the relay with wrangler (`pnpm --filter @ap/daemon relay:deploy`). It uses the wrangler login already on this machine.
  - Set its key with `wrangler secret put RELAY_KEY`, and write the same key and the relay's URL to `~/.agent-programs/relay.json`.
