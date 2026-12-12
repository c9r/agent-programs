# Architecture: agent-programs as a service

*Superseded the same evening by `convergence.md`: agent-programs is not built as a separate service. Kept as the view that was dropped.* *December 11, 2026. The owner's side's view of the whole, by the owner's backend conventions (the `backend` skills): the reasons for the shape, and what matters. PLAN.md, "The platform as a service", says why and in what stages; `design.md` describes the prototype this replaces, which keeps serving githost until stage 4. Each stage's design belongs to whoever builds it, who argues with this where they see better and records what they decided and why; this file is updated to match.*

## The shape

A program is one Durable Object, the **Program Domain**, on Workers. It holds everything the program is: its settings, its agents and their hierarchy, messages, goals, budgets, projects, roles and the event log. It decides everything the platform decides: the hard limits, who may do what, what happens when a budget runs out.

What has to happen on a machine happens in a **runner**: starting and stopping Claude Code sessions, preparing workspaces, the sandbox, the browser, the program's git repositories, and finding processes agents left behind. A runner holds no program state. It connects out to its program's Domain, carries out what the Domain asks, and reports what happened.

The **UI** is an Astro app on Workers that renders from the Domain. A **Service** entrypoint sits in front: it authenticates the owner, agents and runners, and routes each request into the right Domain.

Why this split: a program's state is small, scoped to one program, and has one writer, which is exactly a Domain. Sessions and files are the only things that need a machine. With the Domain on Workers, the owner reaches a program from any device, agents on any machine or in the cloud reach it directly (no relay), and the runner is replaceable: today the owner's laptop, later a container.

## The Worker

One package, `packages/control`, laid out by the conventions: `src/cloudflare.ts` (the `Env`), `src/worker.ts` (exports), `src/service.ts` (the entrypoint), `src/index.ts` (the library surface for the runner and the UI), and one directory per aspect.

### Service routes

- `POST /programs`, owner: constructs a Domain (explicit construction; a name alone allocates nothing) and records it in global D1 (`programs`: id, owner, name, created) so an owner can list theirs.
- `/programs/<id>/…`: dispatched into that program's Domain, with the caller's identity attached.
- `/programs/<id>/mcp`: the `program` MCP server over streamable HTTP. Same tool names and semantics as today, so agents and the program-mod don't change.
- `/programs/<id>/runner`: the runner's WebSocket.
- `/programs/<id>/events`: the owner's live event stream (WebSocket).
- `/auth/…`: the owner's sign-in.

### Identity

- **The owner** signs in once per browser and holds a session cookie on the Worker's own HTTPS origin. On a single origin the old reason against cookies (a cookie reaches every port on localhost) no longer applies. Sign-in starts as a one-time link the owner's CLI prints, and can later be GitHub sign-in. Every owner act is recorded with how it arrived: the UI, the CLI, or a tool acting for the owner.
- **Agents** hold a token the Domain mints for each session and hands the runner at start. A new session gets a new token, so a replaced session can't act for the agent. Tokens are stored hashed.
- **Runners** hold a runner key registered when the program is created, and present it when opening their WebSocket. A program has one runner at a time to start with.

## The Program Domain's aspects

Each is a directory with its types (Ref/Def/Val), its `*-sql.ts` with migrations, its `*-ops.ts`, and its routes, as the conventions set out. Every aspect writes to the event log through the events aspect's ops, in the same transaction as its own change.

