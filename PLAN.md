# Plan

*What is intended and why. How it's built is in `notebooks/design.md`, and the evidence it rests on is in `notebooks/validation.md`.*

## Intent

The six success criteria in `CHARTER.md` are shown, milestones 1 to 6 and the cloud milestone among them. What agent-programs has to show now is the hard part: that a program works and is usable. An owner defines goals and shapes a charter, and the program carries the work for months, with judgment at every level, staying on track without being micromanaged. The owner sees and steers it with little attention, from a UI they actually use. Its work is evaluated as it goes. Running agents in containers is what a platform company already knows how to do, so the cloud path stays as built and isn't where effort goes. agent-programs stays a proof of concept and a place to learn what makes long-running agent programs work, not a product or a service.

Where effort goes, in this order, and why:
1. **The owner runs githost from the UI.** If the owner doesn't use it, it isn't usable, and every other improvement goes untested by the person it's for. Sign-in no longer gets in the way (`pnpm ui`, a token that survives restarts); next is whatever the owner still has to leave the UI for.
2. **Programs start from inherited memory:** the template and program-defined roles, so judgment and what earlier programs learned arrive with every new program (being wired in).
3. **The program-eval,** so a program's process is evaluated as it runs, at a cost the owner can see.
4. **A program that isn't software,** to test the template, the roles and the eval where githost can't.
5. **githost keeps running,** for months, as the evidence for all of it.

Later, agent-programs becomes a program it runs itself. Not yet: running itself before the program-eval exists would mean depending on the platform with no way to see whether its process is working. The program-eval comes first. The template, roles and eval have to work on other programs before agent-programs runs its own development through them.

The milestones' fixture (one program repository and one deliverable repository, `pkg`) stays the scripted check for the platform's flows.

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
4. **Cloud.** *Done December 9: `fixtures/runs/m4-2026-12-09T07-48-30.*`.*
   - **Builds:** the cloud backend; the relay, a Worker the daemon connects out to, which carries MCP and git (E21); identity by session id; and the `program-mod`'s marketplace and setup script in the program repository (E14).
   - **Live run:** milestones 1–3's flows with a cloud worker, then with a cloud project lead and worker. No container holds a credential.
   - **Needed first:** a cloud environment whose network reaches `workers.dev`. The owner set the default environment to Full on December 9.
5. **Demonstration.**
   - **Builds:** the UI's five views.
   - **Live run:** milestones 1–3's flows, followed in the UI as they happen.
6. **Functional test at scale** (*was the capstone*). *Done December 9: `fixtures/runs/capstone-full-2026-12-09T05-02/`.* Milestones 1–5 prove the mechanism on a fixture built to be cheap. This runs it on substantial work for hours, at depth 0, 1 and 2. It shows the program functions under real load: leads choosing models and budgets, workers building something large, work landing on `main`, a midway steer, budgets running out. A single-deliverable benchmark can't show what programs exist to do, which is many disparate parts that have to agree. That is the capstone, below. *Renamed December 9, at the owner's request.*
   - **The program:** build a JavaScript engine in Rust, scored against test262, TC39's official ECMAScript conformance suite. The engine is the deliverable, in its own repository. *Changed December 9:* the first choice, a SQL engine scored against sqllogictest, was ended by its pilot. One Opus 5.5 session wrote a 3,200-line engine passing 99.93% of the hidden slice in nine minutes for about $3. A benchmark one session saturates can't tell the arms apart (`notebooks/build.md`, "the pilot ends the capstone as planned"). test262's surface is a parser, an interpreter and dozens of largely independent built-ins, far beyond what one session holds. That is the shape of work a hierarchy should parallelize. DuckDB's broader SQL suite was the alternative that would have kept a SQL engine.
   - **Scoring:** a random slice of the suite is held out from every agent and scored only by the harness. The result is the hidden slice's pass rate against tokens spent, as a curve.
   - **Arms:** the same task, models and budget, run three ways, which differ only in the daemon's depth limit:
     - depth 0: one long session working to its goal, with its own subagents
     - depth 1: one lead and its workers
     - depth 2: the full program
   - **Measured:** the hidden slice's pass rate against tokens; the owner-facing events and how much the owner wrote; wall-clock time; regressions that reached `main`; and how often the leads compacted.
   - **Steering:** midway through, the goal narrows or shifts to a part of the language that concerns some projects and not others: for example, from breadth across the built-ins to strict-mode and `async` semantics. The change should reach only the projects it concerns, and the effect shows in that subset of tests.
   - **How it's built:** the harness from the first choice carries over (`fixtures/capstone/`): arms as depth settings, a fixed hidden split, checkpoints whenever an arm's `main` moves, scoring sealed off from the hidden tests, and a stop before the account's weekly usage runs out. The engine speaks a JSON line protocol: the harness sends each test's composed source and judges the outcome, so no engine scores itself. A reference run through Node checks the runner.
   - **Usage:** not a constraint, the owner says: the full run goes ahead at $40 an arm with a four-hour cap. Its guard stops it cleanly at 97% of the account's weekly window, before a full window could fail every session mid-run. Program leads in harness runs have Remote Control off, so they don't notify the owner.
   - **Verified by:** each arm's event log, and a notebook entry comparing them. If the program doesn't beat the flat arm, that is the finding.

