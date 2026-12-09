# Status

Milestones 1, 2, 3 and 5 are done: each has a live run on the fixture that shows it end to end, kept in `fixtures/runs/` and written up in `notebooks/build.md`. Milestone 4 (cloud) waits on two setup steps only the owner can take. Milestone 6 (the capstone) is next to plan.

## Established

- **Milestone 1** (`fixtures/runs/m1-2026-12-09T03-00-50.*`). A program lead, a project lead and two workers. Reports by message, steering through two levels, every `whoami` correct, and only the project approval and a summary reaching the owner.
- **Milestone 2** (`fixtures/runs/m2-2026-12-09T03-15-21.*`). The repository loop across two projects in both repositories. Proposals by workers, project branches by project leads, `main` by the program lead, and each merge into `main` telling only the lead it concerned. A change from the owner that concerned one project reached that project only.
- **Milestone 3** (`fixtures/runs/m3-2026-12-09T03-35-24.*`). A worker's request to publish rose through its project lead and the program lead to the owner, with each level's recommendation. The owner's decision came back down. A second project's lead waited on the owner's approval. A lead funding a worker without escalating is shown only in the scripted run: no live worker ran short.
- **Milestone 5** (`fixtures/runs/m5-2026-12-09T03-36-14.*`, with screenshots). The owner ran milestone 3's scenario entirely from the UI in a real browser: the login link, Approve buttons, steering and answering the escalation in the program lead chat.
- **Scripted runs** (`pnpm test`, 6 tests): milestones 1–3, every gate refusal, funding, stopping and reassignment, steering, metering, overlapping waits, the repository loop, escalation, and the budget stop with the platform's notice to the supervisor.
- **Robustness:** a daemon restart resumes sessions with their memory (`fixtures/live/resume-smoke.ts`); the owner's login works once and the API refuses anyone without it (`fixtures/live/ui-smoke.ts`).
- **Validation:** E1–E18. E15: the program lead is a background session with Remote Control. E16: agents wait with `wait`, because `/goal` sends a waiting agent back. E17: Claude Code cuts long MCP calls short. E18: a background session gets its environment from Claude Code's service, so an agent's settings carry its variables, and pushes name their agent in a push option.

## Built

`shared`, `mcp` (the `program` server and the `program-mod`), `daemon` (store, gate, owner API, local, lead and scripted backends, workspace and sandbox, push hooks, transcript and repository views, a replay server, `pnpm daemon --fixture`), `ui` (home with a start form and approvals, org chart with each agent's goals, messages and transcript, repository, message stream, program lead chat; decisions in `notebooks/ui.md`), and the fixture with scripted and live runs.

## Next

1. **Milestone 4 (cloud)** needs the owner for two steps, and nothing else blocks it. One is logging `cloudflared` in (`cloudflared tunnel login`, in a browser). The other is creating the cloud environment in claude.ai's environment editor: limited network, the tunnel's hostname allowed, and the program token as a network secret for that hostname. The daemon prints the token. After that, the cloud backend, the tunnel and the private GitHub copies are development work.
2. **Milestone 6 (the capstone):** plan it. A Rust SQL engine scored against sqllogictest, three arms. Rust 1.98 and a crates cache are on this machine.

## Unverified

- A cloud agent past its budget: the mod's `turn.step` answer without the model has never fired.