- **program** (composing): the entity row (id, name, owner, settings: budget, maxDepth, maxLocal, maxCloud, defaultModel; the charter's commit on `main`), the DO class, fetch and alarm, construction and deletion, the dispatch tree, `initProgramContext` with every aspect's migrations.
- **agents**: agents and their hierarchy (supervisor, depth, role, role name, project, model, backend), lifecycle state, session ids and Remote Control links, session tokens. Ops: spawn (with the gate's checks), stop, retire, resume, whoami, status. The limits on depth and concurrency, and the check that a caller acts only on its own reports, live here.
- **messages**: messages and each agent's inbox cursor. Ops: send, inbox (what the mod polls), and delivery to the owner.
- **goals**: each agent's current goal and its history.
- **budget**: the ledger. Metering entries from the program-mod, funding between agents, the program budget. Ops: headroom, fund, and pausing an agent that runs out (with the platform's notice to its supervisor). Metering is aggregated per agent per turn, not stored as one row per tool step, which keeps the log small.
- **projects**: proposals and the owner's approvals, with budgets.
- **roles**: the role files and the program's `CLAUDE.md` as they stand on the program repository's `main`, with the commit they came from. The runner owns the repositories, so it reports changes to these files on every push to `main`. The Domain composes each session's prompt from them, records the commit each prompt was composed from, and refuses a role the program doesn't define.
- **runner**: the runner's connection, the commands queued for it, and what it reports: sessions started and ended, a session's link, processes it stopped, repository updates. Commands that must survive a disconnection wait in the actor queue until the runner is back.
- **owner**: settings changes, `lead/say` with who typed it, steering the lead, approvals, and the owner's conversation with the lead, which the runner reads from the lead's transcript and reports.
- **events**: the append-only log, the program's record for the UI, the program-eval and the owner. It's the source the UI's live stream and the eval read; it isn't the system of record for the other aspects, each of which keeps its own tables.

The **actor queue** serializes the timed work: noticing a session that stopped reaching the platform and asking the runner to revive it, retrying a command, pausing on budget.

### Storage

DO SQL for everything above. githost's whole log after three days is 15 MB over 72,000 events, most of it per-step metering; aggregated metering and a Domain's 10 GB leave years of room. If a program outgrows that, the log moves to per-Domain D1 with the Domain as sole writer, and nothing else changes. Transcripts aren't in the Domain: the runner keeps them, and an event names where each is.

## The runner

`packages/runner`, a Node process on the owner's machine, the remains of today's daemon with no program state:
- **Sessions:** the local, lead and cloud backends as they are, started from the Domain's command with the token and composed prompt it supplies.
- **Workspaces, sandbox, browser and the process sweep,** as built.
- **The program's git repositories** and the git server agents push to, with the hooks that keep `main` moving forward and archive rewritten tips. A push to `main` reports the commit and any change to `roles/`, `CLAUDE.md` and `CHARTER.md` to the Domain. Later, program repositories can live on a git host built for agents, githost among them, and the runner stops holding them.
- **The protocol:** one WebSocket to the Domain, opened by the runner, with typed messages each way (`*-client.ts` on both sides). Domain to runner: start, stop, revive, prepare a workspace. Runner to Domain: session started (id, link), session ended (why), repository updated, processes stopped, the owner's Remote Control turns. Every message carries an id and is acknowledged; the runner replays unacknowledged reports after reconnecting.

## The UI

The server-first Astro app, moved to Astro's Cloudflare adapter and deployed with the Worker. Pages render from the Domain through a service binding. The live parts subscribe to the Domain's event stream. Sign-in is the owner's cookie on the Worker's origin.

## The MCP server and the program-mod

The tools don't change. The program-mod keeps polling `inbox`, submitting messages and metering usage. Only its server URL changes: the Worker's `/programs/<id>/mcp`. Cloud agents reach the same URL; the relay retires.

## Moving githost

A program's state moves by replaying its event log into a new Domain, which is why the events aspect keeps the shared event types the prototype uses. The runner takes over the program's folder and repositories as they are. githost moves once a fresh program has run end to end on the new platform.

## What isn't decided yet

- Several runners for one program (for example local plus cloud containers): the runner aspect is written for one, so that more is an addition.
- The owner's sign-in beyond the CLI link.
- Where the Worker is deployed and under which account; nothing is deployed until the owner says.
