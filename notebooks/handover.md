# Handing the program to githost: what agent-programs does, and what githost must do to replace it

*December 12, 2026, the owner's side (agent-programs-5). Written for githost-product and githost's leads as input to argue with, not a spec. VISION.md's steps V7–V12 are the plan; this says what each must cover to retire its piece of agent-programs, from what the platform does today and what running a live program taught. Where a requirement rests on a measurement, it cites validation.md (E-numbers) or build.md.*

## The shape of it

Almost everything agent-programs does is already a githost mechanism, or planned as one: repositories and branches, the record of every act, identity and the tree, landing, goals as issues, steering. The piece githost doesn't have is the one that **runs agents**: starting a session, keeping it alive, getting messages into it, metering it, ending it and keeping what it did. In agent-programs that piece is three things, and githost needs all three:

- **the runner:** where a session executes, how it's resumed with its memory, and what happens to its workspace when it ends;
- **the plugin:** the platform's half inside the session, covering identity, delivery, metering and the tools;
- **the run's record:** transcript, usage, owner acts and prompt versions, kept so an eval can read them.

VISION puts these in V8 (runs), V9 (spend) and V10 (the plugin). The requirements below are what those steps must cover, beyond what their done-when lines say.

## Where sessions run (December 13, with the owner; not yet sent to githost)

Under iteration with the owner before it goes to githost. Two things must both hold: a person can run a program on a subscription on their own machine, for personal use, as this program does today, and githost can run managed cloud sessions on Anthropic's infrastructure, Cloudflare's, or anyone else's. Large long-running fleets will end up on token billing, so the managed path is where scale goes, while the local path remains the personal one.

**A runner is where a session runs, registered by the user the way CI has self-hosted runners.** The agent is githost's wherever it runs: its identity, grants, goal, budget and record. A runner supplies only the machine and the model login. Any Claude Code or Agent SDK session joins as an agent by adding the mod; with only githost's MCP server it can act, but nothing reaches it mid-turn.

- **Local, on a subscription.** A thin daemon registers as the user's runner and pulls "start or wake this agent" from githost, as the mod pulls deliveries, so nothing listens on a port. It runs `claude --bg "<prompt>" --plugin-dir … --mcp-config …`, or `claude --resume <id> --bg` to wake, on the user's own login. Claude Code's own supervisor keeps the sessions; `--resume` doesn't restore the plugin and MCP flags, so the runner passes them again. Sleep is the process exiting, and wake is a resume on a mention or assignment. Remote Control can also start sessions on a connected machine from claude.ai or the phone, with no daemon. A stored login refreshes for at most 30 days, so a headless runner needs `claude auth login` about monthly.
- **Anthropic's cloud.** Claude Code cloud sessions on a subscription or an organization's Claude Code usage, with the mod from the marketplace committed in the repository (cloud sessions take plugins only from committed settings or the account). Started interactively (`claude --cloud`), from routines (fire API; configuration fixed in the web UI), or dispatched to an environment. A scripted `--cloud` create with a description is refused; the documented scripted create needs `--environment`.
- **Managed, on Cloudflare or elsewhere.** githost runs sessions in its own containers, on token billing with the customer's own API key, or as a self-hosted environment runner (`claude self-hosted-runner`, Linux or macOS, Docker and Kubernetes recipes in the docs) consuming the organization's Claude Code usage. Self-hosted environments are a beta for Team and Enterprise; the docs don't mention Ultra, and whether a Cloudflare container can host a runner is untested.

- **Managed Agents, on an API key.** githost starts hosted sessions dynamically with `POST /v1/sessions`: a per-session system prompt and first message (`agent_with_overrides`, `initial_events`), per-session MCP servers with credentials held in a vault (`vault_ids`), and a GitHub repository mounted in the sandbox. User events can be sent mid-run (queued in order; `user.interrupt` stops a response). An idle session's sandbox is checkpointed and a new message resumes it with its history; sandbox files last 30 days from creation, which is fine when the work is in git. A per-session budget pauses it at its cap. Billed to the API key: list-price tokens, $0.08 per session-hour, $10 per 1,000 web searches; no subscription credentials. The docs call it "a pre-built, configurable agent harness" and don't say whether it's built on the Agent SDK; its tools match Claude Code's and it discovers `.claude/skills/`, but it documents skills, not plugins or hooks, so the mod doesn't load. githost plays the mod's part from outside: delivery through the events API, and the agent reaching githost through its MCP server. With it, githost starts hosted agents with no daemon anywhere; the daemon is needed only for subscription use, which is personal use.

