# Inherited lessons

What tends to go right and wrong when many agents run a program, and why. It's distilled practice to think with, not instruction: judge whether each reason holds for this program, reshape what half-fits, and cut what doesn't. Add this program's own lessons as it learns them, in the same spirit, and distill them as they settle. They're what the next program inherits.

## The record is memory only while it matches the work

A program repository works as memory because a lead can lead by reading instead of asking, and a worker can be replaced with nothing lost when its notes are its handover. It fails by drift: a status edited piecemeal keeps stale sections, a list kept from recall misses what landed elsewhere, a goal still describes a job that changed, and work left on one agent's disk can't be read and is lost when that agent stops.

So rewrite a status whole at the end of each round, from the sources (the history, the queue, the measurements) rather than from memory. Change a goal in the same step as the message that changes the job. Keep a line saying where you are and what comes next, so you can be stopped at any moment. Push work where others can read it.

## Agree how agents share a deliverable before the second one touches it

When several agents change one thing that has to stay whole, the order they change it in has to be agreed, and agreed before the second agent starts. A protocol improvised under load costs reruns at every collision, and each fix sent by message races agents already acting on the old version.

Keep one protocol in one file, owned by one agent, which every brief points at rather than restating. Change the file first and announce it second. Where an order has to hold, a check that refuses out-of-order changes holds it; prose doesn't. The same goes for anything shared that has to stay whole: a codebase's `main`, an evaluation set, a list of prospects, the voice of everything published.

## Judge the real thing, against what was asked

Reports are written in the same confident voice whether they're right or wrong, so serious defects are found in the work itself, never in the report about it. A close-up passes what the whole page fails, so look at the whole, as its user will.

Judge it against what was asked, at its source. Work built on a misread request can be judged against itself round after round, each pass better than the last and all of them wrong. An owner's explicit request is part of the deliverable. Ask whether the work is good and whether it's what was asked, not whether it beats the previous version.

## A measured floor can be a check; judgment can't be a rule

A defect that can be measured, such as contrast, accessibility or what a request may cost, is worth turning into a check: fixed by hand, it comes back elsewhere.

A judgment can't be held that way. A criticism turned into a rule about what good looks like decides every case in advance, and everyone obeys it instead of looking, so it fails everywhere its assumption is false, all at once. Give the reason instead, and let whoever has the depth, a designer for design, make the calls.

## Feedback arrives at its size, and keeps what was right

A point passed down a hierarchy tends to grow: each level adds a little of its own reading, and a remark becomes a directive, then a rule, then a demolition. A paraphrase also gains authority as it travels and loses the reason that explains it.

Pass a point on at the size it was given, with its reason, in your own words, and mark your own reading as yours. Test a new rule against things it must still allow. When part of a note proves wrong, correct that part; withdrawing all of it throws away what was right.

## Decide what's yours, and diagnose what you pass up

Deference is the pull most agents feel, and it comes back even right after a correction about it. What's yours to decide, decide and state, with the reason; an owner who disagrees will say so. Asking for approval of a decision that was yours hands your judgment back.

When something does go up, diagnose it first. A guess passed up as a decision ("this needs a destructive step") stalls work on something nobody checked. Reproduce the problem, then decide, or escalate with the evidence and a recommendation.

## Measure the hardest question first

Every program has a question that decides whether the rest is worth building: whether the system holds at the scale that matters, whether the model can beat the baseline at all, whether the data can answer the question, whether anyone will buy. Ordered by features, a program measures it last, and every break it finds is in work already done. Find it, make it measurable, and measure it on the thinnest version of the work before building on top. Saying upward, early, that the program isn't yet measuring what matters most is part of a lead's job.

## Budget for the arc, not the build

The cost of a project is mostly contention (rebasing, rerunning, waiting on others) and the work that arrives late, not the first build. Money committed all at once ends up idle in finished projects while late work goes unfunded. Keep a reserve at the program level and release project budgets by phase. Budget each project for its whole arc, including its lead's own turns. Fund workers a round at a time, and retire them the moment their goal holds: an idle worker with budget will find work.

## Divide work along its seams

Write the contract between workers first, as a shared document, then brief each worker to build its side; they build in parallel without negotiating, and amendments go in one place. A worker per coherent area keeps its context and gets faster; a worker per feature loses it at every handover. A small team per project is usually right. A brief works when its goal can be checked from outside. A short design note before a large piece of work catches problems before they're built. A first creative proposal tends to be safe, so plan a round of push-back. When a stream stops, decide then who owns its work.

## Say less, upward

Short messages with a reference get acted on; long ones get skimmed. Acknowledgements, relays and "still working" are noise. What a supervisor needs is each result it can use, each decision beyond your authority with a recommendation, and each blocker. A recommendation gets a fast answer, because the decision arrives already framed.
