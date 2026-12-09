# Status

Milestones 1 and 2 are done: live runs on the fixture showed each end to end. Milestone 3's live run is in flight. The UI (milestone 5) is built and reviewed against recorded runs; it hasn't been driven against a live daemon yet.

## Established

- **Milestone 1, live** (`fixtures/runs/m1-2026-12-09T03-00-50.*`). A program lead, a project lead and two workers. Reports by message, steering through two levels, every `whoami` correct, only the project approval and a summary reaching the owner.
- **Milestone 2, live** (`fixtures/runs/m2-2026-12-09T03-15-21.*`). Two projects through the repository loop in both repositories: proposals by workers, project branches by project leads, `main` by the program lead, and each merge into `main` notifying only the lead it concerned. A change from the owner that concerned one project reached that project only.
- **Scripted runs** (`pnpm test`, 6 tests): milestones 1–3. That covers every gate refusal, funding, stopping and reassignment, steering, metering, overlapping waits, the repository loop, escalation with each level's recommendation, and the budget stop with the platform's notice to the supervisor.
- **Daemon restart** (`fixtures/live/resume-smoke.ts`): a new daemon on the same root resumes a worker's session, memory intact.
- **The owner's way in** (`fixtures/live/ui-smoke.ts`): the one-time login link, the cookie, the start form.
- **Validation:** E1–E17. E15: the program lead is a background session with Remote Control. E16: agents wait with `wait`, because `/goal` sends a waiting agent back. E17: Claude Code cuts long MCP calls short, so `wait` answers within those limits.

## In flight

- Milestone 3's live run: `fixtures/live/m3.ts`, logging to the session's scratchpad. Its record lands in `fixtures/runs/m3-*` when it ends.

## Built

`shared`, `mcp` (the `program` server and the `program-mod`), `daemon` (store, gate, owner API, local, lead and scripted backends, workspace and sandbox, push hooks, transcript and repository views, a replay server for recorded runs), `ui` (Astro 7 and Preact: home, org chart with each agent's goal, messages and transcript, repository, message stream, program lead chat), and the fixture with scripted and live runs.

## Next

1. Milestone 3's live run: read it, and record it.
2. Milestone 5's live run: follow milestones 1–3's flows in the UI against a live daemon, and use its approve and chat controls.
3. Milestone 4 (cloud) needs the owner for two setup steps: logging `cloudflared` in, and creating the cloud environment in claude.ai. Both are needed only when it starts.
4. Milestone 6 (the capstone) needs decisions first: its scale, crates for the workers, and the steering check.

## Unverified

- A cloud agent past its budget: the mod's `turn.step` answer without the model has never fired.
