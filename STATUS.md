# Status

Milestones 1 through 5 are done: each has a live run on the fixture that shows it end to end, kept in `fixtures/runs/` and written up in `notebooks/build.md`. Milestone 6, the functional test at scale, ran for 205 minutes on test262 until the weekly usage guard stopped it. The capstone, a git host for agents and the first program with genuinely separate parts, is running.

## Established

- **Milestone 1** (`fixtures/runs/m1-2026-12-09T03-00-50.*`). A program lead, a project lead and two workers. Reports by message, steering through two levels, every `whoami` correct, and only the project approval and a summary reaching the owner.
- **Milestone 2** (`fixtures/runs/m2-2026-12-09T03-15-21.*`). The repository loop across two projects in both repositories. Proposals by workers, project branches by project leads, `main` by the program lead, and each merge into `main` telling only the lead it concerned. A change from the owner that concerned one project reached that project only.
- **Milestone 3** (`fixtures/runs/m3-2026-12-09T03-35-24.*`). A worker's request to publish rose through its project lead and the program lead to the owner, with each level's recommendation. The owner's decision came back down. A second project's lead waited on the owner's approval. A lead funding a worker without escalating is shown only in the scripted run: no live worker ran short.
- **Milestone 5** (`fixtures/runs/m5-2026-12-09T03-36-14.*`, with screenshots). The owner ran milestone 3's scenario entirely from the UI in a real browser: the login link, Approve buttons, steering and answering the escalation in the program lead chat.
- **The capstone's first benchmark is ended** (`fixtures/runs/capstone-pilot-2026-12-09T03-52/`). One Opus 5.5 session wrote a 3,201-line Rust SQL engine in nine minutes, for about $3, that passes 99.93% of the hidden sqllogictest slice. A benchmark one session saturates can't tell the arms apart.
- **The test262 pilot** (`fixtures/runs/capstone-jspilot-2026-12-09T04-20/`). The single session landed an 8,488-line engine passing 52.6% of the hidden tests that should run, for $2.19, by handing most of the code-writing to Haiku subagents. The flat and program arms' leads started no agents, wrote the engine themselves on Opus, spent their $5, and landed nothing. test262 isn't saturated, so it can measure a curve. One run per arm at $5 is a pilot, not a verdict.
- **Milestone 6, the functional test at scale** (`fixtures/runs/capstone-full-2026-12-09T05-02/`). Three arms on test262 for 205 minutes: single 96.31%, flat 98.57%, program 96.75% of the hidden tests that should run, $27–30 each. Twenty-one agents, no failures, nothing reaching the owner, the steer taken at every depth. The depth-2 lead created no projects: for one deliverable it judged them useless, rightly. It shows the program functions at scale, not which depth is better.
- **Milestone 4** (`fixtures/runs/m4-2026-12-09T07-48-30.*`). Milestones 1–3's flows with agents in Claude Code cloud sessions, no credential in any container. The `strings` project ran entirely in the cloud, with a cloud lead starting its own cloud worker; `numbers` had a local lead and a cloud worker. Proposals, merges and curation crossed the cloud both ways, a publication request rose from a cloud worker to the owner with each level's view, the steer reached only `numbers`, and every `whoami` was right, the cloud agents' asked through the relay. 4.9 minutes, $3.21.
- **Cloud agents** (E19–E21, `fixtures/runs/attempts/cloud-smoke-*.txt`). A worker in a Claude Code cloud session, started by the daemon, reached the program and its repositories through the relay, identified by its session id alone, with no credential in the container. It loaded the mod, took its goal, pushed a proposal attributed to it, and reported to its lead, 64 s after the spawn. The first two smoke runs stalled because a cloud session in auto mode ignored the repository's allow rule for the program's tools; a `PreToolUse` hook approves them now.
- **Scripted runs** (`pnpm test`, 6 tests): milestones 1–3, a cloud agent's whole path through the real relay (identity, git over HTTP, unspoofable pushes, the stop, a stopped agent refused singly and in a batch), every gate refusal, funding, stopping and reassignment, steering, metering, the repository loop, escalation, and the budget stop with the platform's notice to the supervisor. Scripts run git outside the sandbox, so pushes from a real agent are checked by `fixtures/live/smoke.ts`.
- **Robustness:** a daemon restart resumes sessions with their memory (`fixtures/live/resume-smoke.ts`); the owner's login works once and the API refuses anyone without it (`fixtures/live/ui-smoke.ts`).
- **Validation:** E1–E22. E15: the program lead is a background session with Remote Control. E17: Claude Code cuts long MCP calls short. E18: a background session gets its environment from Claude Code's service, so an agent's settings carry its variables. E22: agents end their turns to wait, and goals are not `/goal`, whose check sends a waiting agent back about ten times per wait; this replaces E16's `wait`, which made a waiting agent unreachable.
- **Published** at the owner's request: `github.com/c9r/agent-programs` and `github.com/c9r/githost` (the capstone's `main` as of `766111b`, with a README).

## In flight

- **The capstone is running,** resumed on the current platform after the owner's pause (`~/.agent-programs/githost/runs/capstone-2026-12-09T14-28/`: `harness.log`, `battery.jsonl`, `owner-token`, and each battery scorecard in `battery/`). About $111 of $150 spent; githost's `main` and the program's are published to GitHub by hand, through `publish/program.sh` for the program repository. It runs on the harness without a clock, usage reading or budget stop, since 02:05 UTC on December 10. Supervise it through the event log, and message the lead with the owner token in its folder.

## Built

`shared`, `mcp` (the `program` server and the `program-mod`), `daemon` (store, gate, owner API, local, lead, cloud and scripted backends, the relay Worker and the daemon's link to it, git over HTTP, workspace with configurable reach, sandbox, push hooks, transcript and repository views, a replay server, `pnpm daemon --fixture`), `ui` (decisions in `notebooks/ui.md`), the fixture with scripted and live runs, and the capstone (`fixtures/capstone/`): sqllogictest and test262 runners checked against SQLite and V8, hidden splits, engine skeletons, and a harness that runs the arms as depth settings, scores in a sandbox.

## Next

1. **The capstone:** watch its run and write it up. What it makes ready for the owner is the owner's to take up when they choose.
2. **The review's open findings:** the test262 scorer (strict mode, sealed hidden tests), `whoami`'s self-referential check, harness messages logged as the owner's, unconfined Grep and Glob, and the record's overstatements (E18's attribution, test262, milestone 6, milestone 5's "entirely from the UI").

## Unverified

- A cloud agent past its budget, or stopped while its session runs: the mod's `turn.step` answer without the model has never fired live. The port's refusal of a stopped agent is tested only in the scripted run.
- Cloud sessions the platform stopped stay in the owner's claude.ai list: nothing here can archive them.
- Goals as messages, and waiting by ending the turn, in a background session (the program lead) and a cloud session: only a local SDK session was measured (E22). The goal's context block hasn't been seen to come back after a compaction.
