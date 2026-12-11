# Concept: agent-programs

*December 8, 2026.*

## The idea

agent-programs lets Claude run a whole program, in the program-management sense: a development program, a model training program, a research program. A program is many related projects carried on over months, not a single task. We picture this as a feature a platform like Claude Code could offer natively.

A program is a collection of Claude Code projects, plus four things on top:

- a **program lead**, an agent accountable to the human program owner
- a **charter** that every agent loads
- a **program repository** that holds whatever the program uses to organize its work, separate from the deliverable
- an **explicit hierarchy** of agents, which carries escalations up and notifications down

Underneath sits one primitive: sessions that can start sessions, within limits the platform enforces.

The reason for all of it: the owner's attention is the scarcest resource. Each level uses judgment, decides what it is entitled to decide, absorbs noise, and passes up decisions with recommendations. The owner spends attention only where it matters.

Design principles:

- **Never delegate understanding.** Each lead stays accountable for knowing what is happening beneath it.
- **Use judgment at every level.** Information moves up and down the hierarchy, and each lead filters noise before passing it on.
- **The platform enforces only hard limits:** depth, concurrency, budget, reserved calls and credentials. Everything else is agent judgment. Conventions live in the charter as guidance, not as mechanisms.
- **Pull, don't push.** Agents ask for what they need when they need it. Messages point to changes instead of carrying them, and nothing an agent can know or ask for becomes a mechanism.
- **Keep messages small and specific.** A message is a short note plus references, pinned to git SHAs when precision matters.
- **Everyone writes, leads curate.** Every agent reads the program repository and commits to its project's branch as it works, without asking. What reaches `main` passes through the program lead.

### Judgment has to survive the hierarchy

Every one of those principles rests on judgment, and judgment is the thing a hierarchy of agents loses first. Claude is trained mostly as a single assistant serving one person, where deferring is the safe choice: follow the instruction, check before acting, do exactly what was asked. In a hierarchy that pull compounds. A lead turns a criticism into a rule and hands it down; the agent who can see the work obeys it instead of judging; a rule everyone obeys fails everywhere at once, silently, because compliance looks like done. Upward, an agent asks instead of deciding, and the questions land on the owner, the one resource the program exists to save. githost showed it on December 11, 2026: three rounds of design built from rules distilled from the owner's criticism were, in the owner's words, "the absence of a design", and the first page composed by a designer judging the whole screen was a design within the hour.

It can't be fixed with a rule, because "use judgment" decreed is one more rule, forgotten at the first compaction or obeyed literally. It has to be understood: the platform makes the case, with its reasons and its evidence, in what every agent reloads every session and after every compaction (its role guide, in the system prompt, and its program's charter), and writes those as purpose and reasons rather than prohibitions. Whoever briefs, steers or relays does the same: pass on what was noticed and why, not authority. Keeping judgment alive through the hierarchy is part of the platform's job, as much as enforcing its limits.

Judgment also decides where a decision is made, by where its context lives. Some decisions need breadth (what the program is for, what to spend, what goes out into the world, what crosses projects), and breadth sits high: the owner's reserved calls are reserved because they need more context than any agent has, which is also why the owner can hand one down when an agent has enough. Others need depth, specialization and a close look at the work, and depth sits low. Most decisions split: the why and how much high, the how low. githost's design failures were both decisions at the wrong level: depth questions pushed up to the owner, and leads' breadth, written as rules, deciding depth it couldn't see. Breadth can still reach the depth without the decision moving: an agent asks the level above for context and advice, then decides where the expertise is. "Here is what I decided and why; what am I missing?" draws on the owner's breadth; "does this look right to you?" hands the decision up.

## Structure

### A program is a collection of Claude Code projects

The project level is Claude Code's Projects, taken as given. A project's coordinator is its project lead, and its threads are its workers. Its memory, instructions, environment and repositories stay as they are. agent-programs builds only what goes above and between projects: the program lead, the charter, the program repository, and the hierarchy that connects them.

- **Program owner (human):** writes the charter, sets the budget, keeps the reserved calls and approves new projects.
- **Program lead (Claude):** owns the program and answers to the owner. It curates the program repository's `main` branch, creates new projects for the owner to approve, and makes the decisions the charter delegates to it.
- **Project leads (Claude):** each is a project's coordinator. It owns the project, decides within that project's budget and the charter, and curates the project's branch of the program repository.
- **Workers:** a project's threads. They do the work, and report to their project lead.

The program lead creates new projects, and the owner approves them out of band. Approving a project is the right granularity for human oversight. Approving individual workers would be far too much.

### An explicit hierarchy

