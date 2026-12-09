# The UI

*December 9, 2026. Decisions extracted from the views as built and reviewed against the recorded runs of milestones 1 and 2. The views themselves are in `packages/ui/src/components/`.*

## Who it is for, and what they come to do

One person uses it: the program's owner. In order of how often they come for it:

1. **A glance:** is the program healthy, what is it doing, does anything need me? This happens many times a day, so the answer to the last question lives in the chrome, on every view: the sidebar's **Needs you** lists projects awaiting approval and messages to the owner since the owner last spoke. When it's empty, it says "Nothing right now", so silence is a statement, not an absence.
2. **Talking to the program lead:** answering an escalation, steering. This gets a view of its own, shaped like a chat, because that is what it is.
3. **Oversight:** why did something happen, who decided it? The home view's **Decisions** list, and the org chart's per-agent goals, briefs, messages and transcripts.
4. **What landed:** the repository view, per repository.

## The system

- **Paper, not chrome:** a warm off-white page (`--paper`), a slightly darker sidebar, cards in near-white with hairline borders. Matched to claude.ai by eye. None of its fonts, CSS or marks.
- **Two voices:** a serif (Iowan Old Style, then Palatino and Georgia) for the program's own words: the charter's purpose, goals, the program lead's replies, headings. A system sans for the interface. Mono for SHAs, branches and tool names. `Rich` sets any SHA or backticked span in mono wherever text appears.
- **One accent,** a rust, for what needs the owner and for spend. Model families get quiet pills: Opus purple, Haiku blue-grey, Fable amber.
- **Five agent states, one dot each:** working pulses in the accent; waiting is a ring in slate (a turn held open in `wait`, costing nothing); idle is filled grey; stopped and retired are a faint ring; failed is red. The states are the platform's own words, never softened.
- **Spend is shown against what was given.** A stopped agent's budget shrinks to what it used, so the UI derives "given" from the log (its starting budget plus funding) and shows spend against that. Held reserve appears only while the agent runs.

## Per view

- **Home:** the charter's purpose as the lede, read from `CHARTER.md` on the program repository's `main`. Pending approvals come first, as cards with an Approve button (live only). Then the program lead with its current goal in the serif, the program's spend against its budget, and a per-project breakdown. Then project cards: lead and workers with their state dots, the spend, and the last thing the project said. Then **Decisions**: events rewritten as sentences about decisions, with the platform's bookkeeping (state changes, deliveries, metering) left out. Pushes to `main` and project branches read as "landed"; pushes to proposal branches as "pushed".
- **Org chart:** the tree the spawn records give, indented with a hairline guide. Each row is state dot, name, a word of role only for leads, model and spend. Selecting an agent opens its panel: its goals in order, replaced ones faded, then its brief, its messages, and its transcript read from Claude Code's own record (including worktree folders), with tool calls folded and failed ones in red. A program lead's panel links to its Remote Control session. Stopped agents are dimmed only while others still run, so a finished program reads whole.
- **Repository:** one tab per repository, the program repository first. `main`'s first-parent history, each commit a push landed on marked "Landed on main by X · told Y, Z". That is the prototype's "each merge shown with who was notified because of it", tied by the SHA the notification quotes (`notifiedOf` in `shared`). Branches show ahead and behind `main`, and the message that first reported each tip.
- **Messages:** every message, oldest first, with an arrow for which way it went in the org chart: ↑ reports and escalations, ↓ briefs and notifications, → across. Filters by direction.
- **Program lead:** the owner's brief, the owner's messages and the lead's messages to the owner as a chat, with goal changes as centered markers. A composer sends a message or, with "Set as its goal", steers. In a recorded run the composer says so and is disabled.

## Cuts

- **No creating programs or starting the lead from the UI.** The owner API does both; a first-run flow is product work beyond the proof of concept.
- **No live transcript streaming.** The panel refetches as events arrive, which is enough to follow a run.
- **No graph drawing for the org chart.** An indented tree carries the same structure at any size, and reads at a glance.
- **No per-turn spend charts.** The log has the data (`usage.metered`); nothing the owner decides turns on it yet.
- **No dark mode.**

## Serving

The owner's port serves the built UI and the API from one origin, so the session cookie set by the one-time login link covers both. `?static` loads the event log once instead of streaming it. That mode is for screenshots and for reading a recorded run. `packages/daemon/src/replay.ts` serves a recorded run through the same API, all at once or replayed in time.
