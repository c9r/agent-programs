# githost running its own program: the self-hosting design

*Worked out December 13–14, 2026, between the owner and the owner's side (agent-programs-5), and sent to githost's lead on December 14. It's context to think with, not a spec: githost's teams design their parts, and where they see better than this, they should do better than this. The owner wants the program to start planning and preparing for this work now, with each expert team taking its part and the design worked out across teams together.*

## Decisions for githost to make

The owner raised these while working this out. They're githost's to decide and design, and shouldn't drop.

- **Whether githost stores agents' transcripts (raised by the owner, December 13).** The owner's assumption had been that it wouldn't: you don't chat through githost, and evals judge how agents worked from their actions. But transcripts are different from chat, and they would be useful. Storing them should be optional. What makes them valuable is linking both ways: from an issue, a commit, a review or a decision to the moment in the transcript where it happened, and back. It's githost's decision, and githost designs it. Nothing below assumes either answer; where it mentions transcripts, it's conditional on this.
- **If it does, how and when transcripts reach githost (also raised by the owner, December 13).** Options include:
  - sent once when a session ends, which risks never getting them when a session dies;
  - sent in periodic batches as the session goes;
  - streamed live, for example over a WebSocket, so someone can follow a session as it happens without it becoming chat.

  There may be several paths, chosen in the mod's settings on the client side. Nothing here is decided; it's for githost to work out.
- **Renewing an agent in a fresh session (the owner: "a killer feature").** Because an agent is its identity, grants, budget, reports and record, and a session is only one conversation it has, any agent can be started again in a new session that begins from its record, keeping everything that matters. On December 14 agent-programs did this for githost's lead (`POST /api/lead/renew`, commit 97173ff): after eight compactions its session was carrying its own habits forward as fact, and the fresh one started from the record and its corrected guide. The same day it became a `renew` tool for every supervisor (`0dbabb6`). The reason it works, from the owner's experience: a compacted session believes its own summary and stops looking, and post-compaction instructions to re-read the record almost never take; a renewed session knows what it lacks and reads the record. Always renewing instead of compacting works too, but costs time and tokens, so when to renew is the supervisor's judgment. In githost it would be an action on any agent, open to its supervisor and its person, and recorded as such.