The agents form an organization, and every agent knows its place in it: its supervisor and its direct reports. This is different from subagents, which live inside a single container. The hierarchy spans sessions across the whole program.

- **The platform holds the org chart.** The spawn gate records who started whom, so the chart is platform data. It is never committed to the program repository.
- **An agent learns its supervisor and its goal at start.** Its brief says who it reports to and what it is working toward, and it keeps working until the goal is met. The owner sets the program lead's goal, and each lead sets its reports' goals. Steering means changing a goal.
- **An agent asks for the rest.** A `whoami` tool returns its supervisor and direct reports, the way an agent can list its own subagents. Since the platform holds the answer, compaction can't lose it.
- **Reassignment is a first-class operation.** When a lead retires, its supervisor reassigns its direct reports, to a successor or to itself.

## The charter

The charter is what makes an agent part of the program rather than just a session with a task. It holds:

- **Purpose:** the goal, and how success is measured.
- **Reserved calls:** decisions only the program owner makes.
- **Guidance:** the program's conventions, applied with judgment.

Every agent loads it, whatever its rank. Even a single worker needs to know what it may not do on its own. Because every agent pays for the charter, it should be short, identical everywhere and loaded early, so agents share as much of their cached prompt prefix as they can. Everything else in the program repository is read on demand.

The platform also gives each role a short guide: what a good program lead, project lead or worker tends to do, such as how a lead curates its branch, when it reports and how it filters what it passes on. The guides are best practices, not rules. Nothing checks them, and where a program's charter or a lead's judgment says otherwise, those win.

The charter isn't configuration. The program's hard limits, such as depth, concurrency and budget, are platform settings the owner makes, and an agent asks the platform for its own.

## The program repository

**The program repository is the program's memory, and the medium its agents work together through.** Sessions end, compact and restart, and whatever lived only in a context window or a message is gone with them. What is committed here persists, and every agent, and every later session, can read it without anyone sending a message. That is what makes long-term work by many agents possible at all, and everything else in a program rests on it. So committing to it must cost as little as possible: agents commit as they work, without asking or announcing it, and supervisors pull.

It holds whatever the program uses to organize and carry out its work: the charter, plans, status, findings, decisions, skills, tools, scripts, anything. The one thing it never holds is the deliverable, which lives in its own repositories and is referred to by SHA, so the deliverable stays clean while the program's working state churns.

**How a program uses its repository is its own decision,** made by its leads with judgment and guided by its charter. One program might track its issues there, another keep experiment logs, another build tools nobody planned. Agents given a repository like this invent their own systems and methods, and every program is different, so beyond a branch per project, the platform prescribes nothing inside it. Because the repository is versioned, everything in it is reversible, issues included, unlike in an external tracker. That is what lets agents act without asking: as long as history can't be destroyed, there's little in a git repository that can't be undone.

Every agent can read it, and every agent writes to it. Each project gets its own branch, and the hierarchy decides what reaches `main`:

1. **Agents commit to their project's branch as they work.** Workers are its main writers: they commit what's worth keeping as they go, notes, findings, measurements, decisions and their reasons, dead ends, tools, written for whoever comes next, and tell no one. Committing here costs less than committing code anywhere. The branch is the project's working record, and it's how understanding moves up without anyone having to write a report.
2. **Project leads pull their branch and read it.** The branch is how a lead stays accountable for understanding its project. It commits to it too.
3. **The program lead pulls the project branches periodically and curates `main`.** Nobody asks it to merge. It decides what reaches `main`, when, and never has to sift through tiny status changes from individual workers.
4. **Projects merge `main` back.** After the program lead merges, each project branch merges `main` back in, so projects see each other's work at the program lead's cadence.

This keeps one project's noise from constantly interfering with another's. It follows the Linux kernel's maintainer model: subsystem maintainers keep their own trees, and the top pulls from them at intervals. The program lead may have subagents pre-review a batch, but the merge decision is its own.

## Information flow

The hierarchy carries information both ways, and each lead's judgment filters it at every level.

### Escalation goes up

Requests travel up the hierarchy. At each level the agent either decides or escalates.

- **Authority comes from budget and the charter.** A project lead approves anything within its project's budget and the charter, such as starting more workers, without asking anyone.
- **The program lead works across projects.** It can move budget between projects and create new ones for the owner to approve.
- **The owner sees only what needs them:** reserved calls, anything beyond the program's budget, and new projects.
- **Escalations carry decisions, not raw events.** Each level adds its recommendation on the way up. What reaches the owner reads as a decision to make, for example: "Project X wants more budget for Y; the program lead recommends yes because Z."

### Notifications come down

When the program repository changes, the agents who need to know are notified, also through the hierarchy.

