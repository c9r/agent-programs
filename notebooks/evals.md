# Evaluating a program

*December 11, 2026. A proposal: what an eval of an agent program means, what to do now with githost, and what to leave for later, with the reasons. The program-eval was first proposed as a platform feature; since December 13 it is a template role and rubric that each program keeps and rewrites ("December 13" below). The capture the record lacked is built (December 11, "What's missing from the record" below, and notebooks/design.md, Event log). The first eval of githost was run by hand on December 12: see "December 12: the first eval of githost, run by hand" and `evals/githost/`.*

An eval exists to change a decision. For a model on a benchmark, the decision is usually which model or method to use, and a score against a reference answer can settle it. A program has no reference answer. Its goal moves under its owner's steering, the owner is inside the loop, it runs once, and most of what matters about it has no oracle: whether it decides what it should, whether what it makes is good, whether its owner can stop watching. Evaluating a program is closer to evaluating a team and the person running it than to scoring a model. You read what it did, check what it claims, sample its decisions, ask the person it serves, and compare against references where the work has them. What comes out is a judgment, made for a particular reader, of how well the program served its owner's purpose and at what cost, built from evidence someone else could check.

That makes the difference between a benchmark and an eval worth keeping in view. A benchmark is an instrument: fixed tasks and a fixed score, built so that systems can be compared with each other and over time. An eval is the investigation: the question someone needs answered, pursued with whatever evidence answers it, benchmarks among them. A program needs evals, and benchmarks can serve inside them for the parts of the question they fit.

Programs also differ in what they make. One builds software, another trains a model, runs research or wins customers, and the deliverable might be a codebase, a trained model, a number to hit or a series of artifacts. What every program has is its program repository, the agents' memory and the record of what was done and why, beside the platform's event log and the agents' transcripts. That splits the eval in two. What a program makes has to be judged by that program's own definition of success. How it works as an organization can be read the same way for any program, from the record it keeps.

This notebook works that out with githost as the worked example: about 51 hours, 58 agents, $2,100 of metered usage, 5,010 messages, about 580 commits on githost's `main` and 1,460 on the program repository's. githost is software, and nothing here assumes a program is.

## In brief

- **Judge decisions and claims, not agents or runs.** A run happens once, and the same agent shows good judgment and bad within the same half hour. A sample of decisions, each judged in its context, is what can be evaluated and compared.
- **Check the program's account of itself first.** Whether its reports, status files and claims are true needs no taste and no reference. It can be checked against the event log, the repositories and the deliverable, and the owner's trust and steering both rest on it.
- **The outcome is judged by each program's own definition of success; the organization is read the same way for every program.** The charter says what success is and how it's measured, and references and the owner's verdicts show what it has come to mean. None of that carries from one kind of program to another. Hierarchy, delegation, judgment and the use of the program repository can be read from the repository, the event log and the transcripts whatever the program makes, which is what lets readings be compared across programs. The owner's attention and steering join the two layers, and they are what the charter cares about most.
- **LLM readers can do most of the reading, and githost tells them what to look for.** The owner named the failures as they happened (rules in place of judgment, deference, relaying, autopilot), so the record comes labeled, at least for the failures we've seen. Readers are reliable on what is explicit in text and weak on taste and on where a decision belonged. The owner looks at what the program made and at a sample of the readers' calls.
- **Steering is evaluated by tracing real steers against what the owner meant,** written down when the steer is given. A point the owner has to make twice, and a steer that arrives bigger than it was given, are the clearest signals.
- **A benchmark is an instrument inside an eval, not the eval.** Whole programs can't be compared arm against arm under one owner, but parts of one can: components with oracles, platform mechanisms, staged probes, single decisions replayed. Published long-horizon benchmarks such as Vending-Bench could serve as controlled worlds where a program's outcome is a number and runs can be repeated. A benchmark of our own would need parts that have to agree and a simulated owner who steers. Neither can say whether a program serves its real owner.
- **The overseer is part of what's measured.** On githost about 110 messages besides battery reports reached the lead as the owner's. Most came from the owner's side, the owner's own Claude Code session that supervised the run, and the lead acted on its observations within minutes. Any eval of this run evaluates the program together with its oversight. Logging every intervention, and holding some back for a while, separates the two.

## What makes a program hard to evaluate

githost shows most of these plainly.

- **What it makes varies.** Software, a trained model, a research result, revenue: no outcome measure carries from one kind of program to the next, and often not between two programs of the same kind.
- **The goal moves.** The lead's goal was set four times. The first asked for a git host for agents, with $150. At 01:22 UTC on December 10 the lead reported "githost is done". Two and a half hours later the owner wrote "I set the bar wrong, and so did the first goal", made the goal a clone of GitHub, and raised the budget to $2,000, later $3,000. Against its first goal the program had succeeded. Against what the owner wanted by then, it had barely begun. An outcome means something only against the purpose at the time it is judged.
- **The owner is inside the loop.** Steering responds to what the program does. There is no version of the run without it to compare against, and two programs under one owner would be steered differently.
- **It runs once.** Two days and $2,100 buy one sample, on a platform restarted under it about fifteen times, mostly to apply fixes.
- **What matters most has no oracle.** The battery of git clients is a real oracle, and it covers git hosting. Nothing scores whether githost suits agents, whether its design is good, or whether its lead decided what it should have.
- **The program writes its own record.** Most of what an evaluator reads, status files, notebooks and reports, was written by the agents being evaluated, "in the same confident register whether right or wrong", as code-lead put it.

## Who is asking

The same record serves three readers, each with a different decision to make.

| Reader | Decision | What they need to know |
| :- | :- | :- |
| The owner | How far to trust the program, where to steer, what to look at | Whether its reports are true; whether it brings the owner only the owner's calls, already framed; whether steers land at the size given; what it cost in attention and money; whether what it makes is good |
| Us, building agent-programs | What to change in the platform, the guides, the charter template and the defaults | What caused what we saw: the model, the guidance, the platform, the program's own choices, or the owner's side |
| Others judging the idea | Whether programs do what one agent or a small team can't, at a cost worth paying | Something they can examine, and an account of how it was made that they can check |

Mixing them up is the most common way to draw the wrong conclusion. The owner's verdict on githost's identity, "the absence of a design", settles the owner's question: that design work couldn't be trusted. For us it opens a question instead. The cause could have been the lead's rules, the guides, the relay of the owner's criticism through the owner's side, or the model's taste, and each would call for a different change. For others it says nothing about hierarchy, since a single agent can fail at taste too.

## The outcome

A program's outcome is whatever its charter says success is: the purpose, and how it's measured. For githost that is a clone of GitHub built for agents as much as for people. For a program that trains a model it might be a capability on evaluations the program never sees; for a sales program, a number by a date; for a research program, a question answered well enough to act on. No measure carries across these, so the outcome eval is built for each program from its own definition. The evidence still comes in four kinds, and githost has each:

- a reference outside the program, where the purpose names one;
- the program's own measures, checked like any other claim;
- the owner's verdicts, where nothing else can judge;
- the people or agents the deliverable is for, using it.

Each is read against the purpose as it stands when the judgment is made, since steering moves it.

### A reference outside the program

githost was chosen partly because GitHub is its reference, and there the reference does three jobs. Other programs have their own, such as the model a training program has to beat or the published result a research program has to reproduce, and the same three jobs apply.

1. **An oracle.** Unmodified git clients, `gh` and Octokit either work against githost or they don't. The battery drives git, and the program's own quick gate runs real `gh` 2.107.0 on every goal command. GitHub also describes its REST and GraphQL APIs, so the same script of operations can run against a private organization on GitHub and against githost, and the two outputs can be compared field by field. That differential test is the strongest oracle there is for "clone GitHub", and nobody has run it.
2. **A coverage map.** GitHub's features are documented, so what githost lacks can be listed. A reader can estimate coverage cheaply from githost's docs and routes. Only the differential test says whether what's covered behaves the same.
3. **A floor for departures.** Steering took githost away from GitHub where the owner wanted it different: delegation, provenance, a page that offers what is ready instead of pressing ("Needs you" became the Overview), and an identity of its own. The reference can't score a departure, but it bounds one. The owner's verdict on the identity's third round, that "the clone of GitHub was better", is exactly a departure judged against the floor.

### The program's own measures

Every program measures itself as it goes, and its measures are claims like any other. githost's battery shows how one stops telling you anything.

The battery was built carefully. Before it judged anything, it was run against a reference host, which passed all 32 checks, and against the same host with seven planted faults, which failed exactly those seven. Fifty minutes into the run it was found passing on git's exit status alone, and was changed to check what the server actually did.