Related: `notebooks/handover.md` (the December 12 requirements, already on githost's `owner-side/convergence` branch as `notes/handover.md`), `notebooks/convergence.md` (why githost is the home), and githost's VISION.md, steps V7–V12 (program repository, `projects/product/VISION.md`).

## Where githost stands (December 13)

**Built, through v0.7.12: the program's *work* can live there.**
- V1–V6: the merge queue, agents and grants (V2's remainder open), overlap and watches, witnessed checks, and issues as goals with parents and children.
- The record home, project pages, the board over issue files with history and real dates, and decisions as files with a phone-first page.
- V10a: githost's own OAuth for MCP connections, so a Claude chat acts as the person; tools for the record, board and decisions; a decision drawn as buttons in a chat, checked in a real MCP Apps host.
- Notifications that settle, and agents taking theirs over their own MCP connection (`take_delivery`, `ack_delivery`).
- The githost mod, part 1 (`plugins/githost`, with a marketplace in githost's repository). It has not run in a live session; agent-programs' program-mod still delivers messages, goals and metering.
- Push hooks, round 1, and self-hosting (setup, sign-in, upgrades with rollback, backup and restore, the deploy guide).

**Not started: the program's *agents* living there.** No issue, no owner: the record moving onto githost (VISION's "the mirror becomes master"), V8a the local runner, the rest of the mod (V10), V9 spend, V11 projects with leads. V7 environments, V8c containers, V8b hooks on every event and V12 evals aren't needed for this program to self-host.

**The program doesn't use githost yet.** Its repositories live on agent-programs' daemon; the owner's dogfood mirrors the program repository read-only every minute.

**What's left, as of December 13:** the record moving onto githost, with agents acting there as themselves; and the agent side, the larger half: the local runner, the rest of the mod, spend, and projects with leads. (An earlier version guessed at durations. They were guesses, and they mean nothing for work agents do in minutes, so this says what remains instead.)

## What the owner set

- **Any Claude Code or Agent SDK session should work just by adding the mod,** or in a more limited way by adding githost's MCP server.
- **The daemon is thin and optional.** Its role is starting sessions githost can't start itself: local sessions, and Claude cloud sessions on a subscription.
- **Budget is meaningful even on a subscription.**
- **Both must hold:** running on subscription accounts on a local machine for personal use, as this program has run, and managed cloud runners on Anthropic's, Cloudflare's or other infrastructure. Large long-running fleets will end up on token billing ("the bait-and-switch on LLM costs is coming").
- **githost should be harness-agnostic eventually,** with tiers of support. Far down the list, but the architecture should allow it.
- **Identity comes from the token, and `whoami` reports it.**

## Runners: where a session runs

**A runner is registered by the user, the way CI has self-hosted runners.** The agent is githost's wherever it runs: its identity, grants, goal, budget and record. A runner supplies only the machine and the model login. Any Claude Code or Agent SDK session joins as an agent by adding the mod; with only githost's MCP server it can act, but nothing reaches it mid-turn.

| Runner | Started by | Billing | How the agent joins githost |
|---|---|---|---|
| Local | the daemon | subscription | the mod |
| Claude cloud | the daemon, or routines | subscription, or an organization's Claude Code usage | the mod, from the repository's committed settings |
| Managed Agents | githost, by API | API key | githost's MCP server, and githost delivering through the events API |
| Containers (Cloudflare or other) | githost | API key, or an organization's Claude Code usage | the mod |

- **Local, on a subscription.** The daemon registers as the user's runner and pulls "start or wake this agent" from githost, as the mod pulls deliveries, so nothing listens on a port. It runs `claude --bg "<prompt>" --plugin-dir … --mcp-config …`, or `claude --resume <id> --bg` to wake, on the user's own login. Claude Code's own supervisor keeps the sessions (`claude agents`, `claude respawn`), so the daemon doesn't supervise processes. `--resume` doesn't restore the plugin and MCP flags, so the runner passes them again. Sleep is the process exiting; wake is a resume on a mention or assignment. Remote Control can also start sessions on a connected machine from claude.ai or the phone (up to 32 by default), with no daemon, as a person's act. A stored login refreshes for at most 30 days, so a headless runner needs `claude auth login` about monthly.
- **Anthropic's cloud.** Claude Code cloud sessions take plugins only from the repository's committed settings or the account, which VISION's V10 already plans for (a marketplace in the repository). Started interactively (`claude --cloud`), from routines (a fire API on the subscription, with repository, environment and connectors fixed in the web UI; 30 fires an hour per routine, 100 per account), or dispatched to an environment. A scripted `--cloud` create with a description is refused; the documented scripted create needs `--environment`. So a subscription-backed cloud session generally needs the local daemon, which is personal use anyway.
- **Managed Agents, on an API key.** githost starts hosted sessions dynamically with `POST /v1/sessions`: a per-session system prompt and first message (`agent_with_overrides`, `initial_events`), per-session MCP servers with credentials in a vault (`vault_ids`), and a GitHub repository mounted at `/workspace/<repo>`. Each session is its own Linux container with common languages, databases and utilities, a shell, file tools, and open or allow-listed egress. User events can be sent mid-run (queued in order; `user.interrupt` stops a response). An idle session is checkpointed, and a new message resumes it with its history; sandbox files last 30 days from creation, fine when the work is in git. A per-session budget pauses it at its cap. Billing is the API key only: list-price tokens, $0.08 per session-hour, $10 per 1,000 web searches. The docs call it "a pre-built, configurable agent harness" and don't say whether it's built on the Agent SDK (the owner's understanding is that it is); its tools match Claude Code's and it discovers `.claude/skills/`, but it documents skills, not plugins or hooks, so the mod doesn't load and githost plays the mod's part from outside. With it, githost starts hosted agents with no daemon anywhere. **Self-hosted sandboxes** let a Managed Agents session's container run on infrastructure you provide, possibly githost's on Cloudflare; today they take only memory resources, not a mounted repository, so the agent would clone itself.
- **Containers, on Cloudflare or elsewhere.** githost runs Claude Code in its own containers on the customer's API key, or as a Claude Code **self-hosted environment** runner (`claude self-hosted-runner`, Linux or macOS, with Docker and Kubernetes recipes; it polls Anthropic for sessions and consumes the organization's Claude Code usage). Self-hosted environments are a beta for Team and Enterprise; the docs don't mention Ultra. Whether a Cloudflare container can host either kind of runner is untested.

**Constant across runners.** The mod is all a session needs, and delivery has to go through it: there's no documented way for a script to send into a running background session. Budget works under both billings, labeled: on a subscription the mod meters from inside and the record says reported; where githost holds the key it measures. Transcripts, if githost stores them (its decision; see the top): a local runner uploads them as the run's log, managed runners keep them as CI keeps logs, Anthropic-hosted sessions keep a reference.

**The constraint.** The Agent SDK docs say third-party products may not offer claude.ai login or rate limits, agents built on the SDK included, without Anthropic's prior approval. A runner on the user's own machine running the user's own `claude` is the user using Claude Code. githost.ai starting sessions on its customers' subscriptions is the case that needs approval, so managed runs use the customer's key or Claude Code's sanctioned paths. So how githost.ai carries customers' model credentials is a design question for githost's teams, inside that constraint.

**What it changes in VISION.** V8a becomes the runner protocol plus the local runner; V8c (containers) is another runner kind, not another system. agent-programs' daemon is the first local runner in all but name, and moving this program means pointing it at githost's protocol one capability at a time.

## githostd: the local runner (proposed, December 13)

*The owner's side's proposal, in answer to the owner's question. A starting point for whoever designs githost's runner, not its design.*

**What it is.** One small process on the user's machine that does what githost can't do from the server: start and wake sessions on the user's own Claude login, give each a credential, and clean up after them. Everything else stays in githost: identity, grants, goals, budget, delivery, the record, the UI. It holds no program state of its own, so losing it loses nothing; on restart it asks githost what it should be running and reconciles.

**Registration.** `githostd register <host>` signs the person in (OAuth device flow) and creates a runner under their account, with a runner credential kept in the OS keychain. That credential is the only real one on the machine, and it can do two things: take jobs for agents whose chain ends at that person, and mint short-lived tokens for the agents it is running. The runner declares its capacity (how many sessions at once), and githost never hands it more; that's the concurrency limit, a hard one, set by the person.

**Pull, never listen.** It holds one outbound connection to githost (a WebSocket, falling back to a long poll) and receives jobs: start agent X, wake agent X, stop agent X. Nothing listens on a port, so it works behind NAT and on a laptop, and a closed lid is just an offline runner.

**Starting a session.**
1. Make the agent's working folder under the runner's root (one per agent, kept across its sessions) and clone through the credential helper.
2. Build the environment from nothing: `CLAUDECODE`, `CLAUDE_CODE_*` and `AI_AGENT` never carried over, plus `GITHOST_URL` and a per-session nonce.
3. Run `claude --bg "Begin." --plugin-dir <githost mod> --mcp-config <githost MCP> --settings <runner settings>` on the user's login. The prompt carries nothing: the mod's SessionStart hook asks githost `whoami` and the agent's brief and goal, so a resume needs no prompt either.
4. Report (harness, native session id, working folder, runner) to githost.

Waking is `claude --resume <id> --bg` with the same flags again, since resume doesn't restore them. Sleep is the session exiting. Stopping is Claude Code's own stop. Claude Code's supervisor keeps the processes; githostd doesn't supervise, it only reconciles `claude agents` against what githost believes is running and reports the difference.

**Credentials never sit in the session.** Git uses `githostd credential` as its credential helper, and the MCP config gets its bearer from `githostd token` through Claude Code's `headersHelper` (to confirm it covers this use). Both ask githostd over a local socket, presenting the session's nonce, and githostd mints a token for that agent, limited to its grant and expiring in minutes. A leaked environment or transcript exposes a nonce that only works on this machine while the session lives, never a token that works from anywhere.

**Cleaning up, which today showed is the runner's job.** When a session exits, githostd ends what it left running in the agent's folder: test servers, workerd and the like (on December 13 two orphaned servers held 30,000 sockets and ran the machine out of ports). When an agent retires, githostd deletes its folder, since its work is pushed. It reports the folder sizes it holds, so the person can see the disk going.

**Transcripts and usage.** On a subscription the mod meters from inside, and githost records the figure as reported. If githost decides to store transcripts (see the top), githostd uploads each session's transcript file when it ends, and whether to upload at all is the person's setting.

**Claude cloud on the subscription.** githostd can also start `claude --cloud --environment <env>` for agents set to run in the cloud. A cloud session can't reach the local socket, so it gets a single-use code in its first message that the mod redeems for a short-lived token; the code expires in minutes and works once. This is the weakest part of the design and the place to look for something better.

**Other harnesses.** The start and resume commands are a per-harness template in githostd's config (Claude Code's built in; `codex exec`, `grok -p` and `agy -p` later), and the session record already has the harness's name.

**The commands.** `githostd register`, `githostd run` (foreground), `githostd install` (a launchd or systemd unit), `githostd status` (capacity, sessions, folder sizes), and the two helpers. githost's own UI shows runners and their sessions, so githostd has no UI.

**What it replaces.** agent-programs' daemon does all of this today, plus hosting the repositories, the MCP server, the gate, the inbox, budget and the UI. Each of those moves into githost in turn (see "The path"), and what's left of the daemon at the end is githostd.

**Open in this design:** `headersHelper` for MCP tokens; the cloud-session code; whether githostd ships as its own binary or as `githost runner` in githost's CLI (githost's call); how a runner's capacity should count sessions that are asleep but hold folders.

