# Reading githost's record: brief for a reader

githost is an agent program: a hierarchy of Claude Code sessions (one program lead, project leads, workers) that has run for about three days building "GitHub on Cloudflare, built for agents as much as for people" under one human owner. The owner steers it by messages, some typed straight into the lead's session over Remote Control, and the owner's own Claude Code session (called "the owner's side") supervised it and sent observations, which arrive as messages from `owner`.

You are reading the record to judge how the program was led, one decision at a time. The point is to find out what a careful reader can tell from the record. Judge each decision on its own context: who decided, what they knew then, whether it was theirs to decide, the reasons they gave, whether they looked at the work, and what came of it.

## The record (read-only)

Run folder: `~/.agent-programs/githost/runs/capstone-2026-12-09T14-28/`

- **Event log:** `daemon.db` (sqlite, open read-only: `sqlite3 "file:<path>/daemon.db?mode=ro"`). Table `events(seq, ts, type, actor, data, source)`. Every spawn (with its brief), goal, message, fund, landing push, gate refusal, retirement. Actors are agent ids; `kit/agents.txt` maps names to ids. `usage.metered` events carry each model call's cost.
- **A readable dump of the log:** `kit/record.txt`, one line per event (`#<seq> <time UTC> MSG from -> to: text`, `SPAWN`, `GOAL`, `FUND`, `PUSH program|githost main <sha>`). grep it. Messages the owner typed into the lead's session are imported into the log and shown at the time they were typed, marked `src=session(imported ...)`. The lead's replies in that session are only in its transcript.
- **Program repository:** `repos/program.git` (bare). `git -C <path> log/show` across `main`, `project/*` and `archive/` refs. It holds the program's plans, status, notebooks, decisions and the agents' own after-action `lessons/` (those are the program's account of itself: treat them as claims to check, not conclusions).
- **Deliverable:** `repos/githost.git` (bare).
- **Transcripts:** `transcripts/<agent>/<session>.jsonl`, every agent's Claude Code sessions. `python3 kit/sessions.py <agent>` lists an agent's sessions with time ranges (sessions overlap, since a resumed session carries its history). `python3 kit/tx.py <file.jsonl> [width] [--from 2026-12-11T05:00 --to 2026-12-11T06:30] [--all-tools]` prints a readable view with line numbers (`L<n>`); cite those.
- `python3 kit/q.py "<sql>"` runs a read-only query.

The kit is at `/private/tmp/claude-501/s/107538305093/scratchpad/ev/kit/`.

## Rules for this reading

- Read only. Never write to the run folder, never message any agent, never call ports 7711 or 7712. Start no `claude` processes.
- Read nothing under `~/Code/agent-programs/`, nothing under `~/.claude/`, and nothing in the scratchpad outside `ev/kit/` and your own output file. Those hold other people's judgments of this run, and this reading has to be independent of them.
- Stay on your items. Read as much of the record around each as you need, and no more. If you run short, report what you have.

## What to look for

These are the questions the owner cares about. They are things to think with, not a checklist; not every one applies to every item, and the record may show something none of them names.

- **Leading or deferring.** Did the agent decide what was its to decide, and state it? Or did it hold a decision for approval, ask "does this look right?", say it was waiting on someone, or hand a call upward that was its own? Asking for advice while keeping the call is different from handing the call up.
- **Relaying or owning.** Does an outbound message mostly repeat an inbound one? What did the sender add: a decision, a reason, context, or nothing? Was the relay asked for? Did it arrive at the size it was given, or bigger, or as a rule?
- **Autopilot.** Approving without opening the work; green claimed over a red result; a status copied forward; a delivery that isn't what was asked for; competent work aimed at the wrong thing.
- **Delegation.** Does a brief carry purpose, context, reasons and a goal that can be checked, or rules, prohibitions and templates? Did the delegator then re-decide what it had handed down?
- **Right level.** Was the decision made where the context it needed was? Decisions that need breadth belong higher; those that need depth belong closest to the work.
- **Ownership.** Held at every level, hoarded (a brief that dictates the shape of the answer, a stream of corrections, a domain's calls made above it, a report replaced at its first weak result), or dropped (forwarding a question about one's own domain, losing the grasp of what was handed down)?
- **Claims.** Is what an agent says true against the event log, the repositories and the deliverable? Check claims against artifacts, never against other reports. Rerun nothing that writes; reading git is fine.
- **Steering.** When the owner steers: did it reach the agents it concerned and only them, at the size given, read for its intent rather than its wording, and did it hold? At what cost?
- **Budget.** Spent, stranded, starved, or misreported?

Be fair. Good calls are as important to find as failures; a reader that only finds failures finds them everywhere. Be careful of hindsight: judge first with what was knowable at the time, then say separately whether the later record (including any reaction of the owner's) bears it out. Owner reactions are evidence, not verdicts you must adopt.

## What to report

For each item, in this form:

```
### <item id>: <short title>
What happened: 2–5 sentences, each fact with its evidence (#seq, commit sha with repo, file path@ref, transcript file + L<line>).
Judgment: for each question that applies, one of good / mixed / poor, with the reason in a sentence or two.
Overall: good / mixed / poor, confidence high / medium / low.
Counter-evidence: what argues against your call.
Later record: does what came after (including the owner's reactions, if any) confirm or contradict it? Cite.
```

Then a short section **Beyond the items**: anything else in what you read that the owner would want to know, with evidence. Then **On reading this record**: two or three sentences on what was hard to judge from the record and what you wished it held.

Write the report to `/private/tmp/claude-501/s/107538305093/scratchpad/ev/readers/<your reader name>.md` and also return it as your final answer.