- **Notifications are filtered at every level.** When the program lead merges into `main`, it notifies only the project leads the change concerns. They in turn notify only the workers who need to know.
- **Notifications point to changes rather than carrying them.** A notification gives the merge commit and a line on why it matters to this recipient.
- **Recipients pull when ready.** Each agent pulls the program repository at its own convenience, and knows exactly which diff to read.
- **Periodic pulls are a backstop.** Any lead or worker can also schedule a periodic pull. This catches anything a lead's filter missed, without every agent polling constantly.

### Messages are notes plus references

Agents use the platform's own messaging, and any agent can message any other. A message works best as a short note plus references, pinned to a SHA when precision matters. That is practice the role guides teach, not a format the platform checks.

```
note: eval harness changed; rerun baselines
ref:  program@3f9c2e1:projects/evals/STATUS.md
```

- **Communication stays cheap.** Messages are small, and the repository carries the detail.
- **Each recipient chooses how much context to take in.** It might read one file, grep or read a full diff.
- **Messages can be checked.** The recipient reads the source instead of trusting a summary, and the SHA guarantees everyone reads the same version.

## Primitives

### Sessions that start sessions

Today a Claude Code cloud session can start another cloud session only by carrying the user's full account login, or by firing a scheduled task's API trigger. A program needs this as a first-class primitive.

- **Scoped capability:** every agent can start sessions inside its program and nothing else.
- **Enforced limits:** the platform enforces depth, concurrency and budget. Anything beyond those limits goes up the escalation chain.
- **The org chart is recorded:** the gate records the parent and child.
- **Handles:** spawning returns a handle the parent can check, message and stop. The child reports its result by message.
- **New sessions start oriented:** a new session loads the charter, and its brief names its supervisor.

```
h = spawn(brief)   # child reports to me
# it messages me its result; I can message it, check it, or stop it
```

### Governance

The platform enforces the hard limits and nothing else:

- **Depth, concurrency and budget,** with budgets nested from program to project to agent and metered live
- **Reserved calls,** which only the owner decides
- **Scoped credentials,** so no account-wide login ever reaches an agent

It also keeps an **audit log** of every spawn and every merge.

## Projects and programs

The project level is Claude Code's Projects, in public beta since September 2026, and the design builds on them as they are. A project is one long-running coordinator conversation. Claude in that conversation starts threads and tracks them. Each thread is a full session, in the cloud or on the owner's machine through Remote Control, working on its own branch and reporting back to the coordinator. Project memory is a set of files Claude writes and every cloud thread reads. Project instructions reach every thread. The project also has a cloud environment, scheduled tasks, and an overview of which threads need the user.

A program composes projects under a program lead. It adds what one project lacks:

- **Depth.** A project has one level: a coordinator and its threads. A thread can use subagents, but it can't start threads. No agent can create a project, and projects can't be linked to each other. A program is projects of projects, and agents start them within limits.
- **Knowledge across projects.** Project memory belongs to one project, and Claude writes it without review. The program repository is a reviewed, versioned record that every project reads, which anyone can check at a SHA.
- **Enforced limits.** A project's limits on its threads are instructions Claude follows, not caps. Usage is reported per thread but not budgeted. A program nests budgets, depth and concurrency, and enforces them.
- **The owner's attention.** A thread's permission prompts wait inside that thread for the user, so the user remains the project's last line of approval. A program's levels decide what they're entitled to decide, and only the hard limits reach the owner.

A program becomes necessary when the human has become the layer that connects the projects. That happens with more streams than one coordinator can understand, projects that depend on each other's findings, work that runs for months, or limits that must hold across many agents.

Several of the program's primitives would serve ordinary projects on their own:

- **Sessions that start sessions:** a coordinator or a thread starts threads within enforced limits, with no account-wide login, and an agent can create a project.
- **Goals set by the parent:** a thread starts with its goal, not just its brief.
- **`whoami`:** a thread asks the platform who started it and whom it started, so compaction can't lose either.
- **Nested budgets, metered live,** for every thread, local or cloud.
- **Out-of-band approval** of the few true hard limits.
- **An event log** of what the platform did: spawns, goals, limits and merges.

## Scope

Shared ownership of programs among several people is a platform-wide problem, orthogonal to this design. We assume a single program owner.

## Open questions

| Area | Question |
| :- | :- |
| Charter | How much autonomy should the default charter grant before escalation applies? |
| Program repository | Does curating `main` make the program lead a bottleneck as projects multiply, and how much pre-review can it safely delegate? |
| Pricing | As a product, is a program priced as a budget envelope of its own, or does it draw on plan limits like any session? |
