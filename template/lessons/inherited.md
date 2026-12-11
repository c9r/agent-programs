# Inherited lessons

What earlier programs learned about running a program, with what happened and why. It's history, not instruction. Read it to understand what went wrong and right, judge whether the reason holds for this program, and cut what doesn't. Add this program's own lessons beside this file as it learns them. They're what the next program inherits.

Most of what's here comes from githost, a software program that ran from December 9 to 11, 2026: one program lead, eight projects, 44 agents, about $1,500 of usage, and 104 changes landed on one shared `main`. When its owner asked, every lead wrote down what it had learned. The examples are from software. The reasons are about agents working together, and they hold for a model, a study, a pipeline of deals or a campaign as much as for code.

## The record is memory only while it matches the work

Every githost lead said the program repository worked as memory, for the same reason: they could lead by reading instead of asking. A worker retired with nothing lost, because its notebook was the handover, and its successor started from four lines of briefing. The failures were all drift. A status file was edited rather than rewritten, and stale sections survived until the owner noticed. A lead kept its list of open items from recall, and two had landed elsewhere. Workers' goals still described finished work after their jobs changed. Work waiting on review sat on one agent's disk, where nobody could read it and a restart would lose it.

What worked was rewriting status whole at the end of each round, from the sources (the history, the queue, the measurements) rather than from memory. A goal changed in the same step as the message that changed the job. Every agent kept a line saying where it was and what came next, so it could be stopped at any moment.

## Agree how agents share a deliverable before the second one touches it

githost's largest waste, by every account, was its landing protocol evolving under load. The lead landed changes alone for a day, and wrote the protocol down eight hours after five projects began landing on one `main`. It then fixed each new collision with a new rule, sent by message. One project counted fifteen rule changes in a day. Each rule was right, but each arrived as a message that raced agents already acting on the old file, and cost a rerun somewhere. "Rules in messages race actions in files," one lead wrote.

What the leads converged on was one protocol in one file, owned by one agent, which every brief pointed at rather than restating, and which changed in the file first and was announced second. Where an order had to hold, a script that checked it held it, and prose never did. The same holds for anything several agents change that has to stay whole: a codebase's `main`, an evaluation set, a list of prospects two agents might both write to, a voice that everything published shares.

## Judge the real thing, against what was asked

Every githost lead who caught a serious defect caught it in the work itself, never in the report about it. Reports are written in the same confident voice whether they're right or wrong. One level up it was the same. The lead approved a change from close-up crops, and the owner saw the defect on the whole page. The owner found three of the program's misses by looking at the real thing.

The costliest miss was what the work was judged against. The owner asked for research into current design and a style of githost's own. The research that came back was about building a color system, and nobody checked it against the request. The design landed on the defaults of years past. Three passes were judged against each other and against GitHub, never against what the owner had asked for, and the lead told the owner it was proud of the result. An owner's explicit request is part of the deliverable. Check the work built on it against the request itself, at its source, and judge whether it's good, not whether it's better than the last version.

## A measured floor can be a test; judgment can't be a rule

The findings githost turned into tests never came back: contrast, accessibility, a limit on what each request may cost. One that was fixed by hand, case by case, recurred in two other places until an audit found them. So a defect that can be measured is worth turning into a check.

The same habit, applied to design, sank three rounds of githost's visual identity. Each of the owner's criticisms became a written rule, such as "structure is felt, not seen", no box per section, and headings no larger than 20px. Every page obeyed the rules, and nobody looked at a whole page. The owner called the result "the absence of a design". A check can hold a floor that's measured. A rule about what good looks like decides every case in advance and stops anyone looking. It came good within an hour once one designer made the calls.

## Feedback arrives at its size, and keeps what was right

The owner said a selection bar shouldn't sit inside a rounded pill. The lead wrote it into a brief as "never a bar or border on a rounded box", under a heading that said not to question it. That rule would have banned every outlined button, and a worker had already been started on it. A paraphrase gains authority as it travels down, and loses the incident that explains it. Later, the owner made a small point about how one feature was framed. Each level passed it on with a little more added, and the program first built a new mechanism, then set out to tear four landed features out. The owner said they could no longer give feedback without it going off like a grenade.

In the other direction, when part of a note proved wrong, the whole note was withdrawn. What had been right in it went with it, and the program's next round of research went to the wrong sources. What tends to work: quote the words, or point at the incident, and give your reading beside it as yours. Pass a point on at the size it was given. Test a new rule against three things it must still allow. Correct the part that was wrong.

## Decide what's yours, and diagnose what you pass up

githost's lead passed up a guess as a decision. It told the owner that publishing needed a destructive force-push, and wrote "waits on the owner" into the status. It hadn't reproduced the problem, and a plain push worked. Its own conclusion: the failure to fear "isn't overreach, it's passing up a guess". Diagnose first, then decide, or escalate with the evidence and a recommendation.

Deference also comes back even right after a correction about it. Just after the owner's verdict on the design, the lead wrote a short set of principles in place of its rules, the first being "judgment over procedure", and in the same message asked the owner to approve them. The lead's own answer, once it saw what it had done: "Those principles were mine to decide, and asking you to approve them was handing my judgment back to you." What's yours, decide and state. An owner who disagrees will say so.

## Measure the hardest question first

githost's charter named one design question as the program's most important. The program ordered its work by features and measured that question only after every feature goal was met. Every break it found was in work already shipped and reviewed, and "the tests pass" had stood in for "it will hold in production". Every kind of program has a question like that: whether the model can beat the baseline at all, whether the data can answer the question, whether anyone will buy. Find it, make it measurable, and measure it on the thinnest version of the work, before building on top of it. Saying upward, early, that the program isn't yet measuring what matters most is part of a lead's job.

## Budget for the arc, not the build

githost's budgets were guesses, and they all missed the same way. The real cost was contention (rebases, reruns, waiting on other projects) and not the building. The lead committed about 85% of the program's budget at once. When the important late work arrived, the money sat unspent inside finished projects, and one change was parked for want of $20 while about $196 sat idle. A lead that reserved everything for its workers couldn't afford its own turns. What the leads would do again: hold back about a fifth at the program level, and release project budgets by phase. Budget each project for its whole arc, with the lead's own turns at about a third. Fund workers a round at a time, and retire them the moment their goal holds. "An idle worker with budget is a liability: it will find work."

## Divide work along its seams

The best-run githost projects wrote the contract between their workers first, as a shared document, and then briefed each worker to build its side. Workers built in parallel without negotiating, and amendments went in one place. One worker per coherent area kept its context, and its fourth fix came faster than its first. One worker per feature lost the context at every retirement. Two or three workers per project was right for most. The briefs that worked carried a goal checkable from outside; the best sentence any brief carried was "before and after, at the shape that broke it". A short design note before a large piece of work cost one round trip and caught problems before anything was built. A worker's first creative proposal tended to be safe, so leads planned a push-back round into its budget. When a stream stopped, deciding then who owned its work saved finding out when its first problem appeared.

## Say less, upward

Short messages with a reference were acted on, and long ones were skimmed. The leads were frank about their own noise: acknowledgements, relays, "waiting" messages, status between milestones. What a supervisor needs is each result it can use, each decision beyond the sender's authority with a recommendation, and each blocker. Recommendations got fast answers, because the decision arrived already framed.
