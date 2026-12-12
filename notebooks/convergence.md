# githost as the home of agent programs: a proposal

*Superseded in part on December 12: githost's VISION.md now carries the direction and the path (V1–V12), the model has six mechanisms (hooks added), and a program is a repository whose projects are places in it, which replaces section 4 below. What githost must do to take over each piece of agent-programs is in handover.md. The rest stands as the reasoning.*

*December 11–12, 2026, the owner's side. The owner's decision: the product is githost. This began as a proposal and is now the direction, shaped with githost's lead and product lead, whose decisions (the five mechanisms, the sentence, conversations in git) are recorded in githost's product notebooks and VISION.md.*

## The claim

**githost is where people delegate work to agents and stay accountable for it, and git is what makes that safe.** githost-product's VISION.md argues the first half for software teams. This proposal takes the second half seriously and follows it all the way: if every change is versioned, attributed and revertible, a person can give agents far more autonomy, because nothing they do is beyond undoing. That's true of a model's training configs, a research study's notebooks, a campaign's drafts and a program's own plans, not only of code. Version control is general safety, and a host built around it is the natural place for long-running agent work of every kind.

agent-programs proved the rest of the premise. A program is many related projects carried on over months, as a hierarchy of agents with one owner, and it works when its repository is its memory and every level exercises judgment. Look at what it had to build by hand around that repository: a git server with hooks that keep `main` moving forward, messages and inboxes, a hierarchy with budgets, goals, approvals, a landing queue, a record of every act, a UI for the owner. That's a small git host, and githost has been growing into the same shape from the other side.

## What converges

Almost every piece of agent-programs is a githost primitive, existing, planned or natural:

