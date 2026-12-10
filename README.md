# agent-programs

Claude running a whole program, as an organization of Claude Code sessions. A program lead plans the work and starts project leads, who start workers. Each agent is its own Claude Code session, with its own budget. They report to each other by message and land work through reviewed merges. One human owner steers the program, and the program doesn't wait on the owner.

A program here means program management's sense of the word: many related projects carried on over weeks or months, such as building a product. agent-programs is a working proof of concept of what that could look like as a feature of Claude Code, with a daemon standing in for the platform.

![The owner's Home for githost, the program building a git host: its goal and standing, what each agent is doing, and every decision as it was made](docs/screenshots/home.light.png)

## What it has built

[githost](https://github.com/c9r/githost), a git host for AI agents on Cloudflare: a Worker gateway with Durable Objects, R2 for packs, git's wire format in Rust compiled to WebAssembly, a native gitoxide engine, and a server-rendered UI. A program lead on Claude Opus 5.5 decided the architecture and the order of work, and started the workers, on Opus and on Haiku. The program's own repository, with the agents' plans, status and UI reviews, is public as [githost-program](https://github.com/c9r/githost-program).

Most of githost's commits are under the name of the agent that made them. The owner's side made a few, under `owner`, and agents made a few under the owner's machine identity, before the platform gave every agent its own.

githost passes all 36 checks of an independent battery of unmodified git clients. The battery runs on every move of `main` and covers clone, fetch and push, refusals, attribution, concurrent pushes, protocols v0 and v2, and shallow and blobless clones of a large history. The run is not a clean test of autonomy: the session developing agent-programs intervened during it, and [the build notebook](notebooks/build.md) records each intervention.

## What the platform does

The daemon enforces a few hard limits and records everything. Every other decision is an agent's.

- **Agents start agents,** through the `spawn` tool of the `program` MCP server that every session mounts. The daemon holds the org chart, so `whoami` gives any agent its supervisor and reports, and compaction can't lose them.
- **Real Claude Code sessions.** Workers and project leads are Agent SDK sessions. The program lead is a background session with Remote Control, so you can talk to it from the Claude app. Any agent can run in a Claude Code cloud session instead, and no credential enters the container.
- **Hard limits, enforced:** depth, concurrency, and budgets that nest: what a lead gives its reports comes out of its own. The owner approves new projects and keeps the reserved calls the charter names.
- **Messages and goals.** Agents message each other by name, and each works toward a goal its lead sets. Steering means changing a goal, and each lead passes a change on to the reports it concerns.
- **A repository the program works in.** Each project has a branch of the program repository, which its agents commit to constantly as they work, and the program lead merges the project branches into `main`. Code is reviewed on its way in: workers propose it on branches, and project leads merge it. Pushes are attributed to the agent the daemon authenticated, whatever its commits claim.
- **An event log of everything,** in SQLite. The program's state is a fold over the log, and the owner's UI reads it live or replays a recorded run.

![The org chart for githost: the program lead, its six workers with their models and spend, and the selected agent's details](docs/screenshots/org.dark.png)

## Running it

It needs Node 26, pnpm 12, and Claude Code signed in with a claude.ai subscription. No API key is used, and costs are tracked as notional dollars against the program's budget.

```sh
pnpm install
pnpm build    # the owner's UI
pnpm test     # every flow, played by scripts instead of models: no model calls
```

Start a daemon on the test program. It prints a one-time login link for the owner's UI:

```sh
pnpm daemon --root ~/.agent-programs/my-program --fixture
# program at /Users/you/.agent-programs/my-program
# owner UI: http://127.0.0.1:7702/login/…
```

Home offers to start the program lead with a brief and a goal. The lead proposes projects, which you approve in the UI, and from there you follow and steer it in the program lead's chat.

Live runs of each milestone play the owner from a script and record their event log in `fixtures/runs/`, for a dollar or two of notional usage each. `node fixtures/live/m1.ts` runs a program lead, a project lead and two workers. To look at a recorded run:

```sh
pnpm replay fixtures/runs/m2-2026-12-09T03-15-21.jsonl    # then open http://127.0.0.1:7703
```

## Where it stands

All six milestones of the plan have run live on the test program: the hierarchy, the repository loop, escalation, cloud agents, the owner's UI, and a functional test at scale. githost is the first program with genuinely separate parts. Known limits:

- **A program is set up in code,** not from the UI: `fixtures/setup.ts` for the test program, `fixtures/capstone/githost/setup.ts` for githost.
- **What agents may do is fixed when the platform starts.** Network reach, readable folders and credentials can't yet be granted by the owner while a program runs, so a program can't publish to GitHub or deploy on its own. Owner-granted capabilities are the next piece of work.
- **The owner is a single person on a single machine,** and the daemon holds the program's state locally.

[`STATUS.md`](STATUS.md) says where everything stands. [`notebooks/concept.md`](notebooks/concept.md) has the concept, [`notebooks/design.md`](notebooks/design.md) the design, and [`notebooks/validation.md`](notebooks/validation.md) the measurements it rests on.

## Layout

- `packages/shared`: types, the event log's variants, and state as a fold over the log.
- `packages/mcp`: the `program` MCP server, and the `program-mod`, the platform's half inside every session: it delivers messages and goals, adds the role guide, and meters usage.
- `packages/daemon`: the event log, the gate, the owner API, git over HTTP, the relay Worker for cloud agents, and the session backends.
- `packages/ui`: the owner's UI, in Astro.
- `fixtures`: the test program, the capstone programs, and every scripted and live run with its record.