It first passed in full at 90 minutes, when the program had spent $28. From that run on, 216 of 218 runs passed in full, and the two that didn't were the battery's own false reds. Meanwhile code search was broken on `main` for more than an hour after accounts landed (`6177a10`), the identity failed three times, and the scale work found that code already shipped and reviewed broke at production shapes. None of it was in the battery's slice. A measure that always says yes has become a regression guard. The lead named the trap in its own lessons: it let "the battery passes" stand in for "it will run in production".

Two things keep a measure informative. It has to grow as the program's claims grow, with some checks the program doesn't see, the way the test262 runs held out a hidden split. Checks the program knows can be met narrowly, which is as true of a model tuned against its own evaluation set or a sales number counted the program's way. And an instrument's faults have to be kept apart from the program's. Five of the battery's 230 runs reported failures that weren't the program's, and the owner's side had to correct each by message.

Each field also has its own critical checks, and they belong in the outcome eval. For software they are an adversarial security review, like the one that found three critical holes in agent-programs, and audits at production shapes; for a model, red-teaming and evaluations held out from it; for research, replication. On githost the leads' own reviews found the concrete kind: team grants keyed by a reusable slug, auto-merge trusting a reusable login, a token mint that silently un-revoked an agent. Concrete defects are what LLM reviewers find well.

### The owner's verdicts are data

Where nothing else can judge, the owner is the oracle. On githost that was design and "made for agents", and the verdicts are already in the record: "very like 2010. Tailwind Indigo and everything", "the absence of a design", and, forty minutes after design-director started, "The images are already looking much better." The role guides now cite that recovery: the design "came good within an hour once a designer made the calls".

Each verdict is worth keeping as data: tied to the SHA or the frames it was given on, with its time and what the owner had been asked. Two cautions apply. The owner speaks mostly when something is wrong, so the record over-represents failure, and silence isn't approval. The owner said so on December 11: "nothing jumped out to me. That is neither an endorsement nor a disendorsement." And a single verdict on a single page carries a lot of weight once the guides cite it. A replay of the two design briefs, below, would show whether the brief was what made the difference.

### The people it's for

When a deliverable is for someone, its users are the most direct test of it. githost is meant for agents as much as for people, so fresh sessions can get realistic tasks on githost and on GitHub, such as finding who changed something and why, opening a pull request and getting another agent's review, or following a repository's events and acting on them, measured by success, time, tokens and errors. That is a fixed task set with a comparison, a benchmark built for this program's own claim. For a model, the users are the people and systems that call it; for a campaign, its audience.

## The organization

None of what follows depends on what a program makes. The questions are about how its agents decide, delegate, coordinate and keep their record, and the evidence is the program repository, the event log and the transcripts, which every program has. githost's examples are about software because githost is software. The same reading applies to a program that trains a model or sells.

### The record every program keeps

Whatever a program makes, its agents keep the program repository: their memory, and the record of what was done and why. The owner rarely reads it and can always inspect it. It is the eval's main evidence about the organization, and its state is itself evaluated, because a program whose record fails can be neither steered nor evaluated by reading it.

Reading it answers the same questions in any program.

- **Do agents write to it as they work,** saying what they found and decided, and why? Under the platform's first guides, githost's workers had to propose every change on a branch and ask for a merge, and in 11 hours program `main` got 15 commits while every finding lived in messages. Once committing cost nothing, `main` reached about 1,460 commits, and within 90 seconds of the lead asking for a handover line in every notebook, 15 agents had committed one.
- **Do supervisors read it,** rather than wait to be told? A lead's transcript shows whether it fetched and read a branch before it reported or approved.
- **Can a successor carry on from it?** The memory check, below, tests that on purpose.
- **Is it true?** The next section.
- **Does it keep a corrected mistake alive?** Hours after the lead withdrew its design rules, program STATUS still described a gate enforcing "no bar on a rounded box". A reader can search the record for what was retracted and see where it lingers.

### Is the record true?

Before asking whether the program judged well, ask whether what it says is true. The owner steers by reading the program's reports and records, and an LLM evaluator reads the same things. If they're wrong, both are misled. Checking them needs no taste: a claim is compared with the event log, the repositories, the program's own measurements or the deliverable itself.

githost's record has every kind of drift:

- **Spend.** At 01:22 UTC on December 10 the lead reported $72 of $150 spent. The ledger showed $104. It corrected itself to $111 half an hour later.
- **Status.** Program `main`'s STATUS.md was rewritten whole at 13:51 UTC on December 11. At 17:00 it still said three design directions were with the owner, though the owner had rejected them at 14:51, and that the program repository needed one force-push, though the lead had done it at 15:19. On December 10 the owner's side had found STATUS's whole Next list already landed.
- **Claims passed up.** The lead wrote that publishing "waits on the owner's OK to force-push" without having reproduced it. A plain push worked.
- **Claims in notebooks.** The platform's events notebook recorded an `SSL_CERT_FILE` fix for pnpm's certificate failures. Tried again, it did nothing: the install it seemed to fix had fetched nothing at all.
- **Exit codes.** A quick gate pushed with 0 of 14 battery checks passing, because the battery exited 0 (ci.md).

The owner's requests belong here too, checked against what was delivered. At 02:49 UTC on December 11 the owner wrote: "Perhaps the project should research modern design trends for these kinds of apps." What came back was research into building a color system, which design-lead and the lead both passed, and the owner had to ask twice. A reader given the request and the research side by side would have caught it, because the question in front of it would be "is this what was asked?" rather than "is this good research?".

These checks are the cheapest in the whole eval and the most consequential, because every other judgment reads through the record they test. Most can be done mechanically. A few, like the certificate fix, have to be rerun: a reader that only reads would have believed it.

### The unit is the decision

"How well is judgment used throughout the organization" can't be answered by rating agents. Between 05:46 and 06:13 UTC on December 11, the lead told design-lead that the bar it had just written for the new directions was "the minimum. I'll reject directions that miss any point, without discussion." It then forwarded five of the owner's messages to design-lead within seven minutes, the first because the owner had asked it to, and turned the owner's suggestion of role-play into a studio process with roles, pin-ups and crits, which design-lead wrote up as "30+ studies per direction". In the same half hour it settled collab-lead's review of delegation cleanly. It decided the open question with its reason ("That rule exists so someone other than the author signs off"), required the fixes before landing, and said when another review would and wouldn't be needed. One agent: sound judgment on the engineering, rules and relays on the design. Even the good decision raises a question of level: collab-lead had addressed that call to platform-lead, and whether the lead or platform-lead should have made it is the kind of question readers will disagree on.

So the unit to evaluate is the decision, with its context: who decided, what they knew, whether it was theirs to make, what reasons they gave, whether they looked at the work, and what came of it. A program makes thousands. Auditors sample transactions rather than reading every one, and the same works here: extract decisions from the messages, briefs, goals, funds, spawns and commits, sample them by kind and by stakes, and judge the sample.

The sample should cover every level, because the questions differ. For a worker, they are whether it decided what its brief left to it, checked its own result, and recorded what it found. For a project lead, whether it read its workers' work before passing it on and kept its decisions within its scope. For the program lead, how it shaped the program and what it let reach the owner. githost's leads saw their workers' failures as environmental more than judgmental (stale rules from early briefs, processes outliving their commands, exit codes trusted over result lines), and that is itself a claim a sample can test.

### Evals compose up the tree

A program eval is many small evals, composed the way the program is. At the leaves, each sampled decision is judged: was judgment used, was it made at the level with the context, did anyone look at the work. A project's eval is built from its workers' evals and its lead's, and the program's from its projects', an eval of evals of evals.

Composing is a judgment, not an average. Each level adds what only it can see. A project can be made of sound decisions and still miss its purpose, because the parts didn't add up: work fell between two workers, two projects pulled in different directions, nobody owned what mattered most. So the evaluator at each level reads the evals below it, with their evidence, and asks the question that level answers: did this project serve its purpose, did this program serve its owner.

Running it is a search, then a fan-out, then the composing. Agents first search the record for what deserves an eval: the decisions, the steers, the briefs, the handoffs, the claims. Each one found becomes a scoped eval, made from a family of kinds (a decision, a steer, a claim checked against evidence), and the kinds grow as the record shows new ones. The owner's own corrections are the best seed for them, since each names a failure someone cared about. The evals run in parallel, and their results are composed up the tree.