**Constant across runners:** the mod is all a session needs, and delivery has to go through it (no documented way exists for a script to send into a running background session). Budget works under both billings, labeled: on a subscription the mod meters from inside and the record says reported; where githost holds the key it measures. Transcripts: a local runner uploads them as the run's log, managed runners keep them as CI keeps logs, and Anthropic-hosted sessions keep a reference.

**The constraint:** the Agent SDK docs say third-party products may not offer claude.ai login or rate limits, agents built on the SDK included, without Anthropic's prior approval. A runner on the user's own machine running the user's own `claude` is the user using Claude Code. githost.ai starting sessions on its customers' subscriptions is the case that needs approval, so managed runs use the customer's key or Claude Code's sanctioned paths. That bears on the owner's reserved call on how githost.ai carries customers' model credentials.

**What it changes:** V8a becomes the runner protocol plus the local runner, and V8c (containers) is another runner kind rather than another system. agent-programs' daemon is the first local runner in all but name; moving this program means pointing it at githost's protocol one capability at a time.

**Other harnesses (far down the list; the owner wants githost harness-agnostic eventually, in tiers).** A survey on 2026-12-13 (web sources; some points inferred or third-party, marked so in the report) found the three main contenders able to reach a full tier: OpenAI's Codex (CLI, SDK, app-server), Grok Build (Cursor, renamed after SpaceX bought its maker; CLI 2.0, SDK, Cloud Agents API) and Google's Antigravity CLI (`agy`, which replaced Gemini CLI for consumers; Jules closes December 31). Each has remote MCP over HTTP with OAuth or headers, hooks that can inject context into a running turn (Codex `additionalContext`, Antigravity `injectSteps`, Grok likely through Cursor-format hook outputs), headless start and resume by session id, token usage in structured output, and AGENTS.md and skills. Grok Build reads Claude Code's hook config and `.mcp.json`. Hosted runs differ: Grok's Cloud Agents API takes repositories and MCP servers on an API key; Google has a hosted agent in the Gemini API; Codex Cloud has no public API. Terms match the Claude case: OpenAI allows third-party harnesses on a ChatGPT login only on the user's own runtime and never serving other users; Google allows driving its official CLI headless but bans extracting its tokens.

What keeps githost harness-neutral, most of it already the design: delivery is an MCP tool over a githost queue, with a thin per-harness hook that asks for it and prints it in that harness's shape, falling back to between turns; MCP over Streamable HTTP, tools only, with both a static bearer and OAuth; instructions in AGENTS.md and skills in `.agents/skills/` (Claude Code's CLAUDE.md importing AGENTS.md); a runner records a session as (harness, native session id, working directory, runner kind) with a start and resume command per harness; transcripts kept as files and referenced, never parsed; usage read from the driver's event stream where githost starts the session, with in-session metering as the full tier's extra; the login belongs to the runner. So the Claude plugin stays thin, with delivery, goals and identity in githost's MCP server.

Sources: Managed Agents docs (overview, sessions, events-and-streaming, mcp-connector, tools, environments, skills, budgets, reference) and Claude Code's docs (agent-view, sessions, claude-code-on-the-web, self-hosted-environments and its reference and testing pages, remote-control, routines, authentication, agent-sdk/overview), read 2026-12-13, and `claude --help`.

## Requirements

### 1. An agent session is a long-lived, resumable run (V8)

