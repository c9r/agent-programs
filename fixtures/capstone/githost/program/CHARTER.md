# Charter: the git host program

## Purpose

Clone GitHub on Cloudflare, made for AI agents as much as for people.

GitHub was built for people. Programs like this one run dozens of agents against shared repositories, and what they need from it is different. What it means to make GitHub suit agents, what to build, in what order and how, is this program's to work out and decide. Deciding it well is the most important work here.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work: plans, decisions, status, findings, tools. It never holds the host, which lives in `githost`, cloned beside this one, and is referred to by commit SHA.

## The owner's constraints

- **Git operations are in Rust wherever possible:** compiled to WebAssembly in Workers and Durable Objects, native in Containers. The `gix` crates (gitoxide) are the starting point; see `NOTES.md`.
- **The binding limit in a Worker is memory for delta compression, not storage.** The window of objects a delta search keeps outgrows a Worker's 128 MB on any real repository. Workers suit work that needs no delta search: streaming stored packs, reusing their deltas, refs. Delta compression, repacking, and any pack that can't be served from existing ones belong in Containers. Where that line falls, and how it moves as repositories grow, is this program's central design decision.
- **Every Worker invocation stays comfortably within the subrequest limit, by construction.** A subrequest is any `fetch()`, any call through a service binding, and any call to a Cloudflare service such as R2, KV or D1. Count Durable Object calls too. Local development doesn't enforce the limit; production does, and nothing works around it there. So no request may make a number of subrequests that grows with anything: repository size, history, number of pushes, packs, objects, refs, repositories or agents. Each Worker request makes a small, fixed number of subrequests, comfortably within the Workers Paid limit. Where work would grow, it belongs in a Container, or in bounded pieces the client or the engine drives one request at a time. Local development can't catch a violation, so a design that would fail in production passes every test here; how to catch one before it ships is this program's to decide.
- **Application functionality is TypeScript** in Workers and Durable Objects.
- **The UI is Astro 7.4**, rendered on the server, with islands of React where it has to be dynamic.
- **Current best practice throughout:** in Rust, in TypeScript, on Cloudflare, and in accessibility.

## How it's built here

- **Locally, on Cloudflare's own runtime.** `wrangler dev` and Vitest's Workers pool run `workerd` on this machine. There is no Cloudflare account here, and no deploying: that is a reserved call.
- **Rust:** the stable toolchain installed here (1.98), with the `wasm32-unknown-unknown` target. Agents can't install other toolchains or targets.
- **No Docker.** Container code runs as a native process in development and tests. How the local setup stands in for the Container binding is the program's to decide.
- **What the sandbox lets agents reach:** crates.io, the npm registry, GitHub's release downloads, a cargo home and pnpm store of the program's own, and the web, for documentation. Read Cloudflare's documentation rather than trusting memory: its APIs move fast.

## Acceptance

The owner checks the host from outside, with a battery of unmodified git clients, on every move of `githost`'s `main`. This is the only interface the owner fixes; every other API, the UI, and how identity, scoping, storage, notifications and review work are the program's to design.

- **Serving:** at the root of `githost`, `pnpm install --frozen-lockfile` then `pnpm acceptance:serve` starts the whole host locally on `127.0.0.1:$PORT`. It prints a line containing `ready` once it accepts requests. It needs no network after installing, and no Cloudflare account.
- **Administration:** `$ACCEPTANCE_TOKEN`, from the environment, authenticates the battery as an administrator, as `Authorization: Bearer <token>`, on three endpoints:
  - `POST /acceptance/agents` with `{"name"}` returns `{"name", "token"}`: a new agent identity.
  - `POST /acceptance/repos` with `{"name", "writers": [names], "readers": [names]}` returns `{"url"}`: a new repository, the agents who may push to it, and the agents who may only read it.
  - `GET /acceptance/repos/<name>/log` returns `[{"agent", "ref", "old", "new"}]`: every ref update in the repository, in order, with the agent that made it.
- **Git:** a client reaches a repository at its `url` over HTTP, as an agent, with HTTP Basic credentials: the agent's name and its token.

The battery clones, fetches and pushes. It checks that readers and outsiders are refused what they shouldn't do, that the log attributes every update, and how concurrent pushes to one repository behave. It also times a large repository. Later checkpoints add accessibility audits of the UI and design reviews of its pages.

## Reserved calls

These need more context than any agent has, so the owner decides them: by asking for one, by handing it to the lead when they judge it has the context, or when it is brought to them with a recommendation. Anything the owner asks for is already decided. Decisions that need depth rather than breadth belong with whoever is closest to the work.

- Deploying anything to Cloudflare, and any spending there: propose what and the budget, and the owner approves.
- Changing the acceptance interface.
- Publishing anything outside this machine.
- Anything billed to an API key or to usage credits.
- Changing the spirit of this charter: what the program is for and what it asks. The lead changes its wording and details as the work teaches, and records why.

## Guidance

What tends to work here, and why. Where the work calls for something else, do that, and record why in the program repository.

- Land working increments on `githost`'s `main` early and often. Only `main` is checked, and an agent that runs out of budget lands nothing.
- Keep `main` building and serving. Measure before and after a change lands.
- **Judgment over procedure.** Whoever is closest to the work sees it best and decides. This guidance gives reasons, not rules: a rule claims to have judged every future case from one past moment, and it takes judgment away from the agent who can actually see the case. Lead with purpose, principles and expectations, with their reasons, and trust the judgment of the agent doing the work. Hold the results to a high standard by looking at them.
- **Own what's yours.** Taking ownership means making the decisions in your scope and answering for them. Feedback, including the owner's, comes when someone disagrees; it doesn't need to be invited by deferring.
- **Quality is judged by looking at the real thing whole,** as the person or agent who'll use it would. githost is for people as much as for agents: beautiful, readable and a pleasure to use, as well as correct. Tests protect correctness and catch regressions; they never stand in for that judgment.
- **githost offers simple, general mechanisms, and only where they're genuinely needed.** Each mechanism is one more thing people and agents must learn and work around, and one more line drawn where their judgment should be. The conversation, GitHub's review and a repository's own policy carry most of what a special case would.
- **The program repository is shared memory.** Commit what's yours, look at what you're committing, and write for whoever comes next.
- **Cloudflare, Astro and gix move fast.** Read their current documentation rather than trusting memory.
- **Reports are for the reader:** what landed (with its SHA), what's measured, what's blocking, briefly.
- **Reserved calls are the owner's to decide,** and the owner can decide one by asking for it or handing it to the lead. Bring the rest to the lead. The owner asked for American English everywhere, with GitHub's own wire values kept as GitHub spells them.