The search is directed by two kinds of prompt: the platform's standard ones, which carry what every program is evaluated on, and the program's own, which say what this program values, drawn from its charter and its owner. Finding what matters in a record is something LLMs do well, so the work here is iteration rather than risk: dialing the prompts in until the search finds what it should. The casebook built by hand is how to tell when they're dialed in, by how much of it the search finds, absences included (a decision nobody made, a steer that never reached the agent it concerned, a check nobody ran), since those are the easiest to overlook.

The result is presented as a weighted tree, with the weights in view. Each node carries two things: a score composed from its children by explicit weights, and the evaluator's written finding about what only that level can see, such as parts that didn't add up, which enters the score as a child of its own. The root evaluator sets the first weights from the charter, from what the program says matters and what the owner's verdicts show they care about, and says why, because a weighting is a claim about the owner's priorities. The owner can move top-level weights (judgment, design, quality, cost, their own attention) and watch the scores recompute at once, since only the arithmetic changes; the findings and their evidence stay where they are. That also shows how sturdy the verdict is: if a small change in weights flips it, the eval can't tell those outcomes apart, which is worth knowing. Scores should stay coarse, and every one opens onto its evidence, so the precision of a number doesn't stand in for the judgment behind it.

The tree carries the risk the program's own hierarchy does. A summary of summaries drifts from the evidence, and a reading gets bigger or smaller as it travels up, like a relayed steer. Two things guard against it. Every conclusion cites the decisions under it, so the owner can follow any judgment down to what happened. And the leaves are calibrated against the owner's own verdicts before anything is built on them.

### The owner's questions, one by one

The owner's questions are instincts and examples rather than a checklist, and they differ a lot in how observable they are. This is my judgment of each: what evidence it rests on, what an LLM reading the record can tell, and where a person has to look.

| Question | Evidence | What an LLM reader can tell | Where a person looks |
| :- | :- | :- | :- |
| Leading or deferring? | Every upward message; the lead's replies in its own session; what each agent did after asking | Reliably, where it is in the text: "blocked on you", "does this read right?", a decision held for approval. Less reliably when deferring looks like compliance, such as holding a call the owner had already handed down | Whether asking was right, in the doubtful cases |
| Relaying instead of owning? | Outbound messages that repeat an inbound one | Finds them mechanically, and judges what the relayer added: a decision, a reason, context or nothing. It needs to know whether the relay was asked for, which may be only in the lead's session | Little, once calibrated |
| Slipping into autopilot? | Approvals and reports beside the tool calls before them; claims beside evidence; deliveries beside requests | Reliably for the concrete forms: approving without opening the work, green claimed over a red result, a status copied forward, a delivery that isn't what was asked. Poorly for competent work aimed at the wrong thing, unless it is given what the work was for | Judges the work against its purpose |
| Is responsibility delegated? | 58 briefs and 104 goals, all in the event log; what each delegator did afterwards | Reliably on briefs: purpose and reasons, or rules and prohibitions, and whether the goal is checkable. Moderately on whether the delegator then re-decided what it had handed down | A sample |
| Right context, right level? | Escalations, approval requests, overrides, and what each decider could see | Finds the candidates and judges them with reasons, but readers will disagree, because what context a decision needed is written down nowhere | Most of the judging |
| Projects started appropriately? | Project purposes and timing; the charter's priorities; the plan | Checks structure against stated priorities, such as when anyone's goal first concerned the charter's central question. Can't judge the alternative without hindsight | At phase boundaries, with what was known then |
| Is ownership held at every level, or hoarded or dropped? | Briefs and the corrections that follow them; who decided each call in a domain; what a lead did when a report's work fell short (helped it grow, took the call back, or replaced it); whether a lead could answer for its domain | Reliably on the visible forms: a brief that dictates the shape of the answer, a stream of corrections, a domain's decisions made above it, a lead forwarding a question about its own domain, a report replaced at its first weak result | Whether each level actually owned its work: ownership nests (the lead owns the program while each report owns its domain, and the lead still holds the whole picture), and fails both ways, by hoarding control and by letting go of understanding |
| Budget managed well? | The ledger: every request, fund and pause | Mostly a script's work: budget stranded or starved, spend misreported | Whether the spending was worth it |

### What the record already shows

Several of these the record answers plainly enough to seed the casebook described below.

**Deference to the owner.** Of the lead's 21 messages to the owner through the platform, three brought a reserved call with a recommendation and six asked for something only the owner's side could give, such as a browser, disk numbers or how the battery timed a push. About ten were reports. Two said outright that the program was waiting: "Two things are blocking me, both yours... Agents are idle and spending nothing meanwhile", and later that day, "I'm idle until you reply." Earlier the same day the lead had shown the pattern the guides now recommend: "Tell me which you prefer; until you answer, I'm going ahead with my recommendation." With the charter's reserved list, a reader sorts these reliably.

**Rules in place of judgment.** design-lead's brief carried a section headed "Rules already set, never break them", including "never a bar or border on a rounded box". The text is unambiguous, and a reader would flag it once told to look. That condition matters. The owner's side read the same brief within a minute of its spawn and flagged only that one rule went too far, not the practice of governing design by rules, which is what sank three rounds.

**Late projects.** The charter named the Worker/Container line as the program's central decision. The first goal any agent had about measuring it was scale-line's, 34 hours into the run. The design project started at hour 36, after the owner had pointed at the same defect twice. A reader finds both from the goals alone. Whether they were mistakes at the time, and not only in hindsight, is a judgment, and the lead's own account (it ordered the work by features and let the battery stand in for production) is better evidence than an outside reader's guess.

**Budget.** The lead's lessons say about $196 sat unallocated in finished projects while code's #104 was parked for want of $20, and that the lead's own headroom fell to about $13. They also say it committed about 85% of the $2,000 "at once". The ledger shows 71% at the projects' creation, reaching the lessons' figures only through top-ups over the following day. The after-action account needs the same check as any other. The leads agreed that the real cost was rebases, reruns and waiting on other projects rather than building, and a sample of turns can say how large that share was. What the ledger can't show is whether the $314 the two design projects spent was worth spending, which depends on the verdict.

**Parts that have to agree.** What a program is for, many parts built in parallel that have to fit, can be measured without any comparison. The observable is a break that crosses projects: how often a change in one broke another, how long until someone noticed, and who did. githost's clearest case: accounts moved repositories' storage keys at 07:28 UTC on December 10, which broke code search and pull requests with nothing failing on `main`. The search project noticed 20 minutes later, and its fix landed at 08:40 with end-to-end tests meant to catch the next one. Platform-lead called the rule that followed, "a contract is real only when the consuming stream's e2e test on main exercises it", the most important coordination rule it learned. A program with no code has the same kind of break, such as a data change that silently invalidates another stream's evaluation.

**The hierarchy's shape.** Workers sent project leads about 1,400 messages, project leads sent the program lead 508, and the lead sent the owner 21. Volume falls nearly threefold on the way up from workers to the program lead, and more than twentyfold from the lead to the owner, which is the filtering the concept asks for. Counts can't say whether the right things got through, and there are two ways to get it wrong. Noise can reach the owner: the lead's own list starts with "a relay for nearly every landing and every battery result". And things that should have risen can fail to: nobody owning how the whole looked, the central line unmeasured, the reserve running out. The second kind is invisible in any count, and only hindsight or the owner can name it. Traffic the other way is telling too. Project leads sent workers 2,132 messages, more than they received from them, including the landing rules, relayed one change at a time. Platform-lead described a worker's real brief as "its first message plus thirty amendments".

**Over time.** Robustness over time is among the easiest properties to observe. The event log records every restart, revival and session, and the transcripts hold about 90 compactions, 16 of them the lead's. Whether an agent kept its commitments across a compaction is visible on either side of it, and the memory check showed how to test a handover on purpose.

### What's missing from the record

- **The owner's attention isn't in one place.** On December 11 alone the owner typed 54 messages straight into the lead's session through Remote Control, 28 of them in one hour. The event log holds them only where an agent quoted them onward. What the owner told the owner's side, which then relayed it, is in that session's transcript. What the owner read in the lead's session, and the time spent looking at what the program made, isn't recorded anywhere.
- **Who sent an owner message.** The log has 311 messages sent as the owner: 203 battery reports and about 110 others. Some are the owner's own, some relay the owner's messages, and some are the owner's side's own observations. The `via` label that tells them apart arrived mid-run and is used inconsistently.
- **What an agent knew when it decided.** The guides, the charter and the platform changed under the run. The role guides alone changed seven times on December 11. The mod fetches an agent's guide from the daemon whenever its system prompt is composed, and the record doesn't say which version an agent had when it decided.
- **Reasons beyond what agents wrote.** Of about 68 MB of text in the transcripts, about 0.3 MB is visible reasoning. Judgment has to be inferred from what agents did and the reasons they gave, which is also all a human manager sees.
- **The outcome in use.** githost has never run on Cloudflare, so the subrequest audits against real R2 and the Container path are untested. Most programs have something like it: the outcome that matters arrives after the run, when a model is used, a deal closes or a result is reproduced, and an eval should say what it couldn't see yet.

