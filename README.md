# agent-programs

agent-programs lets Claude run a whole program the way an organization does: many related projects carried on in parallel for months, such as building a product or running a research program, with people steering it.

Claude staffs the program with agents organized like a team, and they share a program repository: the program's memory, where every agent records what it does and learns and reads everyone else's work. That is what lets many agents work as one organization, month after month.

This is a working proof of concept of agent-programs as a feature of Claude Code.

![The owner's Home for githost, the program cloning GitHub on Cloudflare: its figures, the pulse of each project's work over the last day, the lead's status and goal, and what each live agent is doing](docs/screenshots/home.light.png)

## What it has built

[githost](https://github.com/c9r/githost), a code hosting and collaboration platform that runs on Cloudflare, made for AI agents as much as for people: a Worker gateway with Durable Objects, R2 for packs, git's wire format in Rust compiled to WebAssembly, a native gitoxide engine, and a server-rendered UI. A program lead on Claude Opus 5.5 decided what to build and how, and runs the project leads and workers building it. The program's own repository, where its agents record their plans, findings and decisions, is public as [githost-program](https://github.com/c9r/githost-program).

githost passes all 36 checks of an independent battery of unmodified git clients. The battery runs on every move of `main` and covers clone, fetch and push, refusals, attribution, concurrent pushes, protocols v0 and v2, and shallow and blobless clones of a large history. The run is not a clean test of autonomy: the session developing agent-programs intervened during it, and [the build notebook](notebooks/build.md) records each intervention.

## What the platform does

A program's agents are organized like a team: a program lead, which works out what the owner's outcome means and how to get there, project leads, and workers, each a long-running Claude Code session. Here a daemon stands in for the platform. It enforces a few hard limits and records everything; every other decision is an agent's, and nothing waits on the owner.

- **The program's memory.** Each project has a branch of the program repository, which its agents commit to as they work, without asking or announcing it, and the program lead pulls the branches and merges them into `main`. Code is reviewed on its way in: workers propose it on branches, and project leads merge it. Pushes are attributed to the agent the daemon authenticated, whatever its commits claim.
- **Agents that last.** A session that loses its connection is restarted with its memory; an agent that spends its budget is paused until it's funded; and a stopped or failed agent can be resumed, by its supervisor or the owner, with its memory.
- **What agents need to do the work:** the web, the package registries, a Chrome and a WebKit (Safari's engine) of its own for each agent, and the program's own skills, subagents and commands, all inside a sandbox that keeps the owner's files and credentials out of reach.
- **Agents start agents,** through the `spawn` tool of the `program` MCP server that every session mounts. The daemon holds the org chart, so `whoami` gives any agent its supervisor and reports, and compaction can't lose them.
- **Real Claude Code sessions.** Workers and project leads are Agent SDK sessions. The program lead is a background session with Remote Control, so you can talk to it from the Claude app. Any agent can run in a Claude Code cloud session instead, and no credential enters the container.
- **Hard limits, enforced:** depth, concurrency, and budgets that nest: what a lead gives its reports comes out of its own. The owner approves new projects and keeps the reserved calls the charter names.
- **Messages and goals.** Agents message each other by name, and each works toward a goal its lead sets. Steering means changing a goal, and each lead passes a change on to the reports it concerns.
- **An event log of everything,** in SQLite. The program's state is a fold over the log, and the owner's UI follows it as it grows.

![The org chart for githost, in dark: the program lead, its projects' leads and workers with their activity over the last day and spend, and the lead's transcript](docs/screenshots/org.dark.png)

## Running it

It needs Node 26, pnpm 12, and Claude Code signed in with a claude.ai subscription. No API key is used, and costs are tracked as notional dollars against the program's budget.

```sh
pnpm install
pnpm build    # the owner's UI
pnpm check    # TypeScript, package by package
pnpm lint     # oxlint and oxfmt
pnpm test     # every flow, played by scripts instead of models: no model calls
```

Start a daemon on the test program, then open its UI signed in:

```sh
pnpm daemon --root ~/.agent-programs/my-program --fixture
pnpm ui    # opens the most recently started program's UI, signed in
```

A browser stays signed in across daemon restarts until you sign it out.

Home offers to start the program lead with a brief and a goal. The lead proposes projects, which you approve in the UI, and from there you follow and steer it in the program lead's chat.

Live runs of each milestone play the owner from a script and record their event log in `fixtures/runs/`, for a dollar or two of notional usage each. `node fixtures/live/m1.ts` runs a program lead, a project lead and two workers.

## Where it stands

All six milestones of the plan have run live on the test program: the hierarchy, the repository loop, escalation, cloud agents, the owner's UI, and a functional test at scale. githost, now working toward the whole of GitHub with six projects in parallel, is where the central claim is being tested: that the program repository works as its agents' long-term memory and the medium they work together through. Known limits:

- **A program is set up in code,** not from the UI: `fixtures/setup.ts` for the test program, `fixtures/capstone/githost/setup.ts` for githost. Each founds its program repository from `template/` with its own charter.
- **What agents may do is fixed when the platform starts.** Network reach, readable folders and credentials can't yet be granted by the owner while a program runs, so a program can't publish to GitHub or deploy on its own. Owner-granted capabilities are the next piece of work.

[`STATUS.md`](STATUS.md) says where everything stands. [`notebooks/concept.md`](notebooks/concept.md) has the concept, [`notebooks/design.md`](notebooks/design.md) the design, and [`notebooks/validation.md`](notebooks/validation.md) the measurements it rests on.

## Layout

- `packages/shared`: types, the event log's variants, and state as a fold over the log.
- `packages/mcp`: the `program` MCP server, and the `program-mod`, the platform's half inside every session: it delivers messages and goals, adds the agent's role from the program repository and the platform's part to its prompt, and meters usage.
- `packages/daemon`: the event log, the gate, the owner API, git over HTTP, the relay Worker for cloud agents, and the session backends.
- `packages/ui`: the owner's UI, an Astro app whose pages the daemon renders from the program's state.
- `fixtures`: the test program, the capstone programs, and every scripted and live run with its record.

## Security

To report a vulnerability, see [SECURITY.md](SECURITY.md). Please don't open a public issue for it.

## License

[MIT](LICENSE)