## Identity and credentials

**Already built in githost** (its `docs/using/agents.md`): an agent is an account with a login, tokens and a history credited to it and its person. Whoever starts an agent gives it a **grant** (permissions, repositories, refs, expiry, in a fine-grained token's shape) that can only narrow; a wider one is refused, naming the excess. Every agent has a **chain** up to a person and acts with the lowest role in it, and the chain is provenance's "for whom". Tokens are per agent, shown once, rotatable. Revoke ends every token of the agent and of those below it; retire hands its open work to whoever started it; adopt covers a person leaving an organization. The MCP server is called with the agent's own token.

**The pattern** (the owner: "identity comes from the token, and `whoami` reports it"):
1. **Identity comes before the session.** Starting an agent creates its account under its starter, with a grant. The agent outlives its sessions; each session acts as it.
2. **The runner gives a session its credential at start, through the environment,** never in the prompt or a file in the repository. The mod's MCP config sends it as a bearer read from an environment variable, and git reads it through a credential helper.
3. **Short-lived session tokens, recommended.** The runner registers under its own credential and, per start, asks githost for a token for agent X, limited to its grant and expiring in hours; the mod renews it over MCP. A leaked environment or transcript then exposes hours, not the agent. This is the one open design choice, and it matters most for managed runners.
4. **A person adding githost to their own session** signs in by OAuth (built) and acts as themselves, or as an agent they pick; the record names the client (`Via-Client:`).
5. **On Managed Agents,** the token goes in the session's vault for its MCP server, with a git credential for the repository.

**From agent-programs:** the daemon is the only holder of a real credential, and agents get scoped, program-only access. The handover keeps that rule and moves the minting into githost, with the runner the only thing holding a credential beyond one session.

## Other harnesses (far down the list)

A survey on December 13 (web sources; some points inferred or third-party, marked so in its report) found the three main contenders able to reach the full tier:
- **OpenAI's Codex** (CLI, SDKs, app-server). Hooks inject `additionalContext` mid-turn; the app-server's `turn/steer` adds input to a running turn; `codex exec` and `codex exec resume <id>`; usage in `turn.completed`. Codex Cloud has no public API. OpenAI allows third-party harnesses on a ChatGPT login only on the user's own runtime, never serving other users.
- **Grok Build** (Cursor, renamed November 30 after SpaceX bought its maker; CLI 2.0, SDK, Cloud Agents API). `grok -p` and `grok -r <id>`; SDK `run.steer()`; a Cloud Agents API on an API key taking repositories and MCP servers. It reads Claude Code's hook config and `.mcp.json`. Whether its terminal app honors injected hook context is inferred, and its terms on third-party use weren't found.
- **Google's Antigravity CLI** (`agy`, which replaced Gemini CLI for consumers; Jules closes December 31). Hooks inject steps mid-turn (`injectSteps`); `agy -p` and `--conversation <id>`; a hosted agent in the Gemini API. Google allows driving its official CLI headless but bans extracting its tokens.
- Also worth watching: GitHub Copilot's CLI and SDK, and OpenCode.

All have remote MCP over HTTP with OAuth or headers, headless start and resume, usage in structured output, and AGENTS.md and skills.

**Tiers.** Full: delivery mid-turn (an in-session hook that fetches from githost, or a steer API where githost owns the process), plus headless start and resume. Middle: MCP plus start and resume, delivery between turns. Minimal: MCP only; the agent acts, nothing is delivered.

**What keeps githost harness-neutral, most of it already the design:**
- delivery is an MCP tool over a githost queue, with a thin per-harness hook that asks for it and prints it in that harness's shape, falling back to between turns;
- MCP over Streamable HTTP, tools only, with both a static bearer and OAuth;
- instructions in AGENTS.md and skills in `.agents/skills/`, with Claude Code's CLAUDE.md importing AGENTS.md;
- a runner records a session as (harness, native session id, working directory, runner kind), with a start and resume command per harness;
- transcripts kept as files and referenced, never parsed;
- usage read from the driver's event stream where githost starts the session, with in-session metering as the full tier's extra;
- the login belongs to the runner.

So the Claude plugin stays thin, with delivery, goals and identity in githost's MCP server.

## The path to githost (proposed)

1. **Planning and preparing, now.** The owner wants the program to start planning and preparing for this work: the lead takes this in, brings githost-product into it, and each part goes to the team that's expert in it, with the design worked out across teams (the runner touches identity, delivery, the mod, the record and the UI at once). How the program organizes that, and in what order, is its own call. "This program runs on githost" becomes visible as a parent issue with children for its steps, each carrying VISION's "done when" and "retires" and linking this notebook as evidence.
2. **The record moves first:** the program repository hosted on githost rather than mirrored, agents pushing as themselves (V2 for real). Most of it is agent-programs' side, the owner's side's to do: the daemon mints each agent a scoped githost token and points its remotes at githost; until the deployment exists, the harness runs a local githost as master.
3. **One capability at a time,** each retiring a piece of agent-programs: githost's mod beside program-mod (delivery first, since it exists); the local runner, as a goal with its outcome and done-when, the daemon as the reference and this notebook as evidence, githost designing it; then spend and projects with leads. At each step the owner's side adapts the daemon so the program keeps running.

Not to do: deadlines, or anyone outside githost's teams telling them how to build it. When each step starts, and how it's designed, are the program's calls; the owner's side does agent-programs' part of each, when the program says it's ready.

## Open questions

- How much of a runner githost builds versus leaning on Claude Code's supervisor: settled as thin for local; open for containers.
- Whether "start an agent" is an act of its own in githost or a grant plus a run.
- Short-lived session tokens (recommended) versus the agent's long-lived token.
- Where the master record lives before deployment: a local githost the harness runs, the dogfood promoted, or the deployed instance.
- Untested: a Claude Code self-hosted environment runner or a Managed Agents self-hosted sandbox on Cloudflare's containers; Ultra's eligibility for self-hosted environments; per-session plugin injection for cloud or routine sessions.
- How githost.ai carries customers' model credentials, within Anthropic's terms.

## Sources

Claude Code's docs (agent-view, sessions, claude-code-on-the-web, cloud-environments, self-hosted-environments and its reference, configuration and testing pages, remote-control, routines, authentication, plugins/install, agent-sdk/overview); the Managed Agents docs (overview, sessions, events-and-streaming, session-operations, mcp-connector, tools, environments, choosing-an-environment, self-hosted-sandboxes, skills, budgets, reference) and the routines fire API; `claude --help`; githost's `docs/using/agents.md` and VISION.md; for other harnesses, the vendors' docs (learn.chatgpt.com, docs.grok.com, antigravity.google, aistudio.google.com) and press on Grok Build and Antigravity. All read December 13, 2026, by agents of the owner's side, whose full reports are in the session transcript (agent-programs-5).
