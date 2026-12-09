# Plan

*What is intended and why. How it's built is in `notebooks/design.md`, and the evidence it rests on is in `notebooks/validation.md`.*

## Intent

Prove the six success criteria in `CHARTER.md` as `notebooks/prototype.md` lays out. Every run uses the test fixture in the prototype: one program repository and one deliverable repository, `pkg`.

## Sequence

Each milestone is checked first by a scripted run, which costs nothing, and then by one live run. The live run is the evidence. Its event log is kept in `fixtures/runs/`, and the run gets a notebook entry.

Live runs are automated. The run's test script plays the fixture's owner: it talks to the program lead through its session input, and approves projects through the owner API. Every live run is also checked against success criterion 6:

- it finishes without waiting on anyone
- only reserved calls reach the owner
- the event log shows what each level decided
- when the test script changes the program lead's goal mid-run, the change reaches the agents it concerns

1. **Local and flat.**
   - **Builds:** `shared`, the daemon's store and spawn gate, the tools `whoami`, `spawn`, `goal`, `status`, `stop`, `fund`, `retire`, `send`, `inbox` and `meter`, the `program-mod`, the role guides, the local backend, the program lead backend, and the fixture.
   - **Live run:** a program lead starts a project lead, which starts two workers. The workers report their results to the project lead by message, and every agent's `whoami` is correct.
2. **The repository loop.**
   - **Builds:** the bare repositories and their post-receive hooks.
   - **Live run:**
     - A worker's proposal in the program repository is merged into its project branch, reported, and curated into `main`. The notification reaches only the agents it concerns.
     - A worker's commit to `pkg` is merged by its project lead into the project branch, and by the program lead into `main`.
3. **Escalation.**
   - **Builds:** the `project` tool, and project approval in the owner API.
   - **Live run:**
     - A worker's need to publish `pkg` reaches the owner with each level's recommendation attached.
     - The program lead creates a second project. The gate refuses its lead until the owner approves the project out of band, and then admits it.
     - A project lead gives a worker more budget from its own with `fund`, without escalating.
4. **Cloud.**
   - **Builds:** the cloud backend, the tunnel, the GitHub copies, cloud identity, and the `program-mod`'s marketplace in the program repository (E14).
   - **Live run:** milestones 1–3's flows with a cloud worker, then with a cloud project lead and worker. No container holds a credential.
   - **Needs first:** the two cloud setup steps that need the repository owner (design, "Cloud setup for development").
5. **Demonstration.**
   - **Builds:** the UI's five views.
   - **Live run:** milestones 1–3's flows, followed in the UI as they happen.
6. **Capstone.** Milestones 1–5 prove the mechanism on a fixture built to be cheap. The capstone tests whether the mechanism is worth having, on a substantial program whose result a harness can verify.
   - **The program:** build a SQL database engine in Rust and score it against sqllogictest, SQLite's public correctness suite. The engine is the deliverable, in its own repository.
   - **Scoring:** a random slice of the suite is held out from every agent and scored only by the harness. The result is the hidden slice's pass rate against tokens spent, as a curve.
   - **Arms:** the same task, models and token budget, run three ways:
     - one long session with `/goal` and its own subagents
     - the daemon with its depth limit set to 1: one lead and its workers
     - the full program
   - **Measured:** the hidden slice's pass rate against tokens; the owner-facing events and how much the owner wrote; wall-clock time; regressions that reached `main`; and how often the leads compacted.
   - **Steering:** midway through, the goal changes from matching SQLite to matching MySQL where the suite's records differ. The suite has no PostgreSQL-specific records: 264,534 `skipif postgresql` and no `onlyif postgresql`, so a switch to PostgreSQL would only drop records. It has about 1.47 million `onlyif mysql` records paired with `skipif mysql` alternatives, such as MySQL's `DIV` beside `/`. The change should reach only the projects it concerns, and the effect shows in the MySQL-conditional records.
   - **How it's built:**
     - **The engine's interface:** a binary that reads one JSON request per line, `{"sql": …}`, and answers each with its typed rows or an error. The harness owns the sqllogictest format: parsing, conditions, value formatting, sorting, hashing. So no engine scores itself. A reference engine on `node:sqlite` checks the runner.
     - **The suite:** 622 files, 7.4 million records, in `~/.agent-programs/capstone/suite` (the public mirror `gregrahn/sqllogictest`). A fixed random set of files is held out from every agent, capped at about 50,000 records so a checkpoint scores in minutes. The rest is visible to the agents, with the runner, in the program repository.
     - **The arms are one setting:** the same daemon, brief, goal and model, with `maxDepth` 0, 1 and 2. At depth 0 the program lead can't spawn, so it is one long session with `/goal` and its own subagents.
     - **Scale:** each arm gets the same notional budget, a wall-clock cap, and a stop if the account's weekly usage window passes 85%, so the owner's other work keeps headroom. A small pilot calibrates the budget before the full run.
     - **Checkpoints:** whenever an arm's engine `main` moves, the harness builds it and scores the hidden slice twice, as SQLite and as MySQL, recording tokens spent and wall-clock against pass rate. A drop between checkpoints is a regression that reached `main`.
     - **Crates:** the capstone's sandbox allows crates.io, and the Rust toolchain is readable; `CARGO_HOME` is shared under the program's root.
   - **Needs first:**
     - Settled: the scale (above); crates (above); the steering check (MySQL, above).
   - **Verified by:** each arm's event log, and a notebook entry comparing them. If the program doesn't beat the flat arm, that is the finding.

The UI can start once the event format settles at the end of milestone 1, working against scripted runs.

## Not built

- Shared ownership.
- Anything billed to an API key.