A CI job starts, runs and ends. An agent session doesn't: the program lead has run for three days through dozens of restarts.
- **Resume with memory.** A stopped, failed or restarted session continues its conversation in a new process (agent-programs: `resume`, and every harness restart resumes every live agent). A run that can only start fresh loses everything that wasn't pushed. The second memory check measured that cost: a successor that started from the repository alone redid a whole round, taking 19 minutes against the original's 11 (build.md, "The second memory check").
- **Idle is a state, not an end.** Most agents are idle most of the time (23 live, 1 to 4 working, all night). An idle run must release its compute and wake on a message, an assignment or a mention, resuming its conversation. Tonight idle agents held 62 GB of disk until the lead retired them. A sleeping run that keeps only its transcript and what's in git costs nothing.
- **Runs live in two places.** They run on a person's own machine as well as in githost's containers, from the first day. Every agent of this program runs on the owner's Mac, on the owner's subscription login, which works only through the local Agent SDK or Claude Code (prototype.md, "Session backends"). A local runner that registers with githost the way a self-hosted runner does is what lets V8 take over this program before anyone decides how containers carry model credentials.
- **The session's settings are the platform's.** agent-programs found settings that break a program if left at their defaults:
  - worktree isolation off (E28);
  - Chrome off (E29);
  - auto-memory off, so the repository is the only memory (E30);
  - background sessions take only allowlisted plugins (E27);
  - a sandbox per agent that writes only its own folder.

  The runner sets these. They aren't a brief's job.

### 2. Ending a run keeps its work (V8)

When an agent is stopped or retired, whatever it hadn't pushed is out of every other agent's reach, because its workspace is its own. agent-programs now keeps an ended agent's unpushed branches and uncommitted changes under `refs/archive/ended/<agent>/<time>/` and tells the supervisor that ended it (build.md, the second memory check). With that, a successor had every test passing 29 seconds after starting.
- githost must do the same for every run that ends with work in its workspace, container or local.
- Reading that workspace must not run anything the agent controls. The daemon used to run `git status` in an ended agent's clone, where a filter in the clone's config would have run outside the sandbox (E32). Containers make this easier: the workspace is read after the container is gone.

### 3. Delivery into a running session (V10)

Steering works only if a message reaches the agent while it works.
- **Mid-turn and idle.** A message must reach a session in the middle of a turn, and must start a turn in an idle one. agent-programs' program-mod polls the inbox every few seconds and submits each item into the session (prototype.md, "Messaging"). Claude Code's own channels don't reach SDK sessions (E27), so the plugin has to do it.
- **Labeled as the platform's.** A delivered message must be labeled as the platform's, never the owner's, or the agent treats it as the owner's instruction (E13).
- **Goals.** A goal change arrives the same way. The plugin keeps the current goal in the session's context, so steering reaches the agents it concerns without anyone directing them (charter criterion 6).
- **Proof of reading.** The record should show whether a message delivered mid-turn was read. The first eval couldn't tell (evals.md, December 12); agent-programs now records the model's first response after each message entered (`inbox.seen`).

### 4. The person's live conversation with a lead

The owner talks to the program lead live, by Remote Control from a phone or laptop, and that conversation is where most steering happens: 136 owner messages in three days (the review of December 12).
- **The link must survive restarts.** Every harness restart today gives the lead a new Remote Control link, which the owner has to find again. On December 12 that happened twice in twenty minutes.
- **Both sides are in the record.** agent-programs reads both from the lead's transcript since December 12 (evals.md). On githost, transcripts stay off the host; what the record keeps from the conversation is the decisions, committed as files or as the githost acts themselves.
- **githost comes to the conversation, not the other way round** (the owner, December 12). The conversation stays in Remote Control, where Anthropic already solves live conversation. githost doesn't host it or its transcripts. githost's MCP server brings interactive views into it: an approval with what's being approved, a project's status, a branch, a run's evidence. Each view deep-links into githost for the whole picture.

### 5. Identity, the tree and authority (V2, V11)

agent-programs answers `whoami` with an agent's supervisor and reports, reassigns reports when a lead retires, and enforces depth, concurrency and the reserved calls at the spawn gate. VISION's V2 and V11 cover the tree and its grants. Three things the program learned to need:
- **A lead can be granted the right to start projects** within its budget. Without that grant the lead sat blocked on an approval the owner never meant to reserve (STATUS, December 11).
- **Retiring hands over everything:** reports, open work and kept work, to a successor the retiring lead names (`retire(name, successor)`).
- **Agents stop what they started.** A lead once handed the owner `pkill` commands for a server a crashed script left behind (December 12). In a container that's the runner's job when the run ends. On a person's machine, the local runner must stop what a session left running, as agent-programs' process sweep does.

### 6. Spend (V9)

