# Status

Milestones 1, 2, 3 and 5 are done: each has a live run on the fixture that shows it end to end, kept in `fixtures/runs/` and written up in `notebooks/build.md`. Milestone 4 (cloud) waits on one step only the owner can take: allowing the relay's hostname in a cloud environment. Milestone 6, now the functional test at scale, is running on test262. The capstone is now the git host for agents in `PLAN.md`: the first program with genuinely separate parts.

## Established

- **Milestone 1** (`fixtures/runs/m1-2026-12-09T03-00-50.*`). A program lead, a project lead and two workers. Reports by message, steering through two levels, every `whoami` correct, and only the project approval and a summary reaching the owner.
- **Milestone 2** (`fixtures/runs/m2-2026-12-09T03-15-21.*`). The repository loop across two projects in both repositories. Proposals by workers, project branches by project leads, `main` by the program lead, and each merge into `main` telling only the lead it concerned. A change from the owner that concerned one project reached that project only.
- **Milestone 3** (`fixtures/runs/m3-2026-12-09T03-35-24.*`). A worker's request to publish rose through its project lead and the program lead to the owner, with each level's recommendation. The owner's decision came back down. A second project's lead waited on the owner's approval. A lead funding a worker without escalating is shown only in the scripted run: no live worker ran short.
- **Milestone 5** (`fixtures/runs/m5-2026-12-09T03-36-14.*`, with screenshots). The owner ran milestone 3's scenario entirely from the UI in a real browser: the login link, Approve buttons, steering and answering the escalation in the program lead chat.
- **The capstone's first benchmark is ended** (`fixtures/runs/capstone-pilot-2026-12-09T03-52/`). One Opus 5.5 session wrote a 3,201-line Rust SQL engine in nine minutes, for about $3, that passes 99.93% of the hidden sqllogictest slice. A benchmark one session saturates can't tell the arms apart.
- **The test262 pilot** (`fixtures/runs/capstone-jspilot-2026-12-09T04-20/`). The single session landed an 8,488-line engine passing 52.6% of the hidden tests that should run, for $2.19, by handing most of the code-writing to Haiku subagents. The flat and program arms' leads started no agents, wrote the engine themselves on Opus, spent their $5, and landed nothing. test262 isn't saturated, so it can measure a curve. One run per arm at $5 is a pilot, not a verdict.
- **Scripted runs** (`pnpm test`, 7 tests): milestones 1–3, every gate refusal, funding, stopping and reassignment, steering, metering, overlapping and cancelled waits, the repository loop, escalation, and the budget stop with the platform's notice to the supervisor.
- **Robustness:** a daemon restart resumes sessions with their memory (`fixtures/live/resume-smoke.ts`); the owner's login works once and the API refuses anyone without it (`fixtures/live/ui-smoke.ts`).
- **Validation:** E1–E18. E15: the program lead is a background session with Remote Control. E16: agents wait with `wait`, because `/goal` sends a waiting agent back. E17: Claude Code cuts long MCP calls short. E18: a background session gets its environment from Claude Code's service, so an agent's settings carry its variables, and pushes name their agent in a push option.

## In flight

- **Milestone 6's run** (the functional test at scale), started at 21:02 on December 8: `node fixtures/capstone/run.ts --bench js --name full --budget 40 --minutes 240`. Its folder is `~/.agent-programs/capstone/runs/full-2026-12-09T05-02/`; it logs to `harness.log` and `checkpoints.jsonl` there. When it ends: score the arms' curves, read how each lead organized its work, and write the comparison in `notebooks/build.md`.

## Built

`shared`, `mcp` (the `program` server and the `program-mod`), `daemon` (store, gate, owner API, local, lead and scripted backends, workspace with configurable reach, sandbox, push hooks, transcript and repository views, a replay server, `pnpm daemon --fixture`), `ui` (decisions in `notebooks/ui.md`), the fixture with scripted and live runs, and the capstone (`fixtures/capstone/`): sqllogictest and test262 runners checked against SQLite and V8, hidden splits, engine skeletons, and a harness that runs the arms as depth settings, scores in a sandbox, and stops at 85% of the weekly usage window.

## Next

1. **Milestone 4 (cloud)** needs one step from the owner (E19): in claude.ai's environment editor, an environment with limited network that allows `agent-programs-relay.vizmodeai.workers.dev`. No `cloudflared`, no tunnel, no network secret. The relay Worker is deployed with the wrangler login already on this machine, each cloud agent gets its own scoped token, and the GitHub copies use `gh`. All of that is development work.

## Unverified

- A cloud agent past its budget: the mod's `turn.step` answer without the model has never fired.