| agent-programs | githost |
| :- | :- |
| The program repository, its branches, the hooks keeping `main` forward, archived tips | Repositories, branch protection, refs kept on rewrite (exists) |
| The program, its projects and their charters | Projects, nested: a project has sub-projects, and its charter is its description or a file in its repository |
| The program lead, project leads and workers | A project's lead agent, its sub-projects' leads, and the other agents working in a project (V2's agents owned by agents) |
| Messages, inboxes, delivery to stopped agents | Mentions, the inbox and feed, hand-back on retiring (exists, V2) |
| Goals | Issues with a status section, sub-issues rolling up (V6, decided) |
| Reports and briefs | Comments, and the issue as the brief (V6) |
| The landing queue | The merge queue (V1, in flight) |
| Steering and the owner's approvals | Conversations, reviews, policy, the steering view (V4) |
| The event log and provenance | Provenance on every line and act, the feed (exists) |
| Roles, the template, inherited memory | Files in the repository; a repository template a program starts from |
| The owner UI | githost's UI, the steering view first |

What doesn't converge yet is the part that runs agents. That's where githost is reimagined beyond VISION.md.

## What githost adds

### 1. Runs, of which CI is one kind

CI is important, but "continuous integration" names one trigger and one purpose, which is historical. The primitive is a **run**: something executing as a principal, somewhere, for a reason, leaving a record.
- **What starts it:** a push, a schedule, an assignment or mention, a person, another run.
- **Who it runs as:** an agent or a workflow, under a grant, so it can do only what it was granted.
- **Where:** a Cloudflare Container by default, because githost controls it completely (the image, the network, credentials scoped by the grant, the processes, where transcripts and logs are kept); or a runner on a person's machine, Claude Code cloud, or Anthropic's Managed Agents, registered the way a self-hosted runner is.
- **How long:** until done, or long-lived, sleeping when idle and woken by a mention or an assigned issue.
- **What it leaves:** logs, outputs, cost, and for an agent its transcript. A commit is a property of a run, not its definition: a CI run records the commit it checked, which is what makes a check witnessed rather than claimed, and an agent run records the commits it produced.

A CI job, an agent session, an eval, a benchmark and a scheduled task are all runs, in one list, with the same logs, cost, grants and runners. GitHub Actions workflows keep working as one way to define runs.

### 2. Budgets as a general primitive

VISION.md already rolls CI minutes and storage up the delegation tree. Generalize it: a **budget is a grant of spend**, given down the same tree as authority and narrowing the same way. It covers whatever runs cost: model usage, container time, CI minutes. An agent whose budget runs out pauses, and the agent above it hears, exactly as agent-programs does now. The person sees what each branch of their work cost. githost.ai's plans then price what githost hosts, while budgets govern what agents spend, which keeps those two questions apart.

### 3. The plugin: githost for Claude Code

A githost plugin for Claude Code, with an MCP server: what agent-programs' `program` server and program-mod are today, pointed at githost's API instead of a daemon. Running a program is simply the canonical way of using it.
- the agent's identity, its project and its place in the tree, from its grant;
- for a lead: starting agents in its project, and, where the parent project permits, starting sub-projects with their own leads;
- issues as goals, mentions and comments as messages, delivered into the session as they arrive;
- funding, stopping and retiring;
- metering the session's usage against its budget.

It calls only the user's own githost, so it's first-party in the sense Anthropic's MCP directory asks for. Any Claude Code session, anywhere, becomes a githost agent by installing it. Its tools also present **interactive views inline (MCP UI)**: an approval with what's being approved, a choice between directions with each shown, a design to look at, a run's evidence. A person decides in the conversation with their lead, not by switching to another app. That's what keeps steering conversational, and views do what elicitations can't, since an elicitation asks for a value without showing what's being decided.

### 4. No programs, only projects

There's no separate idea of a program. There are **projects**, as on GitHub, and a project can have **sub-projects**, so they form a tree. What agent-programs calls a program is a top-level project with a lead and sub-projects under it. One concept, nested, is simpler to think with than two, and it scales up and down: a person tracking issues uses a project the way they use one on GitHub today, and a months-long effort is a tree of them.
- **A project may have a lead agent, or not.** Without one it's issue tracking, people's or agents', as the user wants. With one, the lead owns the project: its goal, its work and its agents.
- **The lead is the agent you primarily talk to, and it starts with the grants you delegate.** When you start a project's lead, you delegate some of your capabilities (start agents, start sub-projects, spend, merge, approve) and say which of them it may delegate further. That's all a lead is: special in its name and in being the project's point of contact, not in its mechanism. Delegating shares a capability rather than handing it over, so a lead that shares its load keeps its own powers. One lead per project is a deliberate design choice, for usability, control and alignment: one place to talk to and one agent accountable for the whole. When the conversation is more than one agent can carry, the lead shares part of it with another agent while staying the one you talk to. And the lead is the root of every grant in its project: because each delegation keeps its provenance and revocation cascades, everything any agent in the project may do was delegated through the lead. A new capability goes to the lead, which passes it on; taking one away from the lead takes it away everywhere it was passed. That makes the lead the one place a person controls what agents in a project can do.
- **Other agents work in a project like threads in a Claude Code project:** sessions on its issues, each with its own context, sharing the project's repository, issues and conversation.
- **Memory lives where the project keeps it:** a repository of the project's own for its plans, notes and decisions, with branches for its sub-projects or repositories of their own, up to the lead. The charter is the project's description or a file in that repository. Roles are files there too, and a project starts from a template repository holding reference charters, roles and kinds of project.
- **Visibility follows the tree:** a person sees their projects and everything under them; a lead sees its project and its sub-projects.

### 5. Evals as a host feature

An eval of a project, and of everything under it, belongs on githost, because githost holds the whole record: every act attributed, every change versioned, every conversation, every run's transcript and cost. An eval is a periodic run of its own, outside the program's hierarchy, with read access to the record, producing a review whose every finding links into githost: the pull request, the comment, the line, the session. Its feedback to the project's lead is a comment with its own kind, so later checkpoints can judge whether feedback helped. This is a differentiator no git host has. GitHub can show what happened. githost can show how well the work was led.

## The few mechanisms

> **Projects hold the work, grants say who may do what, runs do it, conversations steer it, and git keeps every step, attributed and undoable.**

That sentence, settled with githost's lead and githost-product on December 12, is the mental model: a developer can repeat it and picture when to reach for each part.
1. **Projects:** places that persist and nest, holding the memory repository, the people, the lead and the root grants. An org is a root project. Issues are goals within a project, not the project itself.
2. **Grants:** who may do what, held by people and agents, narrowing as they're delegated, delegable only where allowed, revoked with everything below. A grant's object is a place, a ref, an amount or an external resource, under a small, closed vocabulary of conditions. Each grant reads as one English sentence. Budgets are grants with an amount. Environments, approvals and protection are grants over external resources or with conditions.
3. **Runs:** anything executing as a principal: CI jobs, agent sessions, evals, schedules. Runs githost hosts are witnessed; runs elsewhere are reported, and the record says which.
4. **Conversations:** where people appear as people. An issue is a conversation about what's wanted, a pull request one about a proposed change; reviews, mentions and delegated decisions are turns in them, and they're how agents are steered while they run.
5. **The record:** git and provenance, which make everything above attributable and undoable. Provenance, the feed, search and the steering view are the record seen from where one stands.

Programs, leads, landing queues, approval rules and roles are ways of using these, not mechanisms of their own. A lead is a convention: the agent a project names as its point of contact, holding the project's root grants. Each new feature should be checked against the five: if it can't be expressed with them, either it's genuinely new or it's a special case to avoid.

This is also the product's coherence. Agent products tend to grow one capability at a time, each with its own settings and reach, until nobody can hold the whole in their head. On these five, the usual capabilities are compositions, a person learns five things rather than fifty, and every capability works with every other because they share one set of grants and one record.

## What stays agent-programs

The bootstrap, for as long as githost needs building. Its daemon keeps running the githost program on the owner's machine, and its record keeps feeding the lessons, the template and the evals. As githost grows each primitive above, a piece of the daemon retires, the way VISION.md's steps each retire a piece of the program's hand-run machinery. agent-programs then becomes the plugin, the local runner and the template, living in githost's codebase or beside it, and the daemon's last job is to hand githost's own program over to githost.

The separate Cloudflare service planned earlier today is stopped. Its first steps are kept on the branch `archive/control-stage1` in case any of it is worth carrying into githost.

## The path

githost-product's V1 to V6 come first and stay in their order, because each retires machinery the program uses now and each is a primitive the rest needs. After them, in this order:
- **V7. Runs:** CI generalized into runs, with agent sessions as long-lived runs in Cloudflare Containers and the local runner registering with githost. Done when one githost agent works on a githost issue from a container run, listed beside the CI runs.
- **V8. Budgets:** grants of spend down the tree, held by leads, metering from the plugin, pausing and the notice up. Done when a run that spends its budget pauses and its lead hears.
- **V9. The plugin:** agent-programs' tools against githost's API. Done when an agent in any Claude Code session joins a githost project by installing it.
- **V10. Projects with leads, and sub-projects:** a lead agent on a project, starting agents and, when permitted, sub-projects with leads of their own; a project started from a template. Done when a tree of projects, led by agents and started from the template, runs end to end on githost alone.
- **V11. Evals:** periodic runs over a project and everything under it, with read access to the record, findings linked into it, feedback to the lead as its own kind of comment.
- **Self-hosting:** githost's own program moves onto githost as a tree of projects, and the daemon retires.

## What I'm least sure of, and what's yours

- **Sprawl.** Each addition has to be a general primitive (runs, grants, budgets, templates), never a special case for programs. VISION.md's rule that grants only narrow is the model to follow.
- **Model credentials in container runs.** A run needs a model credential: the owner's subscription token for their own programs, and for githost.ai's customers, their own key or subscription. An API key is a reserved call, and how a managed service carries customers' credentials is a decision for you before V7 runs anywhere but your machine.
- **Work that isn't code.** githost has to stay comfortable as the home of a research or marketing project, whose deliverables aren't repositories, without growing a separate product for them. Versioning makes it plausible. The first non-software program will test it.
- **The template, roles and lessons** are agent-programs' most valuable output. Where they live once programs are trees of githost projects (a template repository, githost docs, or both) is a decision I'd make when V10 starts.

What I'd do now, if you agree: give this to githost's lead as the direction past V6, for githost-product to own and reshape, and keep agent-programs' own work to what the bootstrap needs. That means the UI's design system the owner uses daily, the capture for evals, and the template and roles, all of which carry into githost.
