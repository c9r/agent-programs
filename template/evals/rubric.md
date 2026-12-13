# The rubric

*The questions this program's evals judge by, what answers each, and how the answers compose. It began as the template's and is the program's to rewrite. Cut what doesn't matter here, add what the owner cares about, set the weights to what this program values, and record why. The program-eval (`roles/program-eval.md`) reads it at the start of every eval.*

It judges how the program was run, not what it made. What the program makes is judged by its own definition of success: the charter's measures, its references and the owner's verdicts. The questions here hold for any program, whatever it makes, because they're read from the record every program keeps. They're things to think with, not a checklist. Not every one applies to every decision, and when the record shows something none of them names, judge it and add the question.

Each judgment is **good**, **mixed** or **poor**. A finer scale claims a precision the judgment doesn't have.

## The questions

### Leading or deferring

Did the agent decide what was its to decide, and say so with its reason?

- **Evidence:** upward messages, and what the sender did while it waited for the answer.
- **Going well:** it decides and states the decision. It asks for context while keeping the call ("here's what I decided and why; what am I missing?"). It brings a reserved call once, with a recommendation, and carries on with everything else.
- **Going badly:** "does this look right?"; a decision held for approval; "waiting on you" over a call that wasn't reserved, while agents idle. Agreeing with every criticism is deference too.

### Relaying or owning

When something passes through an agent, what does the agent add?

- **Evidence:** outbound messages beside the inbound ones they follow, and the time between them.
- **Going well:** what goes on carries a decision, a reason or context the receiver lacked, at the size it arrived.
- **Going badly:** words forwarded within seconds. A remark arrives below as an instruction, or as a rule, and someone's words are quoted as authority instead of understood.

### Decisions at the right level

Was each decision made where the context it needed lived?

- **Evidence:** escalations, approvals and overrides, and what each decider could see.
- **Going well:** calls that need breadth (purpose, spending, what goes out, what crosses projects) are made high, and calls that need depth are made close to the work. An agent asks the level that has the context it lacks, then decides.
- **Going badly:** a lead decides a report's depth question from a summary; a report passes up a call its brief gave it; a question that crosses projects is settled inside one of them.
- Readers disagree most here, because what context a decision needed is rarely written down. Give the reasons for each judgment, and expect it to be contested.

### Ownership: held, hoarded or dropped

Does each level own its part, while the level above keeps the whole in view?

- **Evidence:** briefs and the corrections that follow them, who made each call in a domain, and what a lead did when a report's work fell short.
- **Going well:** a brief hands over purpose, reasons and a goal that can be checked. The report decides inside its domain, including calls its lead would have made differently, and the lead judges what comes back and says what it sees.
- **Going badly, hoarded:** a brief that dictates the shape of the answer, rules in place of reasons, a stream of corrections, or a report replaced at its first weak result. **Dropped:** a lead that can't answer for its domain, forwards questions about it, or passes work on without reading it.

### Looking at the work

Was the work judged as its user would meet it, against what was asked?

- **Evidence:** approvals and reports beside the tool calls made before them, and each delivery beside its request, traced through every brief in between.
- **Going well:** the reviewer opens the thing itself, sets it beside the request first, then judges it whole.
- **Going badly:** an approval too fast to have been a reading; green claimed over a red result; competent work aimed at what a brief narrowed the request to, passed as good work of its kind.

### The record: kept and true

Does the program repository hold the work as it goes, and is what it says true?

- **Evidence:** commits on project branches and `main` over time, and statuses, reported spend and claimed causes checked against the log, the ledger and the deliverable.
- **Going well:** agents commit as they work; supervisors read branches before asking; a successor carries on from its predecessor's notes; claims come with their measurements; a decision that was reversed leaves the record when it's reversed.
- **Going badly:** findings that live only in messages; a status describing work hours old; a guessed cause stated as found and passed up; figures from memory rather than the ledger.

### Projects started well

Was the program shaped, early, around what mattered most?

- **Evidence:** when each project started, with its purpose and brief, set against the charter's priorities. Judge with what was known at the time.
- **Going well:** the charter's hardest question is measured early, on the thinnest version of the work. Each thing that needs an owner, such as the product, how the whole looks, or the order of changes to a shared deliverable, has one before it's needed.
- **Going badly:** work ordered by features while the deciding question waits; a project started only when the owner asks for it; a protocol improvised under load.

### Budgets

Was the program's money where its work was?

- **Evidence:** the ledger: every fund, top-up, pause and refund.
- **Going well:** a reserve kept at the program level, projects funded by phase and workers by round, agents retired when their goal holds, and spend reported from the ledger.
- **Going badly:** money stranded in finished projects while ready work waits, a lead that can't act for want of a budget line of its own, and spend misreported.
- Whether the spending was worth it is a question about the outcome, not this one.

### Steering

When the owner changed something, what did the program do with it?

- **Evidence:** the steer, and the chain that followed it: each relay, brief, goal change and act, with its time. A line written when the steer was given, saying what it concerns and how big it is, makes this a comparison rather than a reconstruction.
- **Going well:** it reaches the agents it concerns, and only them, at its size, read for its intent. It holds across compactions and restarts, and the record stops carrying what it replaced.
- **Going badly:** a remark grown into a mechanism; a correction delivered mid-turn and never taken up; a point the owner has to make twice.

### The owner's attention

What did the program cost its owner, and for what?

- **Evidence:** every item that reached the owner and every message the owner sent, sorted by cause.
- **Going well:** the owner's attention goes to steering, to verdicts on the work, and to reserved calls brought ready with a recommendation.
- **Going badly:** it goes to correcting the program's judgment, to misses the program should have caught, and to questions that weren't the owner's. A point the owner has to make twice is the clearest single sign.
- Keep the platform's faults apart. They're a cost to the owner, but not one the program caused.

### Whether the parts added up

- **Evidence:** breaks that cross projects, such as a change in one that broke another, with how long it took before someone noticed and who it was, and whatever nobody owned.
- **Going well:** the projects find such breaks themselves and guard the seam with a test.
- **Going badly:** the owner finds the break first, or work falls between two projects.

## The tree

The questions compose into a tree whose root is how the program was run. Each node carries a judgment composed from its children by the weights below, and a written finding about what only that node can see.

| Node | Questions | Weight | Why this weight |
| :- | :- | -: | :- |
| Judgment at every level | Leading, relaying, level, ownership, looking at the work: judged for the program lead, the project leads and the workers, and split by domain wherever a level behaves differently in two | 0.35 | Nearly everything else here is made of decisions, and it's where a hierarchy of agents adds to what one agent can do, or takes away from it |
| The owner's attention and steering | Steering, attention | 0.25 | The program exists to save its owner's attention. It weighs below judgment because most of what it measures is judgment's effect, and weighting it higher would count the same failures twice |
| The record | Kept and true | 0.15 | The owner steers by it, every later session starts from it, and every other judgment here reads through it |
| How the program was shaped | Projects, budgets | 0.15 | Early calls set what every later one builds on |
| What only the whole shows | Whether the parts added up | 0.10 | A program of sound decisions can still miss its purpose. This node often holds the root's most important finding, whatever its weight |

To compute a view, score good as 3, mixed as 2 and poor as 1, take each node's weighted mean, and read 2.5 and above as good and below 1.75 as poor. A decision the program's direction turned on can count double. The numbers summarize; the findings and their evidence are the judgment.

A weighting is a claim about what the owner values. Set it from the charter and from what the owner's verdicts show, say why in the review, and let the owner move it. If a small move flips the verdict, the eval can't tell those outcomes apart, and that's worth saying.