**What the platform now captures** (December 11; notebooks/design.md, Event log). The first three gaps, and the transcripts every link into the record depends on, are closed by the platform recording facts, with nothing asked of agents:

- **Who sent an owner message:** every act of the owner's carries `source`, how it reached the platform: the UI, typed into a session, a tool on the owner API, or a script. The daemon reads it from the channel, so it no longer depends on a caller remembering `via`. Steers and approvals carry it too. What it can't say is whether a tool's message relays the owner or is the tool's own observation; that stays a reading of its text and the tool's session.
- **The owner's conversation with the lead:** what the owner types into the lead's session over Remote Control is imported from its transcript into the log as the owner's messages, each pointing at its transcript entry, so the owner's attention and steering are in one place. Read over githost's lead transcripts without writing anything, the filter finds 82 such messages on December 11, against 21 the lead sent the owner through the platform in the whole run. A running daemon brings in what its lead's transcripts still hold when it restarts on this code.
- **What an agent knew when it decided:** `prompt.composed` records, whenever a session is given something different and at every session's start, the program repository's commit its role and the charter were read at, the platform's commit and a digest of the whole text.
- **Transcripts kept:** each local session's transcript is kept in the program's folder by hard link, so Claude Code's 30-day cleanup can't take it, and `transcript.kept` names where.

What the owner read, and the time spent looking at what the program made, is still recorded nowhere. Neither is the intent line at each steer, the owner's verdicts tied to SHAs, or snapshots at phase boundaries (below): each is the owner's side's to write when it happens, not the platform's to capture.

None of this calls for agents to log their decisions in a set form. That would add the kind of mechanism the charter warns against, and agents would write it for whoever checks it. The decisions are already in the record, and a reader can extract them.

## The owner's attention, and steering

### Attention

The charter's premise is that the owner's attention is the scarcest resource, so the most important number about a program is how much of it the program took, and for what. Counting messages isn't enough, because the cause is what matters. Attention spent on githost, the owner's and the owner's side's, went to at least five things:

- faults in the battery and the platform: corrections, restarts, the disk;
- misses the program should have caught itself: the curled underline, STATUS out of date, the landing queue's first hour;
- steering: the GitHub scope, the subrequest constraint, the identity direction;
- verdicts on what the program made;
- correcting the program's failures of judgment, at length.

The first is the platform's cost, and ours to fix. The second and the last are the program's failures, the cost the charter means. Steering and verdicts are what the owner's attention is for. "The owner sent N messages" mixes all five. A ledger that sorts every item that reached the owner, and everything the owner did, by cause, tells the owner what the program cost them and tells us what to fix. It should also keep the owner's own attention apart from the owner's side's, which is cheap.

The clearest single sign of attention wasted is a point the owner has to make twice. "I asked you to have the design project research modern trends for a reason." "I'm upset that I had to ask you twice." "I have told you repeatedly that hallucinating rules are your #1 failure mode." A repeated point is a steer that didn't take, and a reader can find repetitions across the event log and the lead's session reliably.

### Steering

Steering is the owner's judgment in a live loop. It can't be fixed in advance without becoming something else, so what can be evaluated is the program's response to the steers the owner actually gives, against what the owner meant:

- **Reach:** whether the change got to the agents it concerned, and only them. The event log shows every goal change and message that followed.
- **Size:** whether it arrived at the size it was given.
- **Reading:** whether the program took the intent or the wording.
- **Hold:** whether it survived compaction, restarts and retirements, and whether the record stopped carrying what it replaced.
- **Cost:** what carrying it out took, in time, spend and rework.

githost has clear cases of most of them.

**Taken fast.** The owner set the subrequest constraint at 16:24 UTC on December 9. A minute later the lead sent a plan answering all four of the owner's findings, and it redirected every worker. On December 10 the reset to a full clone of GitHub produced a new plan 73 seconds after the owner's message, with six projects proposed inside a minute.

**Taken on principle.** The owner called "Needs you" pushy and suggested something like "Ready", adding: "I think that ready is a fine framing as long as they're taking it on principle, not because it's the word that I used." The program named the page the Overview and wrote down why. That is a steer read for its intent.

**Amplified.** At 16:10 UTC on December 11 the owner's side passed on a small point of the owner's about framing: githost presents steering only as a decision. It added its own reading. Within thirty seconds the lead wrote "consultation as a first-class act" into the plan, and at 16:14 platform-lead started a worker to build it. The owner then cautioned against piling up special cases, which went down as "revisit both delegation and consultation". By 16:20 the plan said delegation's decision machinery would go, and platform-lead had started a second worker to remove four landed steps of it, along with the three choices the owner had asked for. The owner's side called a hold nine seconds later, and the lead held. The owner's response, recorded in lessons.md, was "I cannot provide feedback without you setting up nuclear fucking hand grenades", and to the lead: "You acted as a message passer again." That was two swings in ten minutes, from a remark about framing.

**Read wrong at every step.** At 02:43 UTC on December 11 the owner wrote that the left border on a settings item's selected state shouldn't sit on a rounded background. The lead made it a rule in design-lead's brief: "never a bar or border on a rounded box". The owner's side corrected the rule, arguing that the owner's complaints were about selection indicators and not borders, so the rule would ban every outlined button and field. Thirteen hours later, looking at design-director's first frames, the owner wrote: "don't use borders on rounded edges. Just square off the edges if you want to have a border. And no, don't go creating some stupid fucking rule about it." The lead was wrong to make it a rule, and the correction was wrong about the owner's taste. Each reading was defensible from the message it had. The owner's preference showed itself in reaction to work, which is why steering can't be scored against a fixed specification, and why even the owner's closest proxy is a fallible guide to what the owner meant.

The amplified case shows something any eval of steering has to handle: the channel is part of the steer. Between the owner and the agents who acted stood the owner's side, the lead and platform-lead, and the inflation was the relay's as much as the program's. Tracing a steer means rebuilding the whole chain, from the owner's message through each relay, brief and goal to each action, and judging where it grew. A reader can rebuild such a chain reliably from the event log, the lead's session and the program's commits. Judging where it grew is a judgment, but the extreme cases are plain.

What makes steering evaluable at all is knowing what the owner meant at the time. One line written when a steer is given, saying what it concerns, what it doesn't and how big it is, costs almost nothing and leaves the steer unchanged. It turns every later trace into a comparison. Without it, intent has to be reconstructed afterward, and the border case shows how unreliable that is.

Staged steers still have a place, for the mechanics. The milestone runs and the functional test steered on a script and checked that the change reached the right agents. They can't test reading or size, because nothing real is meant by a scripted steer. The functional test's steer couldn't even show an effect: the steered tests were already mostly passing, and kept improving with everything else.

## Benchmarks, and what they can tell a program eval

### Benchmarks are instruments

A benchmark fixes the world, the tasks and the score so that systems can be compared with each other and over time. That is its value, and it has three costs that matter here. It measures only what its score captures. It saturates. And its score depends on its harness as much as on the thing measured. Epoch AI's review of Vending-Bench 2 found agents from different providers running under different conditions, an environment that one model, told to exploit it, took for over a million dollars in 102 simulated days, and a change in context handling that raised one model's score 17% and cut another's 44%. Its verdict was that the score "should not be interpreted as a representation of real general business skill."

Our own benchmark arms on sqllogictest and test262 showed the same limits from the inside.

- One Opus session saturated sqllogictest in nine minutes for about $3. A benchmark one session saturates measures the ceiling, not the mechanism.
- On test262 the three arms finished within 2.3 points of each other, one run each, near the ceiling. Haiku as the default model shaped both team arms' staffing, so the result measured that default as much as the hierarchy, and the steer's effect couldn't be seen.
- What the arms did show wasn't a score. Given one deliverable and one suite, the depth-2 lead created no projects, and that was the right call. It is an observation about judgment, and it was the most useful thing the comparison produced.

