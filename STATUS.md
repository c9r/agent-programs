# Status

Milestone 1 is done: a live run on the fixture showed it end to end. Milestone 2 is built and passes its scripted run; its live run is next.

## Established

- **Milestone 1, live** (`fixtures/runs/m1-*`, `notebooks/build.md`). An Opus program lead proposed a project and recommended approving it. Once approved, it started an Opus project lead, which started two Haiku workers, and the workers reported to it by message. A mid-run goal change from the owner reached the project lead and both workers. Only the project approval and the final summary reached the owner. `whoami` was correct for every agent, asked through MCP with each agent's own token.
- **Scripted runs** (`pnpm test`): milestone 1's hierarchy, every gate refusal, funding, stopping and reassignment, steering and metering; milestone 2's repository loop in both repositories, with pushes attributed and notifications tied to merges by SHA.
- **Validation:** E1–E14 as before, plus E15 (the program lead as a background session with Remote Control) and E16 (`/goal` and waiting; the `wait` tool).

## Built

`shared` (types, events, the state as a fold of the log, pricing, repository analysis), `mcp` (the `program` server's tools and the `program-mod`), `daemon` (store, gate, owner API, local, lead and scripted backends, workspace and sandbox, post-receive hooks and their watcher, role guides), and the fixture with its scripted and live runs. No UI yet.

## Next

1. Milestone 2's live run: `node fixtures/live/m2.ts`, after the role guides gain the branch conventions.
2. Milestone 3: the escalation flows. The `project` tool and the owner's approval already exist and run in milestones 1 and 2; what's left is the publish escalation and its live run.
3. Milestone 5's UI can start: the event format has settled.
4. Milestone 4 needs the owner for two setup steps (`cloudflared` login, the cloud environment), only when it starts.

## Unverified

- Resuming sessions after a daemon restart (`resumeAll`): written, never run.
- The budget stop: never fired live.