- **Metering comes from inside the session.** Claude Code doesn't report a cloud session's usage to anyone (E5). agent-programs' plugin reports usage on every model request. On a subscription login no proxy can witness the spend, so the plugin's report is the only meter, and the record should say the figure was reported, not witnessed.
- **The rest is already in V9:** exhaustion pauses and tells the lead, and unspent amounts return on stop and retire. The eval asked for one addition: budget state recorded at each fund, stop and resume, which agent-programs now records on those events.

### 7. The record a program needs (throughout)

The first eval of githost read agent-programs' record and found what it still lacks (evals.md, December 12). githost's record should have these from the start:
- who typed each owner act, and from where (agent-programs has this now);
- the prompt each session ran with, and its version (agent-programs has this now);
- every session's transcript, kept as the run's artifact (agent-programs has this now);
- both sides of the person's conversation with a lead (agent-programs has this now, December 12);
- the true time of messages imported from Remote Control (agent-programs has this now);
- when each agent last acted (agent-programs has this now; V2 has "last active");
- whether a mid-turn message was read: delivered and then seen by the model (agent-programs has this now);
- budget state at each change (agent-programs has this now).

An eval run needs read access to all of it under a grant of its own. The first eval couldn't read the bare repositories, because the session it ran in refused git aimed outside its folder.

What that read access is worth was measured on December 13 (evals.md, December 13 evening). Two evaluators in the template's program-eval role judged the same quill program. The one with commits alone wrote a sound review and said its verdict was fragile. The one with the event log and the transcripts (`log` and `transcript` in agent-programs, which every agent can read) found what commits can't show: a lead twice telling the owner a guessed cause as found, a worker's silence after "done", the same check run at four levels at once. Most of those findings cite transcript lines, not events. So a record that keeps the decisions as files and githost acts, without transcripts, would let an eval see what was decided but not what the agent knew when it decided, which is where most of the second eval's findings came from. Whether githost keeps transcripts, or something that carries the same evidence, is githost's call. The quill run is the evidence it can weigh.

### 8. The program's own files (V11)

What a program shares with its agents lives in its repository, and githost reads it from there:
- the charter;
- the roles (`roles/<role>.md`, with the platform's guide as the fallback);
- the program's Claude Code plugins (`.claude/plugins/<name>`, E27);
- the template a program starts from.

Today's reframe, where `.githost/` makes a repository a program's and config names its places, is the right home for what agent-programs now hard-codes:
- that projects are `project/<name>` branches;
- that the charter is `CHARTER.md`;
- where roles live.

### 9. The machine (local runner)

Running a fleet on one person's machine needs housekeeping that containers make unnecessary and the local runner must keep:
- stopping processes a session left running;
- reclaiming an ended agent's disk under pressure, with a grace period and a record of what was removed (agent-programs' reclaim);
- refusing to start runs when the disk is nearly full.

## Where VISION's steps fall short

- **V8's done-when** is "one githost agent works a githost issue from a container run". To retire the daemon from this program, V8 also has to cover:
  - resuming with memory;
  - sleeping and waking;
  - the local runner on a subscription login;
  - keeping an ended run's work.

  The program runs on the local runner, so V8 can retire the daemon only once the local runner exists, whatever containers can do.
- **V10** needs mid-turn delivery and the platform label (E13), not only "a mention reaches its running session".
- **The live conversation with a lead** (requirement 4) belongs in V10: the plugin's views in Remote Control, and a link that survives restarts. The owner feels the link part every day. agent-programs now keeps the link (E36) and shows a first view, `show_status` (E37).
- **No step names the record's gaps** (requirement 7). Each is small, agent-programs has closed them for itself, and V12 depends on all of them.

## The order, from this side

VISION's order stands: the work moves to githost first, then the agents. Within V7–V11, one change makes the takeover gradual instead of all at once. **Build the local runner and the plugin before container runs.** That's V8's local half, then V10. agent-programs' daemon can then hand its sessions to githost one capability at a time while the agents keep running on the owner's machine, and containers come after, once the model-credential decision is made. Each retirement is then testable on this program the day it lands.

## What's the owner's

- **Model credentials in containers:** bring your own key is settled, at V8. How a managed githost.ai carries a customer's key or subscription is a reserved call, since it's billing.
- Nothing else here needs the owner. The rest is githost-product's and its leads' to decide.
