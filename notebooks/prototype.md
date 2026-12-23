# Prototype: agent-programs

*December 8, 2026. The plan for the proof of concept, updated with what validation found.*

The concept is in `notebooks/concept.md`, and the success criteria are in `CHARTER.md`. Each managed program's reserved calls are in its own charter. Its hard limits are platform settings the owner makes, held by the daemon. This notebook covers how the prototype implements the concept. Experiment details are in `notebooks/validation.md`.

A **daemon** stands in for the platform. The **`program` MCP server** is every agent's interface to it. The **UI** shows the experience.

The prototype runs two ways:

- **Locally:** every agent is a Claude Code session on the owner's machine, using the owner's Claude subscription login.
- **In the cloud:** some or all agents are Claude Code cloud sessions, without an account-wide credential ever entering a container.

## What the daemon does, and doesn't

The daemon enforces the hard limits, and nothing else:

- **Depth, concurrency and budget,** checked at the spawn gate
- **Reserved calls,** which only the owner decides. A project lead can be started only for a project the owner has approved, out of band, through the daemon's owner API. The other reserved calls are already enforced by the limits and the credentials
- **Credentials:** the daemon holds the only real one, and agents get scoped program-only access

Everything else is agent judgment. The daemon doesn't cap message length, refuse models, move escalations up on a timer, remind agents to report or gate usage beyond the budget. The only tool limited to one role is `project`, which creates what the owner approves. Conventions live in the charter and the roles as guidance.

It also keeps state:

- **Org chart:** who started whom, which gives each agent's supervisor and direct reports, plus reassignment when a lead retires.
- **Event log:** everything the platform does, from spawns and merges to the messages it carries, stored as one JSON line per event. It is the audit log.

The subscription login is checked once, when the daemon starts.

## Architecture

Everything is TypeScript, in a pnpm monorepo:

| Package | Role |
| :- | :- |
| `shared` | Types shared by every package |
| `daemon` | The platform stand-in. Hono and SQLite, with an event stream over server-sent events |
| `mcp` | The `program` MCP server every agent mounts, served over HTTP, and the `program-mod`, the platform's half inside each session |
| `ui` | Astro 7 |

### The `program` MCP server

Every agent, local or cloud, mounts the same HTTP MCP server. A local agent is identified by a per-agent token, and a cloud agent by its session id.

| Tool | Does |
| :- | :- |
| `whoami` | Returns your supervisor and direct reports |
| `spawn(name, brief, goal, role?, ...)` | Checks the hard limits and starts a direct report in a role the program defines, working toward its goal. Its name is its handle |
| `goal(name?, condition)` | Sets a new goal for the caller or a direct report |
| `status` / `stop` | A direct report's state and spend; stops one, naming where it carries on if it moved, which whoever writes to it is then told |
| `fund(name, amount)` | Gives a direct report more of the caller's budget |
| `retire(name, successor?)` | Retires a direct report and reassigns its reports |
| `send(to, text)` | Sends a message to one or more agents by name |
| `project(name, budget)` | The program lead creates a project, as `spawn` creates an agent. The owner approves it out of band |
| `log` / `transcript` | Read the program's event log, and any agent's session transcript by line. Everyone may read all of the record |

The server also has tools only the `program-mod` calls: one for the agent's inbox, one for its role and the platform's part of its prompt, and one for reporting its usage.

### Messaging

Agents message each other through the `program` MCP server's `send` tool. Any agent can message any other, local or cloud. Reports, escalations, merge requests and notifications are all messages. One path serves every agent, wherever it runs: Claude Code's own messaging can't carry a cloud agent's reports to a local supervisor (E9), and it reaches cloud sessions only from a local session connected to Remote Control. The daemon queues each message, and the `program-mod` delivers it.

The `program-mod` is a Claude Code mod that every agent's session runs, local or cloud: the platform's half inside the session. It adds the agent's role and the platform's part to its system prompt, reports its usage, and delivers its messages and goals. Every few seconds the mod reads the agent's inbox from the `program` server over the session's own MCP connection, and submits each message into the session, where it starts a turn if the session is idle. The message is labeled as the plugin's, not the owner's (E13). Goals arrive the same way, as messages, and the mod keeps the current one in the session's context. Local agents load it through the Agent SDK's `plugins` option. The program repository ships it as a plugin marketplace that its `.claude/settings.json` enables, and a `SessionStart` hook adds that marketplace from the clone, so every cloud agent runs it too (E14).

Agents' sessions deny Claude Code's own `SendMessage` and `ListAgents`, so every message takes the one path.

### Orientation

An agent's brief names its supervisor and gives it a goal, which it works toward until the goal holds. The owner sets the program lead's goal, and each lead sets its reports' goals. `whoami` answers everything else about an agent's place in the org chart. Each program's charter sits at the root of its program repository as `CHARTER.md`, and `CLAUDE.md` pulls it in with `@CHARTER.md`. Nothing about the org chart is injected into an agent's context. Each agent's system prompt also gets its role, `roles/<role>.md` from the program repository's `main`, and the platform's own part. A program's repository starts as a copy of the template, which ships the roles `program-lead`, `project-lead` and `worker`. The program rewrites them and adds its own, and a lead names one when it starts an agent. The platform's part says what no program can change, how its tools, branches and browser work, so rewriting a role can't drop it. The charter overrides the roles.

### Session backends

`spawn` hides two backends behind one interface. A single program can mix them, such as a local program lead with cloud workers.

**Local**

- The daemon runs sessions through the TypeScript Agent SDK, which uses the owner's subscription login, not API billing.
- Each session is named after its agent. An agent stays live, and holds a concurrency slot, until its supervisor stops it.