## The capstone, and the scale programs are for

*From the owner, December 9.* A program is many disparate parts that have to agree, not one deliverable with one test suite. sqllogictest and test262 are project-scale: they test whether depth helps on one large project, and can't test what a program is for. The target scale is something like a commerce platform better than Shopify. It would run on Cloudflare, be AI-native in how owners build their stores and how shoppers use them, have an MCP server for finding products, and take payments through Stripe. It would run Claude Code sessions in Cloudflare containers to make custom storefronts from standard components, and finding the line between agents' creative freedom and standards, accessibility and maintainability would be part of the program's own work.

We work up to it. What that scale needs from the platform marks the rungs:
- **Cloud agents** (milestone 4).
- **Several deliverable repositories** with interfaces their leads negotiate.
- **More than one login:** the owner has 14 accounts, so a daemon that spreads agents across logins becomes a real need.
- **Verification as a battery, not a suite:** end-to-end tests per part, accessibility audits, payments in Stripe's test mode, MCP conformance, a security review. Design quality is judged too, not by the owner but by review sessions scoped and prompted for it. Each looks at screenshots of the real pages at real sizes and scores them against a rubric. The owner keeps only the reserved calls: live payment keys, production deploys, domains.
- **Long horizons:** compaction, restarts and steering over days and months.

**The capstone:** a git host built for agents, on Cloudflare, with a UI for the humans who read and steer. The brief states the outcome and the agents' needs, nothing about the parts. Deciding *what* to build, and in what order, is the program lead's most important job, and this rung tests it. The needs:
- every change attributed to the agent that made it
- access scoped to what each agent should touch
- cheap clones of what an agent needs
- notifications an agent pulls when it is ready
- review as the way work merges

