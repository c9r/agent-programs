# agent-programs

A proof of concept of Claude running a whole program, many related projects carried on over time, as a hierarchy of Claude Code sessions under one human owner. A daemon stands in for the platform: it starts sessions, enforces the hard limits (depth, concurrency, budget, project approval, credentials), carries messages, and records everything it does in an event log. Everything else is the agents' judgment.

The concept is in `notebooks/concept.md`, the plan in `PLAN.md`, and where things stand in `STATUS.md`.

## Running it

Node 26 and pnpm 12. Claude Code must be logged in with a claude.ai subscription; no API key is used.

```sh
pnpm install
pnpm build          # the UI
pnpm test           # the scripted runs: every flow, no model calls
```

A live run plays the owner from a script and keeps its event log in `fixtures/runs/`:

```sh
node fixtures/live/m1.ts    # a program lead, a project lead, two workers
node fixtures/live/m2.ts    # the repository loop across two projects
node fixtures/live/m3.ts    # escalation, funding, a second project
node fixtures/live/m5.ts    # milestone 3's flows, with the owner acting in the UI
```

Each run builds a fresh program under `~/.agent-programs/runs/`, and costs a dollar or two of notional usage on the subscription.

To run a daemon yourself on the test program, and open the owner's UI with the login link it prints:

```sh
pnpm daemon --root ~/.agent-programs/my-program --fixture
```

The home view offers to start the program lead with your brief and goal. From there, the UI's Ready for you list, Approve buttons and the program lead chat are how you steer it, whenever you choose.

To look at a recorded run in the UI:

```sh
pnpm replay fixtures/runs/m2-2026-12-09T03-15-21.jsonl      # then open http://127.0.0.1:7703
```

## The packages

- `packages/shared`: the types, the event log's variants, and the program's state as a fold over the log.
- `packages/mcp`: the `program` MCP server every agent mounts, and the `program-mod`, the platform's half inside each session.
- `packages/daemon`: the event log, the gate, the owner API, and the session backends: Agent SDK sessions for agents, a Claude Code background session with Remote Control for the program lead, and scripts for the regression suite.
- `packages/ui`: the owner's UI, in Astro.
- `fixtures`: the test program, its scripted and live runs, and their records.