**Cloud**

- The daemon starts a session with `claude --cloud "<brief>"`. That command needs an interactive terminal, so the daemon runs it under a pseudo-terminal. To choose the model, `--model` must come before `--cloud`.
- A cloud agent reaches the daemon's tools, `send` included, through the MCP server.
- A cloud container knows its own session id from `CLAUDE_CODE_REMOTE_SESSION_ID`.
- The default network blocks unknown hosts, so the environment's network must reach the relay, a Worker on `workers.dev` that the daemon connects out to (E19–E21). The relay carries the MCP server and git, and holds no credential an agent uses: only the key that lets the daemon take a channel.
- The daemon identifies each cloud agent by its session id, which the container sends as a header. That id is an assertion, not a proof: a signed session token, `CLAUDE_CODE_SESSION_ACCESS_TOKEN`, exists only in self-hosted environments, which require a Team or Enterprise plan. It works as a bearer capability instead: unguessable, known only to the owner's account and the daemon while the agent runs, scoped to one agent of one program, and dead once the daemon stops that agent. A run's event log, kept in `fixtures/runs/` once its agents are stopped, records their ids, which grant nothing by then.
- Claude Code doesn't report a cloud session's usage to the daemon (E5). The agent's `program-mod` reports it instead, from every model request.

### Projects

The project level is Claude Code's Projects. They can't be created or driven programmatically: only their user creates them, in claude.ai/code, the desktop app or the mobile app. So in the prototype, a project lead is a session the daemon starts, standing in for a project's coordinator, and its workers stand in for the project's threads. What a project lead can do beyond a coordinator, such as `spawn` within enforced limits and `whoami`, is what the program asks the platform to add to Projects.

## Repositories

**Each managed program's program repository is not its deliverable, and stays that way.** It holds whatever the program uses to organize and carry out its work: plans, status, findings, skills, tools, scripts, anything. The deliverable lives in its own repositories, referred to by SHA, and agents clone those separately. The deliverable never goes in the program repository, even when that would simplify access.

The program repository is plain git:

- Branches are `main` and one per project, `project/<name>`. The project's agents commit to its branch as they work.
- Nobody announces a commit or asks for a merge: the program lead pulls the project branches periodically and merges them into `main` when it chooses. There's no dependency on GitHub pull requests.
- Locally, the program repository is a bare repo on disk. In the cloud, it's a GitHub repo.
- When a lead merges, it messages the merge SHA to whoever is affected below it.

The deliverable repositories have a branch per project too, but code is reviewed on its way in: workers commit to proposal branches, their project lead merges them into the project branch, and the program lead merges into `main`. Merges are reversible, so they never wait on the owner.

## Talking to the program lead

The program lead runs as a Claude Code background session with Remote Control, so the owner can talk to it from a phone, or open it in a terminal with `claude attach` (E15). Its link stays the same when the platform restarts: the daemon restarts the session in place, and the owner's thread carries on (E36). The owner's messages from the UI reach it through the daemon, as the user's own messages. Escalations that reach the top arrive as messages to the owner.

## The UI

The UI demonstrates the full experience, in the spirit of claude.ai's design, matched by eye. It doesn't use Anthropic's CSS, fonts, logos or other brand assets.

- **Program home:** the charter, and each project's one-line status and budget.
- **Org chart:** a live tree of agents with their state (working, idle, stopped). Selecting an agent shows its messages and its transcript, or a link to a cloud agent's session at claude.ai.
- **Program repository:** `main` and the project branches, the reports from project leads, and each merge shown with who was notified because of it.
- **Message stream:** every message the platform carried, escalations going up and notifications coming down.
- **Program lead chat:** the conversation the owner actually has.

## Test fixture

The fixture exists only to exercise the platform's flows cheaply. It isn't an experiment or a storyline.

- **Repositories:** one program repository and one deliverable repository holding a small TypeScript package with a test. The program repository carries the files the platform provides: `CHARTER.md`, `CLAUDE.md`, and `.claude/settings.json` with the `program-mod`'s marketplace (E14).
- **Scripted runs:** scripted agents drive every success criterion through the real daemon with no model calls. They are the regression suite.
- **Live runs:** the same agents get one-line tasks against the package, such as adding a function. A worker's brief that needs something reserved, such as publishing the package, exercises escalation.

## Milestones

These follow the success criteria in `CHARTER.md`.

1. **Local and flat:** a program lead, one project lead and two workers, using `spawn` and `whoami`, with results reported by message.
2. **The repository loop:** proposals, project-branch merges, reports, curating `main`, and notifications reaching only the agents they concern.
3. **Escalation:** the hard limits enforced at the gate, decisions made at the level entitled to make them, and recommendations attached on the way up.
4. **Cloud backend:** the same flows with some or all agents in cloud sessions.
5. **Demonstration:** the UI, live against the daemon.
6. **Capstone:** a substantial program whose result a harness verifies, compared against a single session and a flat hierarchy.

Every live run is also checked for autonomy with oversight and steering:

- it completes without waiting on anyone
- only reserved calls reach the owner
- the event log shows each level's own decisions
- a change of direction given to the program lead reaches the agents it concerns

## Unknowns, answered in milestone 4

| Area | Question |
| :- | :- |
| Cloud | Does `.mcp.json` env expansion work in a cloud container? |
| Cloud | How do cloud sessions reach the deliverable repositories? *Cloned over HTTP through the relay by the setup script (E21).* |
| Cloud | How is the cloud environment selected for a new session? |
| Cloud | In a cloud session, does the `program-mod` reach the `program` server through the relay, set a goal, add its system prompt section, and report usage? |