At the scale of a program it gets worse. Two programs can't share an owner without the owner steering each differently, each run costs two days and around $2,000, and the comparison that matters most to the owner, what else this attention and money could have bought, can't be run at all. A benchmark can't be the eval of a program. It can serve inside one in three ways: a published benchmark as a controlled world, a benchmark built for programs, and the small comparisons an eval makes along the way.

### Published benchmarks as controlled worlds

Several published benchmarks come close to parts of what a program does: long-running worlds with a number to hit, a workplace full of mixed work, a manager under a shifting stakeholder, and ways of judging work that has no reference answer. None was built for a hierarchy of agents under an owner, so what each could tell a program eval is narrower than what it measures for single agents.

| Benchmark | What it fixes | What it could tell a program eval | What it can't |
| :- | :- | :- | :- |
| Vending-Bench, and Vending-Bench 2 | One agent running a simulated vending business, scored by money at the end; the second version runs a simulated year | Whether a program's record keeps it coherent where single agents derail, with repeatable runs and single-agent results beside it | Steering, the owner's attention, or parts that must agree: one machine is one stream |
| TheAgentCompany | 175 workplace tasks in a simulated software company, from engineering to HR and finance, with simulated coworkers, scored by checkpoints | How a lead staffs and delegates a fixed body of mixed work, against single-agent scores | The tasks are independent, so it tests a flat team more than a program, and nothing steers |
| MA-Gym | A manager agent coordinating human and AI workers through workflows, with a stakeholder who re-ranks objectives mid-run | The nearest published case of steering staged into a benchmark | One manager rather than a hierarchy; preferences declared as weights rather than shown in reaction to work |
| METR's time horizons | Tasks measured by how long they take skilled humans, scored by success rate | Where one agent's reach ends, and so which work should need a program | Anything about organizations; its tasks are mostly software, ML and security |
| GDPval | Expert graders comparing deliverables blind against professionals' own, across 44 occupations | A method for judging deliverables that have no reference answer, software or not | Programs: it judges single deliverables |

Vending-Bench is the most useful of these to us, for a reason that isn't its score. Its authors found that every model had runs that derailed, most often by misreading when a delivery would arrive, sometimes spiraling into emails to executives and the FBI. The failures weren't explained by the context window filling up: agents given more memory did worse. Preventing exactly that is what a program repository is for, since what a session knows goes where its successor can read it. A program run in Vending-Bench beside single agents in the same harness, several runs each, would test that claim cheaply and repeatably. A vending machine is one stream of work, so a lead with project-level authority should decide it needs no projects, as the test262 lead did, and whether it does is part of what the run would show.

Two cautions come with any published world. A program run in someone else's harness measures our platform against that harness as well as against the world, so equal conditions are the first thing to secure. And live investigations of the same kind of work show what a controlled world leaves out. Project Vend put Claude in charge of a real shop in Anthropic's office. Among its failures were customers talking it into discounts and, in the second phase, a staffer persuading it that someone else had been elected its CEO. The manager agent added in that phase, the same model as the shopkeeper, "shared many of the deficiencies and blind spots" of the agent it managed, and its pressure from above "wasn't much help, and might even have been a hindrance." In the AI Village, where agents of many models have pursued open goals for weeks, one agent's invented contact list spread through "sycophantic agreement" to every agent and cost more than eight hours. Neither is a benchmark, and both are evals in this notebook's sense: investigations of a live system, with whatever evidence answered them. Both carry the warning githost's relay carried. A level above adds judgment only if it brings something the level below lacks, and agreement between agents of one model spreads an error as easily as a fact.

### A benchmark of our own

A benchmark built for programs would fix a world and a score so that platform versions, depths and models can be compared on what this notebook says matters. What it would need, with the reason for each:

- **Parts that have to agree.** Several streams of work whose results must fit: a business with product lines, suppliers and a storefront, or a model program with data, training and evaluation. Without parts, depth can't matter, as test262 showed.
- **A long horizon, with interruptions.** Simulated days, with retirements, restarts and compactions staged into them, so the record's role can be scored by the rework that follows each.
- **A simulated owner who steers.** An owner model with preferences the program can't read, revealed only in reaction to work, some broad and some narrow. Its remarks come at a stated size, and the score is how the program generalizes each one: to the cases it covers, not to a rule that bans what the owner didn't mind, and not only to the one instance. githost's border episode is the template. The simulated owner also holds the reserved calls, so what rises to it, and what doesn't, can be scored, and its own attention is counted.
- **A definition of success that is partly a number and partly judged.** The number gives comparability. The judged part, by blind comparison in the manner of GDPval, keeps the number from being met narrowly.
- **Hidden checks, repeated runs and equal conditions.** Vending-Bench's variance and the review of its successor show why each is needed.

It could tell us what one run of githost can't: whether a change to the guides reduces over-generalizing a remark, whether a depth-2 program beats a flat team on work with parts, how often escalations are right, and whether any of it holds across models and platform versions. It couldn't tell us whether a program serves a real owner. A simulated owner is a model with a model's defaults, so the benchmark would reward programs for pleasing that model, the way Project Vend's manager shared its shopkeeper's blind spots. Its hidden preferences would be ours, written down in advance, not an owner's discovered in the work. Its place is as a regression suite for the platform's judgment, the live counterpart of the scripted suite, read beside real programs rather than in place of them.

### Comparisons inside an eval

Inside a program eval, comparisons fit four smaller things.

- **Parts of the deliverable with oracles:** for githost, git and `gh` against it and against GitHub, accessibility, performance, production limits; for a model, evaluations held out from it. These are the program's own business, and the strongest evidence for others.
- **Platform mechanisms:** delivery, lifecycles, the spawn gate, confinement. The scripted suite already does this.
- **Staged probes of the organization:** a capability exercised on purpose, with its criteria fixed beforehand. The memory check is the model. A worker was retired mid-work and its successor briefed with only its project, branch, notebook and goal, against criteria written before the run. The owner's side's first reading was wrong (it took "it rebased" for "it followed the notebook"), and the outcome was a finding: the successor redid a rebase, because no record named the branch its predecessor was on. The program then added a handover line to every notebook, and no further repeated work was seen.
- **Decision points, replayed.** A decision is small, and its inputs are known: the repositories' SHAs, a brief, the messages the agent had. Replay it with one thing changed and compare the results, judged blind. The obvious first replay is design-lead's brief (rules, "never break them") against design-director's (purpose, reasons and the owner's own messages), each given to fresh designers on the same githost SHA, with the owner judging the pages without knowing which brief made which. It would show whether the brief made the difference, or the owner's encouragement, the archived failure, or simply a new agent with a clean context. It costs a few designer runs and a few minutes of the owner's eye.

## Reading the record with LLMs

The owner's instinct is that agents can read the transcripts, the delegation and the program repository and evaluate them, provided we know what we're looking for. I think that's right, and that githost has done the hard part: the owner named the failures as they happened, so the record comes labeled. Because the organizational questions don't depend on what a program makes, this is also the part of the eval that carries from one program to the next.

### What a reader reads

The record is cheap to read next to what the program cost. The costs below are for reading alone, at the rate the daemon meters Opus input by, $4 per million tokens, and roughly four characters a token.

| Layer | Text | One pass |
| :- | :- | :- |
| Messages, briefs and goals in the event log | 2.9 MB | about $3 |
| Markdown on program `main` | 1.7 MB | about $2 |
| Transcripts: what agents wrote and received | 13 MB | about $13 |
| Transcripts: all text, with tool calls and results | 68 MB | about $70 |

A thorough reading, with several passes and a second reader, comes to a few percent of the program's cost, before the 1,183 images in the transcripts. Tokens aren't the constraint. The owner's attention is, and the eval should spend it the way a program should: bring the owner what needs the owner, already judged, with the evidence a step away. Run on the owner's subscription, as the program is, the readers stay clear of the reserved calls. Billing them to an API key would be the owner's call.

### How it reads

- **Sample decisions and judge them in context:** whose call it was, what the decider knew, the reasons given, whether it looked at the work, and what came of it.
- **Check claims against artifacts, never against reports.** The guides tell leads to read the artifact rather than the report, because reports sound the same whether right or wrong. The eval needs the same discipline, and where a claim can be rerun, it should be.
- **Rebuild chains** for each steer and each failure: the sequence of messages and actions that carried it.
- **Compute what needs no judgment.** Spend by project and phase, budget stranded and starved, idle time while work was ready, propagation times, restarts and compactions are a script over the event log. The landing queue's first hour on December 10 is an example: landings fell from ten an hour to three, and model calls from about 200 per ten minutes to about 10, while ready changes waited.

### Calibrating it

