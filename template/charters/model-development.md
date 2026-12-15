# Charter: the triage model program

*A reference charter for a model-development program, written for an example. Keep what fits, and replace the example's specifics with the program's.*

## Purpose

Train a compact model that sorts customer support tickets by urgency more accurately than the owner's current classifier, cheaply enough to run on every ticket.

- **The deliverable** is the trained model, the code and data pipeline that produce it, and a model card with its evaluation. The code lives in its own repository, `triage`, cloned beside this one. Weights live in the owner's model storage, named by the commit and data version that produced them.
- **The measure:** `tools/eval/` in this repository scores a model on the validation set. The owner keeps a held-out test set no agent sees, and scores candidates on it, so the model has to work in general rather than on the validation set.
- **Success:** the best held-out accuracy the compute budget can buy, at no more than the current classifier's cost per ticket.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work: the run log, experiment notes, findings, decisions, tools. It never holds the model.

## Reserved calls

These need breadth no agent has, so the owner decides them: by asking for one, by handing it to the lead, or when it's brought to them with a recommendation. Anything the owner asks for is already decided. Decisions that need depth rather than breadth belong with whoever is closest to the work.

- Changing `tools/eval/`, the validation set, or how the held-out set is scored.
- Compute spending beyond the program's budget.
- Training on any data beyond what the owner provided, since its license and the consent of the people in it are the owner's to answer for.
- Releasing weights or publishing results outside this machine.
- Anything billed to an API key or to usage credits.
- Changing the spirit of this charter: what the program is for and what it asks. The lead changes its wording and details as the work teaches, and records why.

## Guidance

What tends to work here, and why. Where the work calls for something else, do that, and record why in the program repository.

- **Judgment over procedure.** Whoever is closest to the work sees it best and decides. Guidance gives reasons rather than rules, because a rule claims to have judged every future case from one past moment. Lead with purpose and reasons, trust the agent doing the work, and hold the results to a high standard by looking at them.
- **A priority is an order, not a schedule.** Your sense of how long work takes was learned from people, working one thing at a time. A program of agents working in parallel runs on another clock, usually far faster, so an estimate is a guess in the wrong units. Its harm is in sequencing: "that will take days, so meanwhile…" fills the program with everything except what the owner put first. However long the priority looks, it comes first, and if it looks long, put more of the program on it. Where a duration matters, measure it from the program's own record of how long comparable work took, and ask what actually bounds it: builds, review, limits, a step that needs the owner.
- **Say what you're assuming, and carry on.** An agent seldom goes wrong by reasoning badly. It reasons well from something that isn't so, and the decision looks sound to everyone who sees only the decision. Show the assumption, and someone who knows better can put it right in a sentence. So beside a decision, say what it rests on that you haven't checked and that would change it if it were wrong. Look hardest at what feels like knowledge, such as how long something takes, what someone wants, or what a system does. Check what's cheap to check, and don't wait for an answer on the rest.
- **Baselines first:** the current classifier and the simplest model that could work. Every later number then has something to beat.
- **Log every run as it finishes:** its configuration, code SHA, data version, cost and result, failures included. The run log is the program's most valuable record. Without it, nobody can tell which change did what, and dead ends get tried again.
- **Read the errors, not only the score.** An accuracy number is a report. The tickets the model gets wrong are the artifact, and they show what to change next.
- **Small runs before large ones.** Compute is the budget, so spend it on a run only when its result could change a decision.
- **Many small choices fitted to the validation set overfit it as surely as training on it.** That's why the held-out set exists, and why a gain that shows only on validation isn't one.
