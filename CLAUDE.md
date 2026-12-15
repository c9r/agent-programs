@CHARTER.md

# agent-programs

The proof of concept for agent-programs: Claude running a program as a hierarchy of Claude Code sessions, with a daemon standing in for the platform.

## The record

- `STATUS.md`: where things stand.
- `PLAN.md`: what is intended, milestone by milestone.
- `notebooks/concept.md`: the concept.
- `notebooks/prototype.md`: how the prototype implements it.
- `notebooks/design.md`: how the prototype is built.
- `notebooks/convergence.md`: the proposal for githost as the home of agent programs, with agent-programs as the bootstrap.
- `notebooks/handover.md`: what agent-programs does that githost must do to take it over, as requirements on VISION's V7–V12.
- `notebooks/self-hosting.md`: the design for githost running its own program (runners, identity, other harnesses, the path there), worked out with the owner and sent to githost's lead on December 14 for the program to plan and prepare the work.
- `notebooks/architecture.md`: a separate-service architecture, superseded by convergence.
- `notebooks/validation.md`: measured facts the design rests on. Cite an entry by its number, such as E13.
- `notebooks/evals.md`: what evaluating a program means, what to do now and later, and why; the first eval of githost, and the program-eval as a template role and rubric (`template/roles/program-eval.md`, `template/evals/rubric.md`).
- `notebooks/owner-connector.md`: steering a program from any of the owner's Claude chats through a connector, now through the relay and later through githost: a design note, with its first step built (`program_status`, `ask_lead`, `lead_replies`; `pnpm connector` shows how to add it).
- `notebooks/lessons.md`: what agents running a live program learned about running one, at each level, and what it asks of the platform.

## Conventions

The workspace follows vizmode's (`notebooks/design.md`, "Toolchain" and "Following vizmode"):

- a pnpm workspace, each package with its own tsconfig extending `tsconfig.base.json` and a `check` script;
- strict TypeScript 7, with relative `.ts` imports that Node 26 runs directly, and no `any`, no suppression comments, and no cast without a comment saying why the types can't know;
- `node --test` for the scripted tests;
- oxlint (type-aware) and oxfmt.

```sh
pnpm check && pnpm lint && pnpm test
pnpm format    # oxfmt over packages/ and fixtures/
```

## Working rules

- Any `claude` process or Agent SDK session you start must have `CLAUDECODE`, `CLAUDE_CODE_*` and `AI_AGENT` removed from its environment. Otherwise it believes it is nested in your session.
- Decide and keep working. When you make a call the owner would want to know about, tell them in one sentence: the decision, its reason, and what would reverse it. Ask only about the charter's reserved calls.
- Your own work here runs on Opus, subagents included. Which models a program's agents run on is that program's decision; the platform's default is Opus.
- Write American English.
- A milestone is done only when a live run on the test fixture shows it end to end. Its event log is kept in `fixtures/runs/`, and the run gets a notebook entry.