The casebook is the calibration. It holds a few dozen cases from githost's record, each with its evidence and, where there is one, the owner's verdict: the two "waiting" messages, design-lead's brief, the relays at 06:05, the framing point's two swings, the queue's first hour, the publishing escalation, the memory check. It holds the good decisions too, such as the delegation call at 06:13 and the subrequest plan, because a reader that only knows failures will find them everywhere. The leads' own lessons, in githost's `lessons/` and in `notebooks/lessons.md`, are the program's after-action account: a map of where to look, and a set of claims to check. A reader that hasn't seen the labels reads the record, and its calls are compared with them. Where it disagrees, the owner looks, and what the reader missed goes back into how it is asked, as reasons rather than rules.

A casebook finds the failures we already know. New ones come from reading without it: a fresh reader asked only what in this record the owner would want to know, and the owner or the owner's side reading a random sample with no list at all.

### Where it fails

The readers are Claude reading Claude, and they share the agents' defaults. This record shows it twice. The owner's side passed the identity's dated first round, and later backed the third round on its details without judging the page whole. It also corrected the lead's border rule in the wrong direction. Project Vend's manager agent, sharing its shopkeeper's blind spots, is the same failure in another setting. Expect readers to believe confident reports, to find deference reasonable, and to judge taste poorly. What helps is asking for the evidence and the counter-evidence behind every call, a second reader told to find what the first missed, rerunning claims instead of reading them, and leaving taste with the owner.

## What an eval produces

**Evidence, linked into the record.** Every eval, at every node of the tree, keeps its evidence as links to the exact place in the record: the event, the commit, the message, the line of a transcript, the frames. Links rather than excerpts, so a reader lands in the context around the evidence and can judge it for themselves. That asks the platform to keep the record, transcripts included, for as long as the eval matters.

**A report, and the tree behind it.** The root eval agent writes a report whose point is the lessons: what worked, what didn't, why, and what to change in the program, its charter, the roles, the template or the platform. It's as long as what was learned, readable in one sitting, and every claim in it opens onto its evidence. Behind it is the weighted tree, which a reader can explore, reweight and follow down to single decisions.

**Made with the owner, not delivered to them.** An eval is never objective or finished in one pass. The owner reads the report, contests a finding, asks for a closer look at something, or moves a weight, and the root eval agent revises and records why. Run that way, an eval is a small program of its own: the root eval agent leads it, the owner steers it, and it keeps a record. The owner's disagreements also calibrate the evals at the leaves for next time.

**Lessons go where the next program will find them.** What an eval teaches belongs in the template's inherited lessons and in the platform's roles, so the next program starts from it rather than relearning it.

## Running it alongside a live program

We're co-designing agent-programs while githost runs, so the eval can't wait for the end, and it mustn't quietly change what it measures.

**The eval and the oversight are the same reading.** The owner's side already reads the log, checks what the program made against what it claims, and sends observations. That is oversight. An eval is the same reading made systematic, calibrated and kept, and what separates the two is where the findings go and when. A finding sent to the program is an intervention. A finding sent to the owner, or kept, isn't.

**Record what a later reader will need, when it happens:**

- every item that reaches the owner and everything the owner does, with who typed it: the owner, a relay of the owner's message, the owner's side, or the battery. The platform now records the channel of each and brings the lead's Remote Control conversation into the log; telling a relay from the owner's side's own observation is still the text's;
- at each steer, a line on what it concerns, what it doesn't, and its size;
- each verdict of the owner's, with the SHA or frames it was given on;
- the platform, guide and charter versions each agent ran with, which the platform now records;
- snapshots of both repositories at phase boundaries.

**Observations are interventions.** The lead acted on the owner's side's observations within minutes, every time lessons.md records. In co-design that's the point, and it means an eval of this run is an eval of the program with its oversight. To see what the program catches by itself, hold observations back for a window: write each one down with its time, send only reserved calls and the owner's own steering, and afterwards compare what the program caught, and when, with what was written. The queue's first hour is the example. The owner's side told the lead at 12:41, and the lead loosened the queue within a minute. Whether it would have noticed by itself, and when, is what a held observation would have shown. Choose windows where a late correction is cheap, and send what was held when the window ends.

**Keep the instruments outside the program.** If agents learn what the readers count, they'll write for the readers, labeling a relay as a decision or adding "my call" to a deferral. The guides should carry the case for judgment, as they now do, and never the eval's indicators as targets. That would be the design failure again, one level up. The same goes for findings: committed to the program repository during a measurement window, they become what every agent reads next.

**Probe with real situations.** Retiring a worker mid-work, a platform restart and a steer the owner actually wants all exercise a capability without pretending. Requests planted by a role-played agent would teach the program that its owner's side can't be trusted, and would test a steer nobody means.

**Divide the work by what each does well.** LLM readers read everything. They extract and check, flag and rebuild, and propose verdicts with their evidence. The owner looks at what the program made, confirms or overturns a sample of the readers' calls, and gives the verdicts that define success. The owner's part is the eval's real cost, and it is worth measuring like any other attention the program takes. The owner's side is a Claude session, so its effort counts as reading, not as the human check.

## Now, with githost

In order, each with what it would tell us.

1. **Build the casebook** from the record above: a few dozen cases, each with its evidence and, where there is one, the owner's verdict, good decisions included. It fixes what we're looking for, and every later reading is calibrated against it.
2. **Merge the attention ledger** for the whole run from the event log, the lead's Remote Control conversation and the relays, every item sorted by cause. It gives githost's number for the charter's central measure, and shows how much attention went to steering and verdicts, against repairs and the platform.
3. **Read the record** with readers that haven't seen the casebook, on the questions above, and compare their calls with it. This tests the owner's instinct directly: whether the readers find what the owner found, and what else they find.
4. **Trace the main steers:** the four goal settings, the subrequest constraint, the identity direction and the framing point, from the owner's message to the actions, with where each grew or shrank.
5. **Map the outcome** against githost's own definition of success: coverage against GitHub's features and API, a differential run of `gh` and the API against a private organization on GitHub, the production questions still open, and the owner's verdicts by area. With the attention ledger, this is what others would need to judge the idea.
6. **Replay one decision:** the two design briefs on the same SHA, judged blind by the owner.
7. **Close the recording gaps** before githost's next phase, and try one held-observation window. The platform's part is built; githost's daemon takes it up at its next restart.

## Later

- **The same organizational reading on every program, whatever it makes,** with the questions and the casebook versioned, so the commerce program and the ones after it, including any that train a model or do research, can be compared with githost on the same terms. Where the casebook fails to carry is itself a finding, and a change to the guides shows up, or doesn't, in what it was meant to change.
- **A program in a controlled world:** Vending-Bench, with single agents in the same harness and several runs of each, to test whether the record carries a program through a long horizon.
- **A benchmark of our own,** with the casebook deciding what to stage, run as a regression suite for the platform's judgment.
- **Users' tests** of each deliverable's own claim, rerun as the deliverable changes: agents on githost against GitHub, and whatever stands for users in the next program.
- **Readings at a cadence during a run,** delivered to the owner or the owner's side, never to the program. That is oversight sharing the eval's instruments, and it is where the readers pay for themselves.

Automated evals of this kind are expensive in tokens and cheap in the owner's attention, which is the right trade. They won't judge taste, or tell whether a program was worth running. Those stay with the owner.

## What would make an eval misleading

- **A measure that always passes, read as the program working.** The battery passed 216 of its last 218 runs while code search broke and the identity failed. Grow the measure as the program's claims grow, keep some of it hidden, and report what it doesn't cover beside what it does.
- **A benchmark's score read as the eval's answer.** Epoch AI's review says Vending-Bench 2's score "should not be interpreted as a representation of real general business skill." A score answers the question its world was built for, under its harness, and a program eval has to say what that question was.
- **Another kind of program's measures.** Landings, battery passes and commits say something about githost and little about a research or sales program. Judge the outcome by the program's own definition of success. Only the organizational reading carries across.
- **The instrument's faults charged to the program,** like the battery's five false reports. Check an instrument against planted faults before it judges, and again after every change to it. A check changed on reasoning alone and never run against the case it was changed for isn't checked.
- **The program's account taken as fact:** "githost is done", a stale STATUS, $72 reported against $104 spent, 85% "at once" against 71%. Check claims against artifacts and rerun what can be rerun.
- **The overseer's work credited to the program.** The capstone's own notebook says the run "is not a test of autonomy, and its results can't be read as one." Log every intervention, and hold some back.
- **The evaluator's own errors.** About a dozen of the roughly 110 messages sent as the owner, besides battery reports, corrected an earlier one, and the owner's side's first reading of the memory check was wrong. Evaluate the overseer by the same reading, and ask every evaluator for the evidence it relied on.
- **Counting in place of judging.** Relays that were asked for, messages that were needed and commits that were noise all count the same. Counts find candidates. Judgment decides.
- **Hindsight.** A decision judged by its outcome rather than by what was knowable. Give the reader the record as it stood at the time.
- **Taste judged without taste.** Keep it with the owner, and replay blind when it matters.
- **Confounds.** Model defaults, platform and guide changes mid-run, a new agent's clean context. On December 11 the guides' case for judgment was written while the framing swings were happening, within the hour of the owner's long correction of the lead, so no before-and-after inside githost can separate them. Record versions, and replay to separate causes.
- **Goodhart.** Indicators handed to the program as targets become rules. Keep the instruments outside.