It is the first program with genuinely separate parts, and it comes before the commerce rung for three reasons:
- **It's what the platform needs:** push attribution (E18), sandboxed agents with no network, and cloud agents without an account-wide credential all reduce to git hosting. The program builds something agent-programs can then run on.
- **It has real oracles:** unmodified git clients cloning, fetching and pushing.
- **Measured material for the hardest part** (December 9). The owner's `gitworker` is a dead end: it hits Workers' subrequest limits. gitoxide (the `gix` crates, Rust, MIT or Apache-2.0) is the candidate. Checked on this machine at `gix-pack` 0.78:
  - `gix-hash`, `gix-object`, `gix-ref`, `gix-packetline` (git's wire framing) and `gix-pack` build for `wasm32-unknown-unknown`. `gix-pack` builds with pack generation on (object counting, delta compression, writing the pack a fetch needs), using its `wasm` feature and no threads.
  - `gix-protocol` doesn't build for `wasm32`: its client transports pull in Unix-only code. Its crate docs list the server side of upload-pack and receive-pack only as in-process plumbing, so a server is the program's to write.
  - Pack generation reads objects through `gix_object::Find`, one synchronous `try_find(id, buffer)`. Whatever reads from asynchronous storage, such as R2, has to load what it needs before generating a pack, or do the work in a Container. `git-hydrate`, the owner's tool for keeping large files in an object store, is also on offer.
  
  These are findings for the lead to weigh, not a design. `gitworker` isn't used at all.
- **The owner's constraints**, which go in that program's charter:
  - Git operations are in Rust wherever possible: compiled to WebAssembly in Workers and Durable Objects, native in Containers.
  - The binding limit in a Worker is memory for delta compression, not storage. The window of objects a delta search keeps outgrows a Worker's memory on any real repository. So Workers suit work that needs no delta search: streaming stored packs, reusing their deltas, refs. Delta compression, repacking and any pack that can't be served from existing ones belong in Containers.
  - Application functionality is TypeScript in Workers and Durable Objects.
  - The UI is Astro 7.4, rendered on the server, with islands of React where it has to be dynamic.
  - Current best practice throughout.

Running git on Cloudflare is the hard part. The owner asks for Workers and Durable Objects where possible, and Cloudflare Containers where a Worker's memory and CPU limits run out. Repacking, delta compression at scale, merges with conflicts, and diffs over long histories are likely there; refs that must update atomically suit a Durable Object per repository. Where that line falls, and how it moves as repositories grow, is the program's central decision. No brief can make it.

It is scored by a battery: real git clients against it, concurrent pushes to one repository, large repositories and cold starts against what Cloudflare charges, tests and accessibility audits of the UI, a security review of the scoping, and design review sessions on screenshots of the UI. The program's Cloudflare spending is billed to the owner, so its budget is a reserved call: the program proposes, the owner approves, and everything within it is the program's to decide.

**How it runs** (decided December 9, when it began):
- **One program, depth 2, on the real backends.** An Opus program lead with Remote Control, so the owner can watch and steer it from a phone or the UI. It has $150 of notional budget and a 12-hour cap. It is not an arm comparison: the functional test already showed depth can't be ranked on one deliverable, and this program is judged by what it builds.
- **Repositories:** the program repository, and one deliverable repository, `githost`. How to divide the work inside it, into crates, packages and Workers, is the program's call.
- **Development is local, on Cloudflare's own runtime.** Agents build and test against `workerd`, through `wrangler dev` and Vitest's Workers pool, with no Cloudflare credential. Deploying, and any Cloudflare spending, are reserved calls: they reach the owner when the program asks, with its proposal, and not before.
- **No Docker for agents.** A bind mount would let a container read anything on the machine, past the sandbox. So Container code runs as a native process locally, and the program decides how its local setup stands in for the Container binding.
- **Reach:** the Rust toolchain with the `wasm32` target, crates.io, the npm registry, a pnpm store and cargo home of the program's own, and the web for documentation (WebFetch and WebSearch), because Cloudflare's APIs move faster than any model's training.
- **The acceptance interface is the only part of the design the brief fixes.** The battery can only check from outside if it can start the host and create identities and repositories. The charter therefore fixes three administrator endpoints and a serve command, and nothing else.
- **The battery** runs on every move of `githost`'s `main`. It installs and serves the host, then drives unmodified git clients against it: clone, fetch and push; refusals for readers and outsiders; attribution of every ref update; concurrent pushes to one branch and to different ones; and a large repository, timed. Later checkpoints add accessibility audits and design review sessions on screenshots of the UI.
- **The owner's side:** the harness approves projects as the owner's standing approval, logged as the owner's. Everything else that reaches the owner waits for the real owner: reserved calls, and anything the program lead decides to ask.

**After it:** a smaller commerce program, digital products only, aiming to serve sellers better than Gumroad does. It is AI-native, on Cloudflare, with Stripe in test mode. Again the brief is the outcome. How far agents' creative freedom goes in each seller's storefront before the standard components take over is part of the program's own work.

## The template repository: inherited memory for programs

A program repository is a program's memory. A template repository that every new program's repository is cloned from is inherited memory: what earlier programs learned, carried to the next without a message. It holds, kept lean:
- a start-here for the program lead: the case for judgment, where decisions belong (breadth high, depth low), and the repository as memory, with their reasons. The lead's first task is to read what it inherited and cut what doesn't fit its program;
- reference charters for kinds of program (software, model development, research, business development, marketing, sales): what success is, what the deliverable is, what is typically reserved. The lead picks the nearest and adapts it with the owner;
- templates for kinds of project (development, design, product, review, performance, operations, a hosted service, documentation, support, marketing, sales, research, model development): what each is for, how it's staffed, what tends to work and how it tends to go wrong, as general practice with its reasons. They show a new lead what a program can do, and programs keep and extend them. Where each came from is in `notebooks/build.md`, never in the files;
- lessons inherited from earlier programs, distilled;
- structures that tend to work (notebooks, rounds, landing queues, what screenshots cost), as examples with their reasons, never requirements.

Roles live in it too, at `roles/<role>.md`: the prompt a session runs under, one markdown file per role. The template ships `program-lead`, `project-lead` and `worker`, which replace the platform's built-in guides. A program can rewrite them and define roles of its own (a design lead, a researcher). Only the program lead and the project lead mean anything to the platform, since the hierarchy and projects depend on them; every other role is guidance text. A lead names a role when it starts an agent, and the session loads that file from the program repository, so improving a role reaches every new session under it.

**Drafted** (`template/`, December 11): `START.md` for the lead's first hour; `roles/` (program lead, project lead, worker); `charters/` with six reference charters (software, model development, research, business development, marketing, sales); `lessons/inherited.md`; `STRUCTURES.md`.

**Wired** (December 11; notebooks/design.md, Roles and Repositories):
- A new program repository is a copy of the template, with the charter written from the owner's purpose and what the platform installs (the program-mod and its settings for cloud sessions). The test program and the capstones are founded this way.
- `spawn` takes a role, by default `project-lead` or `worker`, and refuses one with no file on `main`. Each session's prompt is its role from `main`, without its front matter, read again after each compaction, then a platform part no role can drop: the tools, messages, budgets, branches, the sandbox and the browser. The template's roles no longer repeat those facts.
- A program with no `roles/` on `main`, such as githost, keeps the platform's guides it started with, in `packages/daemon/guides/without-roles/`.

**Run live** (December 11, notebooks/build.md): a fresh fixture program's lead read all it inherited, landed the requested function itself, cut the template down to the program's size with each cut and its reason in `DECISIONS.md`, and reported, in three minutes and $0.98. Not yet run live: an agent started in a role the program defined, and a template met by a program large enough to keep its structures.

## The platform as a service

agent-programs becomes a complete product for running programs, open source under MIT, as githost and VizMode are: a Cloudflare application at its heart, run locally under Miniflare (`wrangler dev`) and deployed as a managed service on the owner's account, or self-hosted on anyone's. Agents' sessions run in pluggable runners: the local daemon, Cloudflare Containers running Claude Code or the Agent SDK, Claude Code cloud sessions, and Anthropic's Managed Agents where they fit. agent-programs is the layer above Claude Code and the Agent SDK (programs, their hierarchy, the repository as memory, governance, oversight, evals, the owner's experience), built on them rather than duplicating them, so every improvement to how sessions run improves it. Cloudflare Containers are the deployed default, as the local daemon is the local one, because the platform controls them completely: the image (toolchains, a browser, the program-mod installed), the sandbox, network policy and per-agent credentials, the process sweep, the lifecycle on the Domain's command, and where files and transcripts are kept. Anthropic's cloud sessions allow little of that, and stay a supported runner. It is built as a service, to the owner's backend conventions (the `backend` skills), because the daemon grew as a prototype: one class holding the gate, spawning, messaging, budgets, goals, roles and the process sweep, over one SQLite event store, with routes calling into it directly.

**Open questions it has to answer:** where a deployed program's repositories live (githost, the git host built for agents, is the natural home, which makes each product the other's sharpest test), and which model credential a Container runner uses (the owner's subscription token, or an API key, which the charter reserves; a managed service's customers bring their own).

**A Durable Object per program.** A program's state is small, scoped to the program, and single-writer, which is a Domain's shape. The composing aspect is the program (charter pointer, settings, owner); contributing aspects are agents, messages, goals, budget and metering, projects, roles, and the event log. The actor queue serializes what the daemon's single process serializes today.

**Split what must be local from what needn't be.**
- *Control plane, on Workers:* the Program Domain, and a Service entrypoint that knows the owner, agents (scoped tokens) and runners. Agents' MCP connections, local and cloud, reach it directly, which retires the relay.
- *Runner, on the machine:* what remains of the daemon, only what has to be local: starting and stopping Claude Code sessions, workspaces and the sandbox, the browser, the program's git repositories. It connects out to its program's Domain and carries out what the Domain asks.
- *UI:* the server-first Astro app, on Astro's Cloudflare adapter, rendering from the Domain, reachable from any device.

**Stages, githost running throughout:** (1) the Program Domain to the conventions, with the scripted milestones ported to it; (2) the runner against it; (3) the UI on Workers; (4) githost moved over once a fresh program has run end to end on the new platform. The current daemon serves githost until then.

What would change this: the event log outgrowing a Domain's storage pushes the log to D1 or R2, not the plan back to a local daemon.

## Evaluation: the program-eval

A program running for months, or indefinitely, is evaluated as it goes, the way a company is reviewed, not only at an end it may never reach. So evaluation is part of the platform, and its agent is a standing role beside the program lead: the **program-eval**. `notebooks/evals.md` is the reasoning about what it does: many small evals of decisions, steers and claims, found by search and composed up the tree, a lessons report with the weighted tree behind it, every finding linked to its evidence, revised with the owner.

**It runs periodically, not constantly.** Gathering evidence costs, so the program-eval runs on a schedule the owner sets, and whenever the owner asks, on a budget of its own so its cost is visible and doesn't compete with the program's. Each run is a checkpoint: the state of the eval at that point, kept, so later checkpoints build on earlier ones and the program can be seen over time. A program that ends gets a final one.

**It's about oversight and accountability, of the process.** Steering is about the deliverable and comes from the owner. The program-eval's feedback is about how the program works: judgment, delegation, decisions at the right level, the record's truth. It can raise concerns and give feedback to the program lead on its own, and it reports to the owner.

**It's strongly disinclined to instruct.** Feedback from an evaluator carries weight, and this repository's own history shows what weighty feedback does in a hierarchy: a remark becomes a directive, then a rule or a demolition. So the program-eval says what it observed, why it matters and how big it is, and leaves what to do to the lead. It gives feedback rarely, and holds back what the program is likely to catch for itself.

**What the platform does, kept simple:**
- runs the program-eval on its schedule and budget, with read access to the whole record: the event log, the repositories, the transcripts;
- lets it message only the program lead and the owner. That's a scope, like a credential: the program-eval can't spawn, commit to the program's repositories, or reach agents below the lead, which keeps it from meddling;
- keeps its record beside the program rather than in the program repository, so agents don't learn to write for it, with each checkpoint kept;
- records its feedback as messages from the program-eval, so feedback is a key event of its own, distinct from steering, and a later checkpoint can judge whether the feedback helped or caused thrash;
- captures what an eval needs and didn't have, all of which also serves oversight: who typed each message sent as the owner; the owner's Remote Control conversation with the lead; which version of its role and the charter each session ran with, by commit; transcripts kept as long as evals need them (built, below);
- shows the report and the tree in the UI, with every piece of evidence opening in the views that exist: the message, the transcript, the commit.

The program-eval's role belongs to the platform and the owner, not to the program's `roles/`, so a program doesn't shape its own evaluator. It isn't a mentor or a counselor; those would be other roles, built on evals if they're ever wanted. Agents logging decisions in a set form isn't part of it either: the decisions are in the record, and a form would be written for whoever checks it.

The owner's side of this repository has played the program-eval on githost, far more intensively than it should run, because the platform was being built at the same time. What it learned is in `notebooks/lessons.md`, the thrash included.

Sequence: the capture first, after the template wiring lands, since it touches the same code and serves oversight now. Then the program-eval itself, checked live by running it on githost, with the casebook built by hand as its calibration.

**The capture, built** (December 11; notebooks/design.md, Event log, and `fixtures/scripted/record.test.ts`). Each piece has the event shape the service's Program Domain will keep (notebooks/architecture.md), so it carries over by replaying the log:
- **Who typed it:** every act of the owner's carries `source`, the channel it came through (`ui`, `session`, `api`, `script`) and a tool's name. The daemon records it, so nothing depends on a caller passing `via`.
- **The owner's Remote Control conversation:** imported from the lead's transcript as the owner's `message.sent`, with `source.channel` `session` and a reference to the transcript entry. Imported rather than referenced, so the owner's acts are all in the log and the UI shows them unchanged.
- **What a session was given:** `prompt.composed`, with the program repository's commit, the platform's commit and a digest, whenever it changes and at each session's start.
- **Transcripts:** kept by hard link in `transcripts/<agent>/` in the program's folder, past Claude Code's 30-day cleanup, at no cost in disk; `transcript.kept` names where.

Not built, with the reasons: cloud sessions' transcripts, which are at claude.ai and would need fetching from there; compression, which hard links make unnecessary while Claude Code's copies exist; requiring `via`, since the channel already says a tool sent it and a name is a nicety; telling a relay of the owner's words from the owner's side's own observation, which only the text and the tool's session can; and the intent line at each steer, the owner's verdicts and repository snapshots, which are the owner's side's to write, not facts the platform sees. Not yet run live: githost's daemon takes the capture up at its next restart, and that run is the live check.

## Not built

- Shared ownership.
- Anything billed to an API key.
- **A git server that refuses a push out of turn,** as a ref permission the program configures, in the credential family. githost enforces its landing order with a script its agents run before pushing, `may-push.sh`. Before the script there were about three out-of-turn landings, each reverted cheaply, and none after it. Landing order is the program's policy, and git refs already give it mutual exclusion. Build this if out-of-turn landings recur and cost more than a revert, if a backend leaves agents no way to coordinate through git, or if the owner needs to act on the queue directly.