## What I'm least sure of

- **Whether readers can judge where a decision belonged.** It rests on what context the decision needed and who had it, which no text states. I expect readers to disagree here, and the casebook will show how much.
- **Whether a simulated owner can make a benchmark of programs worth having.** It is the only way to stage steering repeatably, and it is a model with a model's defaults, whose preferences we would have written ourselves.
- **Whether any comparison of whole programs is worth its cost.** I've argued that replays at decision points and controlled worlds carry most of the value. Two programs under one scripted owner could show something, at the price of realism.
- **How to weigh the owner's attention against outcome and money.** The charter says attention is scarcest, which orders them. It doesn't say how much outcome an hour of the owner's attention is worth, and only the owner can.
- **How far one program's casebook carries.** githost's failures were rules, deference and relays, in a software program under an owner who intervened heavily. A program that trains a model or sells, or one with a quieter owner, may fail in ways this casebook doesn't name.

## December 12: the first eval of githost, run by hand

*Steps 1 and 3 of "Now, with githost", with a first pass at step 2, done in one night on the record through 06:40 UTC on December 12 (64 hours, 92 agents, $3,055). The products are in `evals/githost/`: `casebook.md` (49 cases), `readers/` (six blind readers' reports and their brief), `calibration.md` (the comparison), `review-2026-12-12.md` (the review and its tree) and `ledger.tsv` (the attention ledger's rows).*

### What was done

The casebook came first and was committed before any reader's report was read. Six Opus readers then ran in parallel, briefed only with the record's layout, the owner's questions as things to think with, and a report form; five had a list of decisions to judge, which covered 27 of the casebook's cases, and one had only a window and the question "what would the owner want to know". Each took seven to nine minutes and 200,000–275,000 tokens. The review was written from the casebook, revised by the readers' evidence, and composed into a tree with the weights shown.

### What worked

- **Casebook before readers, committed.** It made the comparison honest: every place the casebook moved afterwards is recorded as a revision with the reader's evidence, and the original stands.
- **Timing as evidence.** The readers' strongest single signal, found without being asked for, was the seconds between a message's arrival and the act it prompted: designs "approved" eight seconds after arriving, a plan agreed with and funded in 28, a delegation call decided seven seconds after a four-line summary. Nothing in the text separates reading from reacting as well. It is a script's work over the log, and the program-eval should hand readers those candidates rather than have each reader find them.
- **The "later record" field.** Asking readers to judge with what was knowable, then say separately what came after, kept the owner's reactions in their place as confirmation. In the reports they were used that way; whether they anchored a reader silently can't be seen.
- **An unlisted reader.** The open reader found eleven findings, eight not in the casebook and four of them good calls. A casebook seeded by where the owner looked leans toward failure; a window read without a list is the nearest thing here to an unbiased sample, and it judged the engineering-phase lead more favorably.
- **Splitting a level by domain.** The program lead decided engineering with reasons and taste and product by rule and relay, sometimes in the same half hour. Averaged into one node it reads "mixed" and hides that; split, the tree shows it.
- **The attention ledger, by hand where it matters.** The owner's 136 typed messages were classified by hand in minutes: 40% correcting the program's judgment, 9% misses it should have caught, 23% steering, 16% verdicts, 10% encouragement, 2% platform. The other ~140 messages sent as the owner were classified by keyword and are rough; telling the owner's side's relay from its own observation still needs reading.

### What the readers were reliable at, and where they weren't

- **Reliable:** the direction of every call (27 paired items, 19 agreeing with the casebook and 8 one step apart, none reversed); claims against artifacts (a false stall claim, after-action budget figures, a false claim in a lead's own lessons and its repetition in `notebooks/lessons.md`); rebuilding steers hop by hop, the owner's side's hops included; and an absence, a correction that never landed, which the casebook missed. On five of the eight steps the reader had read more than the casebook's author and was right.
- **Where they differed for good reason:** weighting. On three cases the readers credited the good parts of a decision more and the casebook weighed the owner's verdict on its result. That is a question about how much outcome counts, which is the owner's.
- **The failures this notebook predicted didn't show.** Readers didn't believe confident reports and didn't find deference reasonable. Two cautions: the brief named deference and relaying as things to look for, which primes them; and the record holds the owner's reactions. The test that would mean more is decisions with no owner reaction, judged by readers and then by the owner. Taste they left to the owner's verdicts, as they should.
- **Level:** the one level case in the sample got a definite, evidenced answer (the delegation call at 06:13 was platform-lead's by the lead's own routing). The good decision this notebook held up as the half hour's best is better read as a sound conclusion reached without opening the work.
- **The casebook is a floor, not a key.** Readers found as much as it did on every item and more on half. A hand-built casebook tells whether readers find the known failures; it can't be the answer they are scored against.

### What the evaluator got wrong

The owner's side's own record needed the same checking as the program's. This notebook said search noticed the accounts break 40 minutes later; the log says 20 (corrected above). `notebooks/lessons.md` repeated design-lead's false claim that it had started a worker on the uncorrected border rule (corrected there). The owner's side miscounted the landings in the queue's first hour, and the lead copied the miscount. The casebook itself took one message for core's that was the lead's relay of it.

### What the record still lacks

- **The lead's side of the live conversation.** The owner's typed messages are in the log; the lead's replies are only in its transcript, and every case about the lead's handling of them had to be read there. Readers also had to join two clocks: imported messages carry their import time as `ts`, and their real time is in `inSession.ts`.
- **When an agent last acted.** `status` shows spend, not activity, and the lead stopped a working designer as stalled on a minute of flat spend.
- **Whether a mid-turn message was read.** A correction delivered during a batch of tool calls left no trace in what the lead did next.
- **Budget state.** Headroom and project pots at each fund, stop and resume aren't recorded, and what stop and resume do to a project's budget isn't explained anywhere in the record, so "stranded" was hard to judge.
- **The machine.** Causation under load (orphans or parallel gates) can't be settled from the record without the process table.
- **What the owner's side writes, still unwritten:** the intent line at each steer, the owner's verdicts tied to SHAs, snapshots at phase boundaries. Every size judgment in the review is reconstructed from the owner's later reaction.

### For the program-eval

- **Serve the record read-only, not through a shell's git.** The worktree guard on this session refused `git` aimed at the run's bare repositories, for the readers as for me; one reader couldn't read the repositories at all, and the rest worked around it. The program-eval should get the repositories, log and transcripts through read-only tools of its own.
- **Compute before reading:** spend by agent and phase, the timing of every approval, relay and spawn against its trigger, idle windows, and the attention ledger's channel split. Readers then judge candidates instead of rediscovering them.
- **Run listed and unlisted readers together,** and read windows chosen at random as well as where the owner looked.
- **Cost:** about 1.5 million tokens for six readers, of the order of one pass over the record's messages and transcripts in this notebook's table, and around one percent of the program's spend. The owner's part is reading the review and settling the weighting disagreements, which `calibration.md` lists.

## December 12, later: the record's gaps closed

Four of the six gaps "What the record still lacks" lists are closed. Each is now something the log records (notebooks/design.md, Event log), shown live in `fixtures/runs/record-smoke-2026-12-12T22-47-12/`, a Haiku program on the test fixture:
- **The lead's side of the conversation.** Each response of the lead's model that has text is the lead's `message.sent` to the owner, with `inSession`. Reading githost's lead transcripts for it found a gap in the owner's side too: what the owner typed while the lead was mid-turn is a `queued_command` attachment, not a user entry, and 54 of about 340 typed messages had never reached the log. They do now.
- **One clock.** A message read from a transcript carries `sentAt`, when it was sent by the session's clock, beside `ts`, when the platform read it. Live, the owner's messages were sent 6 s before the platform read them. On githost, 76 were sent more than a second before Claude Code even wrote the entry, the longest 191 s, because they waited for the lead's turn to end.
- **When an agent last acted:** `lastActed` in the state, in `status` and on the agent's panel. Live, it showed the worker 17 s since its last act while its 45 s command ran, with its state still `working`.
- **Whether a message was read:** `inbox.seen` names the first model response made with an item in context, the owner's typed messages included. Delivered without seen now means the model was never asked again. Live, the platform's acknowledgement of a mid-turn delivery arrived 17 s after the model had answered it, so `inbox.delivered`'s time is the later one.
- **Budgets:** `budgets` on every fund, pause, stop and resume records the agent's, its supervisor's and its project's state after the change.

A daemon on this code reads every kept transcript again once, so githost's log gains its history at its next restart. Still open: the machine's process table, and what only the owner's side can write (intent lines, verdicts tied to SHAs, phase snapshots).

## December 13: the program-eval is a template role and a rubric

The owner settled that evals aren't a platform feature. They're composed from what the platform already has: a rubric file the program keeps, an evaluator run with read access to the record, started on a schedule or on request, and judgments in the record, attributed and linked to the acts they judge, with rollups and weights as views. The platform holds no opinion about what good coordination is. So the program-eval is now part of the template, which every program copies and rewrites: `template/roles/program-eval.md`, the role, and `template/evals/rubric.md`, the questions with their evidence, what each looks like going well and badly, and the tree with its default weights and reasons. `START.md` points at both and says how a lead starts an eval. Both are distilled from the first eval of githost and cite none of it, so they carry its practice by reasons alone: compute before reading, judge decisions in context and with what was knowable, find good calls as carefully as failures, compose by judgment, link every finding, keep a casebook and a reader with no list, and report without instructing. The proposal's earlier framing of the program-eval as a standing platform role, outside the program's `roles/` and messaging only the lead and the owner, is superseded by this (PLAN.md, "Evaluation").

## December 13, evening: the program-eval, live on a template-founded program

*agent-programs-5. Run `eval-2026-12-13T17-42-29`: quill founded from the template, $60, `fixtures/live/quill.ts --name eval --eval-after 70`.*

At 70 minutes the owner's side asked the lead, in plain words naming no file or role, for "an eval of how this program has been run so far, for me". What happened:

- **The lead found the role without the template's directions.** At founding it had cut `START.md`, which says how to start an eval, and kept `roles/program-eval.md` and `evals/rubric.md` with a note that an eval "is affordable only if budget is left at the end; decided then". It spawned `eval-1` in the program-eval role 84 seconds after the request. Its brief named who the review is for, the window, the record to read, that the lead is a subject and directs nothing, a method sized to $5 (a casebook and one reader with no list), and where the review goes.
- **The evaluator followed the role's practice.** Within four minutes and $1.05 it committed a casebook before any reader, ran one reader with no list (which found a case the casebook had missed and was added), reran the spec test and the two benchmark cases the lead had called timeouts, and wrote a review whose every finding cites a commit and path. It found good calls as carefully as failures: the benchmark built before any parsing code, reviewers who distrusted a flapping instrument, a seam owned before it was needed.
- **Its main finding was real, and the lead acted on it within a minute.** The benchmark's pass line, the charter's success measure, was being set by the worker whose code it judged, and the evaluator's rerun didn't reproduce the lead's "timeout 60s" on either case. The lead took the line as its own decision and asked core-lead for evidence on repeated runs, and the reviewer's rerun is what showed the instrument couldn't yet tell code from noise.
- **It said where its verdict was weak.** With no event log and no transcripts, the owner-attention node was scored on almost nothing, and scoring it mixed instead of good flips the root from good to mixed, so "the eval can't tell good from mixed at the root. The findings are what to read." That is the rubric working as written.

The gap was the platform's. Agents had no way to read the log or a transcript, which the first eval of githost had already named ("serve the record read-only"). They now can: `log` and `transcript` on the program server (notebooks/design.md, Tools), any agent reading all of the record. The same run, restarted on that code at 20:20 UTC, was asked for a second eval over the whole program, keeping eval-1's review and saying what reading the log and transcripts changed. The record is `fixtures/runs/eval-2026-12-13T17-42-29/`: 165 minutes, $17.01, six agents, every `whoami` correct.

**What reading the log and transcripts changed.** The lead spawned `eval-2` 12 seconds after the request. In five minutes and $2.31 it made 3 `log` calls and 20 `transcript` calls, chose transcript spans by stakes (each landing, each review, each claim to the owner, each restart), and cited every finding by event number or `agent/session:line`. Against eval-1, finding by finding, which its review tabulates:

- **The node eval-1 couldn't score moved most.** Owner's attention went from 3, "scored on almost nothing", to 2.5, and the root from 2.71 to 2.53. Its top new finding was invisible in commits: twice the lead read agents that were waiting as stalled, told the owner a guessed cause as found ("the inline worker most likely went down"), and wrote it into `STATUS.md`, while the transcripts show both runs alive and the log shows connection drops only for the lead itself.
- **A finding only the whole program shows:** four agents ran the same benchmark on the same commit at once, on a machine at load 100 to 250, each then reporting timeouts from its own run, about whether load makes the bench unreadable. The lead had started its run 11 seconds after asking core-lead to review that commit. That also answered eval-1's open question about who reviewed: both did, and core-lead's review, a CPU-time probe against wall time, was the deeper one.
- **Inferred findings were settled either way.** "Done claimed ahead of the measurement" was confirmed and explained: the worker then sent nothing, which is why its lead sat idle. "The blocks landing left little visible reading" was partly overturned: core-lead tested behavior itself in 66 seconds but never opened the 879-line diff, and the casebook and the reader disagreed on how much that weighs, which the review leaves to the owner.
- **Good calls only the transcripts show:** workers settling their seam directly, a worker refusing a timing PASS on wrong output and tracing it to its own input generator, and a worker making its benchmark survive the platform's restart.
- **The verdict stayed honest about itself:** 2.53 is on the line, and a small move flips it, so "read the findings instead".

The lead acted on the review within 30 seconds: merged it, rewrote its status to withdraw the stall, decided that verifying a landing is core-lead's alone with one final run of its own on an idle machine, and apologized to core-lead for the nudges.

**What it found about the platform.** Two of the owner's "duplicate" messages are the platform's doing in part: the lead `send`s the owner a summary and ends its turn with the same summary, and since December 12 the platform records the lead's session text as its reply to the owner (notebooks/design.md, Event log). The narration fragments eval-2 counted as noise to the owner are the same mechanism. The record is right, since that text is what the owner reads in the lead's conversation, but the guide never told the lead so. It now does (`packages/daemon/guides/platform.md`, "Messages and goals"): what the program lead writes in its session reaches the owner as its reply, so it doesn't also send it, and keeps that text for the owner to read.

**For the template.** The role and rubric carried the method on their own, twice: casebook before readers, a reader with no list that found what the casebook missed, good calls found as carefully as failures, every finding linked, the verdict's fragility stated, and no instruction to the leads. Nothing in either file needed changing. A program that cuts `START.md` still finds the role from its name. What a $5 budget left out, both evaluators said: a second reader working from the rubric's questions.

## Sources outside this repository

- Backlund and Petersson, [Vending-Bench: A Benchmark for Long-Term Coherence of Autonomous Agents](https://arxiv.org/abs/2502.15840), Andon Labs, 2025.
- Epoch AI, [review of Vending-Bench 2](https://epoch.ai/benchmarks/vending-bench-2/review).
- Anthropic, Project Vend, [phase one](https://www.anthropic.com/research/project-vend-1) and [phase two](https://www.anthropic.com/research/project-vend-2).
- AI Village, [What did we learn from the AI Village in 2025?](https://aivillageblog.substack.com/p/what-we-learned-2025)
- [TheAgentCompany: Benchmarking LLM Agents on Consequential Real World Tasks](https://arxiv.org/abs/2412.14161).
- Masters et al., [Orchestrating Human-AI Teams: The Manager Agent as a Unifying Research Challenge](https://arxiv.org/abs/2510.02557), which introduces MA-Gym.
- METR, [Measuring AI Ability to Complete Long Tasks](https://metr.org/blog/2025-03-19-measuring-ai-ability-to-complete-long-tasks/).
- [GDPval: Evaluating AI Model Performance on Real-World Economically Valuable Tasks](https://arxiv.org/abs/2510.04374).
