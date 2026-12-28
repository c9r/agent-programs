# Validation

Tests of the prototype's load-bearing assumptions. Each entry says what was run, what happened, and what it means. Entries are a record and aren't rewritten. Where a later entry changes what an earlier one means, the earlier one says so.

Environment: macOS (Darwin 25.4), Claude Code CLI 2.1.339 (2.1.340 from E11 on), Node 26.8.2, pnpm 12.4.2, `@anthropic-ai/claude-agent-sdk` 0.3.337, `@modelcontextprotocol/sdk` 1.32.2. The CLI is logged in with a claude.ai subscription, and no `ANTHROPIC_API_KEY` is set.

Every spawned process ran with the parent session's `CLAUDECODE`, `CLAUDE_CODE_*` and `AI_AGENT` variables removed. A child that inherits them believes it is nested inside the parent. The daemon must remove them too.

## E1. Agent SDK sessions run on the subscription

**Ran:** one `query()` on Haiku, with a scrubbed environment. The script read the `init` message and `accountInfo()`, made the SDK's usage request, and logged every `rate_limit_event`.

**Happened:**
- **Auth:** `init.apiKeySource` was `none`, and `accountInfo().apiProvider` was `firstParty` with a subscription type.
- **Usage request:** returned `subscription_type: "max"` and the plan's usage windows.
- **Rate-limit event:** the SDK emitted one. Only subscription sessions produce it. It reported overage disabled for the organization, so usage can't spill into credits.
- **Cost:** `result.total_cost_usd` was 0.0034. That is the notional price of the API equivalent, not a charge.

**Means:**
- The daemon uses the Agent SDK for local sessions.
- `total_cost_usd` is the measure local budgets use. *Later: every agent's `program-mod` meters usage, and this is the cross-check for local agents (E13).*
- `rate_limit_event` gives the plan's usage windows.
- The docs say a subscription login is for the owner's own use. A product would need API keys, which bears on the concept's pricing question.

## E2. Pushing into a running session, and resuming an idle one

**Ran:** an SDK `query()` in streaming-input mode, run in four steps:
1. Message 1 asked for `sleep 6` via Bash.
2. Message 2 was pushed while that ran.
3. After the result, the session sat idle for 8 s, and then message 3 was pushed.
4. The session was closed and continued twice with `claude -p --resume <id>`.

**Happened:**
- **Mid-turn push:** message 2 was absorbed into the running turn, and the turn produced one result.
- **Idle push:** message 3 was answered in 1.0 s.
- **Resume:** both resumes kept the session id and remembered the earlier messages. They took 1.6 s and 1.3 s end to end.

**Means:**
- A message that arrives mid-turn is seen at the agent's next model call.
- Resuming is the recovery path for a local session whose process died. A closed session can't receive messages (E9), so agents stay live rather than being closed between turns.

## E3. A spawned session mounts the program MCP server

**Ran:** a stateless Streamable-HTTP MCP server with two tools, `whoami` and `send`. It identified the caller by bearer token. An SDK session mounted it over HTTP.

**Happened:**
- **Connection:** the server showed as `connected`.
- **Calls:** the agent called `whoami` and then `send`, and the server attributed both calls to the right agent from the token alone.
- **Tool loading:** MCP tools are deferred, so the agent spent one `ToolSearch` call loading them first.

**Means:** the `mcp` package is one HTTP MCP server, served by the daemon and shared by local and cloud agents. A local agent is identified by a token the daemon mints at spawn, which carries no account credential. A cloud agent is identified by its session id (E5).

## E4. Astro 7 in the pnpm monorepo

**Ran:** a two-package pnpm workspace:
- a `shared` package that exports raw `.ts`
- a `ui` package with `astro@^7.4.14`

Then `pnpm install` and a build.

**Happened:** the install and build were clean, and the page rendered a string imported from the shared `.ts` source. Node 26 also ran `.ts` natively and ran `node:sqlite`.

**Means:**
- No package except the UI needs a build step.
- The daemon uses `node:sqlite`.

## E5. Cloud sessions from this machine

**Ran:** from a throwaway repository:
- `claude --cloud "<probe>"`
- `claude -p --cloud <id> --output-format json "<follow-up>"`
- `claude --teleport <id>`, to read the transcript

**Happened:**
- **Starting a session:** `claude --cloud` refuses to run without an interactive terminal.
  - Under `expect`, after accepting the workspace-trust prompt once, it printed `Created cloud session: <title>`, the `View:` URL and a `--teleport` hint, then returned.
  - With no GitHub remote, it uploaded the local repository.
- **Follow-ups:** `claude -p --cloud <id> --output-format json "<msg>"` took 1.4 s and returned `{"ok":true,"session_id":…,"url":…}`. It never returns the reply.
- **Inside the container:**
  - It runs Ubuntu 24.04.
  - `CLAUDE_CODE_REMOTE_SESSION_ID` holds the session's id, with a `cse_` prefix in place of `session_`.
  - Egress goes through a proxy, which refused an unlisted host (example.com) with 403.
- **Exfiltration check:** the agent refused to POST data to an unknown host.
- **Configuration:** allowed domains and network secrets can be set only in the claude.ai environment editor.

**Means:**
- The cloud backend runs `claude --cloud` under a pseudo-terminal and reads the session id from its output.
- Cloud agents reach the program only through the MCP server, at a host on the environment's allowlist.
- A network secret is shared by every session in its environment, so it holds a program token. The daemon identifies each agent by its session id.
- Quick tunnels change hostname on every run and live under a shared domain. The daemon's public host is therefore a named Cloudflare Tunnel on the owner's own domain.
- The daemon can't see a cloud session's usage. Only the plan's usage windows (E1) reflect it. *Later: the agent's `program-mod` reports it (E14).*

## E6. Keeping a local agent away from the owner's credentials

**Ran:** an SDK session with the following setup:
- an allowlisted environment
- `Read` limited to its clone, plus a few Bash commands including `git *`
- the SDK sandbox, allowed to read and write only the clone, with no network

A decoy file sat beside the clone. The session tried to read it with `Read`, with `cat`, and through a git alias that runs a shell. It also tried an outbound request and writes outside the clone.

**Happened:**
- `Read` and `cat` were refused.
- The git alias got past the tool rules, which `Bash(git *)` matches. The sandbox then blocked it.
- The network request was blocked.
- Writes outside the clone were refused once the sandbox denied them explicitly. Temp directories aren't covered by default.
- Work inside the clone was unaffected.

**Means:**
- Bash in the SDK sandbox, plus an allowlisted environment, keeps the owner's credentials out of a local agent's reach. That is the charter's scoped access.
- The sandbox is needed because `Bash(git *)` can run a shell.

## E7. The subscription login can be checked without a model call

**Ran:** an SDK `query()` in streaming-input mode, calling `accountInfo()` before any message was sent.

**Happened:** it answered in 217 ms with `apiProvider: firstParty` and a subscription type.

**Means:** the daemon checks the login once at start-up. All its sessions share that login.

## E8. A cloud session runs the model it was started with

**Ran:**
- `claude --cloud "<desc>" --model haiku`.
- Then `claude --model haiku --cloud "Reply with only the exact model id you are running as."`, with the reply read through `--teleport`.

**Happened:**
- With `--model` after `--cloud`, the CLI read it as part of the description and failed.
- With `--model` first, the session replied `claude-haiku-5-5`.

**Means:** the cloud backend passes `--model` before `--cloud`.

## E9. Claude Code's messaging reaches the program's sessions

**Ran:** two local sessions, each told to answer any cross-session message by replying to its sender:
- an Agent SDK session started with `extraArgs: { name: 'ap-sdk-probe' }`
- a `claude --bg -n ap-bg-probe` session

From another session, `ListAgents` was checked, then each was sent a message with `SendMessage`. A cloud session was also sent a message asking for a reply. Finally both local sessions were stopped, and one was messaged again.

**Happened:**
- Both local sessions were listed under their names: the SDK one as `interactive`, the other as `bg`.
- The idle SDK session started a turn on its own when the message arrived, and replied. The background session also replied.
- Sending to the cloud session succeeded. The tool reported that a cloud session can message a computer only after the owner allows it in the Claude app on a trusted device, and no reply came.
- Once a session had stopped, sending to it failed: "No agent named 'ap-sdk-probe' is reachable".

**Means:**
- Local agents are Agent SDK sessions named after their agent. Messaging between them is Claude Code's own, and it wakes an idle session. *Later: the program carries its own messages, delivered by the `program-mod` (E13, E14).*
- An agent must stay alive to receive messages, so every live session counts against the concurrency limit until its supervisor stops it.
- A cloud agent can message local agents only once the owner has allowed it on a trusted device.

## E10. `/goal` keeps an Agent SDK session working until its condition holds

**Ran:** two SDK sessions, each sent `/goal <condition>` as input:
1. A goal the agent could meet in one turn: a file containing a number.
2. A goal it couldn't. The session's standing rule was to add exactly 1 to a counter per turn and then end the turn, so reaching 3 took several turns. `/goal count.txt contains 3` was sent after the first turn.

A third session listed its tools.

**Happened:**
- **One-turn goal:** the session answered "Goal set" and worked straight to the condition.
- **Multi-turn goal:** the agent took the counter to 2 and ended its turn. With no further input, the goal check sent it back. It took the counter to 3, and the session then ended.
- **Tools:** `goal` appears as a slash command, but there is no tool through which an agent can set or change a goal.

**Means:**
- A goal makes an agent keep working until it's done, with no one prompting it.
- Only a session's input can set its goal. The daemon controls the input of the local sessions it starts, so it sets goals there. *Later: a mod can run `/goal` from inside the session (E13).* The owner sets the program lead's goal by typing `/goal` in its Remote Control session.

## E11. MCP elicitation reaches the terminal, not Remote Control

**Ran:** first, an HTTP MCP server with two tools, run in an SDK session on Haiku, with an `onElicitation` callback and no settings sources (`settingSources: []`). The agent was told to call both tools.
- `project(name, budget)` sent a form-mode elicitation asking for a budget, with the requested amount as the default.
- `publish(pkg)` sent a URL-mode elicitation pointing at a page on the server. After an accept, it sent the completion notification.

**Happened:**
- **Capability:** the client advertised `elicitation: { form: {}, url: {} }`.
- **Form:** `onElicitation` received the message and the schema. Its answer, an accept that changed the budget from 20 to 12, reached the tool in 14 ms.
- **URL:** `onElicitation` received the URL and its `elicitationId`. After the server's completion notification, the session emitted a `system` message of subtype `elicitation_complete`.
- **The agent:** it couldn't answer either elicitation itself. It reported the owner's answer as the tool returned it.
- **Hooks:** the SDK's types show that an `Elicitation` hook can answer an elicitation without showing it, and an `ElicitationResult` hook can change the answer before it reaches the server.
- **Cost:** `total_cost_usd` was 0.0027.

**Then ran:** the `project` tool alone, from an interactive `claude` session on Haiku driven under `expect`. A second interactive session was started with `--remote-control`, and the owner opened it on a phone while its elicitation was pending.

**Happened:**
- **Terminal:** the session showed a dialog headed "MCP server 'program' requests your input", with the message, a budget field set to 20, and Accept and Decline. Typing 12 and accepting reached the server as `{"action":"accept","content":{"budget":12}}`.
- **Remote Control:** no form appeared. The owner got only a notification that the session needed attention on the computer.

**Means:**
- Elicitation reaches the owner only at the terminal where the session runs. The program lead is reached over Remote Control, so the prototype doesn't use elicitation.
- Its answers also pass through the session, where a hook can forge them.
- The owner's approvals are out of band, through the daemon's owner API.

## E12. Channels deliver into local interactive sessions, not cloud sessions

**Ran:** a dependency-free stdio MCP server that declares the `claude/channel` capability and, 20 s after the session initializes, pushes one `notifications/claude/channel` event asking Claude to write a word to a file. It was mounted from a repository's `.mcp.json`, with `MCP_PROTOCOL_NEGOTIATION=legacy`.
- **Local:** an interactive `claude --dangerously-load-development-channels server:program` session on Haiku, left idle at its prompt.
- **Cloud:** the same repository and flag, with `claude --model haiku --dangerously-load-development-channels server:program --cloud "<brief>"`. Afterward, the session was asked through `claude -p --cloud <id>` to report on the server, and its transcript was read with `--teleport`.

**Happened:**
- **Local start:** Claude Code asked to approve the project's MCP server, then showed a warning about development channels that has to be acknowledged in the terminal.
- **Local delivery:** the event arrived 20 s after initialization, started a turn in the idle session, and Claude wrote the file.
- **Cloud start:** the local CLI showed the same warning, then created the session.
- **Cloud delivery:** in the container, the server started, completed the handshake and sent its event, but the event never reached Claude. No file was written, and the agent found no `program` server among its tools.

**Means:**
- A channel can wake an idle local interactive session and deliver a message labeled with its source.
- A custom channel needs `--dangerously-load-development-channels` and a terminal to acknowledge it. Claude Code's documentation says the flag is ignored with `-p` and in the Agent SDK, so it doesn't reach the prototype's local agents, which are SDK sessions.
- A cloud session runs the server but doesn't register it as a channel, and drops its events silently. Channels can't deliver to cloud agents.
- *Since:* E27 measured the local sessions again on 2.1.346. A background session delivers channels, but only from an approved plugin; an SDK session registers none; `MCP_PROTOCOL_NEGOTIATION=legacy` is no longer needed.

## E13. A mod delivers the program's messages and goals into a local session

**Ran:** a mod, `program-inbox`, as a plugin directory in a repository's `.claude/skills/`. From a `session.start` hook it starts a timer that, every 3 s, calls the `program` server's `inbox` tool with `$.mcp.call`, which uses the session's own MCP connection and credentials. It submits each message with `$.prompt.submit`, and runs a goal with `$.command.run({ command: 'goal', args })`.
- **Local:** an Agent SDK session on Haiku, given the mod through the SDK's `plugins` option and the `program` server over HTTP with a per-agent token. After its first turn it sat idle, with its streaming input open. The server queued a message at 20 s and a goal at 50 s.
- **Cloud:** the same repository, uploaded by `claude --model haiku --cloud "<brief>"` with no GitHub remote. With no server to reach, the mod instead submitted a fixed prompt 20 s after start, and appended a timestamp to a file every 5 s. The session was left idle for about 100 s, then kept busy for 30 s by a foreground command.

**Happened:**
- **Identity:** the server identified each `inbox` call by the agent's token. No credential reached the mod.
- **Message:** delivered about 2 s after it was queued. It started a turn in the idle session. Its origin was `{ kind: 'plugin', name: 'program-inbox' }`, so Claude read it under a sentence naming the plugin as its sender, not as the owner's.
- **Goal:** `$.command.run` answered "Goal set", and Claude worked until the condition held.
- **Cost:** polling made no model calls: 31 polls in 95 s.
- **Cloud:** the mod's folder was in the container, but no prompt arrived and no timestamp was written, idle or busy. The mod didn't run in that session.

**Not tested:** a cloud session from a repository cloned from GitHub, and a plugin added to the account at claude.ai/customize/plugins, which Claude Code documents as the way plugins reach cloud sessions. Whether an idle cloud container keeps a mod's timers running.

**Means:**
- Locally, the program delivers its own messages: the mod pulls them through the agent's existing connection to the `program` server, so delivery needs no socket path, no settings for inbound messages, and nothing outside the session.
- A message arrives labeled as the plugin's, never as the owner's.
- The mod can set a goal from inside the session. The daemon no longer needs to control a session's input to set its goal.

## E14. The mod reaches a cloud session through a marketplace in the program repository

**Ran:** a private GitHub repository, cloned by cloud sessions started with `claude --model haiku --cloud "<brief>"` from a local clone whose remote was that repository. Each copy of the probe mod registered a tool, appended a timestamp to its own file every 5 s, and submitted a fixed prompt 20 s after it started. The first session tried three routes at once:
- the mod in `.claude/skills/`
- the repository as a plugin marketplace (`.claude-plugin/marketplace.json`), declared in its `.claude/settings.json` under `extraKnownMarketplaces` with a GitHub source, with the mod under `enabledPlugins`
- a `SessionStart` hook in `.claude/settings.json` that added that marketplace and installed a second copy at user scope

The agent was then asked to add the marketplace from the clone's own path and install from it. A second, fresh session used only the path route: a `SessionStart` hook running `claude plugin marketplace add "$CLAUDE_PROJECT_DIR"`, with the mod under `enabledPlugins`. It was left idle for 10 minutes.

**Happened:**
- **`.claude/skills/`:** skipped. `claude plugin list` said the workspace wasn't trusted when plugins were scanned. The agent declined to set the trust flag from a script.
- **GitHub source:** failed. The container has no credentials for cloning a private repository over HTTPS.
- **The clone's own path:** the marketplace was added, and both enabled copies loaded into the running session without a restart. `/reload-plugins`, sent with `claude -p --cloud`, answered that it isn't available over a remote connection, and wasn't needed.
- **Unattended:** in the fresh session, the hook added the marketplace 7 s before the first heartbeat. The mod's prompt started a turn in the idle session.
- **Idle:** 115 heartbeats in 10 minutes, at most 5 s apart except for one 39 s gap. A 2.5-minute idle stretch in the first session showed no gap over 5.0 s.
- **Starts:** the fresh session's mod submitted its 20 s prompt twice, so a mod can start more than once in one session.

**Not tested:** the mod calling the `program` server from the cloud, which needs the tunnel. A goal run by the mod in a cloud session. Idle stretches longer than 10 minutes.

**Means:**
- The program repository ships the mod as a plugin marketplace, enables it in `.claude/settings.json`, and adds the marketplace from the clone with a `SessionStart` hook. Every cloud agent then runs the mod, with no credential, no network and no setup by the owner.
- An idle cloud session keeps running the mod, so the mod can deliver messages and goals to it as it does locally (E13).
- Delivery must tolerate the mod starting more than once: the inbox clears as it's read, so each message reaches the session once.

## E15. The program lead runs as a background session with Remote Control

*December 9, 2026. From here on, Claude Code CLI 2.1.340 and the SDK's `query()` pointed at that CLI.*

**Ran:**
- An Agent SDK session on Haiku with `settings: { remoteControlAtStartup: true }`, then `/remote-control` sent as input.
- `claude --bg -n <name> --remote-control <name> --model haiku "<prompt>"` in a fresh git clone, then `claude agents --json`, `claude logs <id>` and `claude stop <id>`.
- The same with the daemon's full argument list: `--permission-mode dontAsk`, `--setting-sources project,local`, `--settings`, `--mcp-config` with `--strict-mcp-config`, `--plugin-dir` for the program-mod, `--add-dir` for the deliverable's clone, and `--session-id`.

**Happened:**
- **SDK:** the setting started no bridge, and `/remote-control` answered "isn't available in this environment".
- **Trust:** `claude --bg` refuses a folder that hasn't been trusted: "Workspace not trusted. Run `claude` in … once and accept the trust prompt". Trusting a parent folder doesn't cover a git repository inside it, and every `--add-dir` folder needs trust too. Accepting the prompt once in a throwaway interactive session under `expect` sets `hasTrustDialogAccepted` for that folder, and `--bg` then starts.
- **Remote Control:** the session's terminal output showed "/remote-control is active · Continue here, on your phone, or at https://claude.ai/code/session_…". `claude logs` prints it.
- **The full argument list:** the session loaded the mod and the `program` server. The mod delivered its goal and the owner's message, and metered its usage. The lead called `whoami` and `wait`, and answered the owner within 3 s of the message.
- **Session id:** `--bg` ignored `--session-id` and took an id of its own. `claude --bg` prints its short id (`backgrounded · 3f64ddb2`), which is the session id's first eight characters, and `claude agents --json` maps it to the full id. A `claude stop` aimed at the id the daemon had passed found nothing, and the session kept running until it was stopped by its real id.
- **Permission mode:** without `--permission-mode`, a background session starts in auto mode.

**Means:**
- The program lead is a background session, not a session under a pseudo-terminal. The daemon needs no terminal, the owner reaches the lead over Remote Control or with `claude attach`, and Claude Code keeps the session.
- The daemon accepts the trust prompt once for each of the lead's clones: folders the platform made itself.
- The daemon reads the session's id from `claude --bg`'s output, never assumes the one it asked for.
- *Later (E36, 2.1.346):* `claude --bg --resume <id>` with options starts a copy, with an id and a Remote Control link of its own. `claude respawn` restarts a session in place and keeps both, so the daemon restarts the lead with it.

## E16. `/goal` keeps sending a waiting agent back; a `wait` tool holds its turn open instead

*December 9, 2026.*

**Ran:** `fixtures/live/smoke.ts`: a Haiku worker on the local backend, with the goal "You have sent probe-lead a message that contains the codeword probe-lead sent you." Its brief had it report, then wait for the codeword. The script held the codeword back for 90 s, then sent it. A second run, after the change below, held it back for 120 s.

**Happened:**
- **Ending the turn to wait:** the worker reported, said it was waiting, and ended its turn. The goal's Stop hook judged the condition unmet and sent it back. It said it was waiting again, nine times in 31 s, until Claude Code overrode the hook: "A hook blocked the turn from ending 9 consecutive times—overriding and ending turn." The goal stayed armed. 14 model requests went to waiting. When the codeword came, the next turn ended the same way, with the evaluator called again.
- **Metering:** the mod metered $0.0134 for the session, and the SDK reported $0.0189. The goal evaluator's model calls don't pass through `turn.step`, so the mod never sees them.
- **With `wait`:** the worker called `wait` after reporting, and the call stayed open for 120 s with no model request. The codeword came back as the tool's result, and the worker answered 1 s after it was sent. The session cost $0.0080 by the SDK's count, against $0.0189 before. The mod metered $0.0062 of it.
- **A race in the first `wait`:** when `wait` only announced that a message had arrived, leaving delivery to the mod's 3-second poll, the worker called `wait` again before the mod had put the message in. The mod then took the message from the inbox, its prompt queued behind the open call, and the call waited for a message that had already been taken.

**Means:**
- An agent waiting with a goal set mustn't end its turn: with `/goal` armed that costs about ten requests per wait, every wait. Leads wait most of the time.
- The `program` server has a `wait` tool. It returns the messages themselves, at once if any are queued, or as soon as one arrives, for up to ten minutes. While a wait is open, `inbox` leaves messages for it, so each reaches the session once. Goals still go to the mod, which runs them as `/goal`. A tool call the mod has already submitted a message behind doesn't block: the mod's `tool.call` hook turns a `wait` into a zero-second one while its prompt is in flight.
- The mod's metering undercounts by the goal evaluator's calls, about a quarter of a small session's cost. For local agents, the SDK's cost is the cross-check.
- *Later: E22 removed `wait`, because it made a waiting agent unreachable, and with it `/goal`.*

## E17. Claude Code cuts a long MCP call short: at 300 s in an SDK session, at 120 s in a background session

*December 9, 2026. Observed in milestone 2's first live run (`fixtures/runs/m2-2026-12-09T03-04-10.stalled.jsonl`), not set up as an experiment.*

**Happened:**
- **Agent SDK session:** a worker's `wait`, called with no `seconds` (then 300 by default), returned "MCP server "program" tool "wait" sent no response or progress for 300s; aborting." `MCP_TOOL_TIMEOUT` was 15 minutes in its environment. The message advises a per-server setting, and the SDK's `McpHttpServerConfig` has a `timeout`, which its documentation calls a hard wall-clock limit that progress notifications don't extend.
- **Background session (the program lead):** a `wait` still open after 120 s came back as "MCP tool "program/wait" is still running after 120s. It was moved to the background as task … you'll receive a notification with the result when it completes." The turn went on, the lead ended it, and the goal's Stop hook sent it back. The call kept running in the daemon. The lead then called `wait` again, so two were open. When a merge request arrived, the older, backgrounded one took it, and its result went to a task notification that hadn't reached the lead four minutes later. The newer one answered that nothing had arrived. The lead was left waiting for a request it had already been sent, and the run stalled.

**Means:**
- `wait` answers within 240 s for SDK sessions, and within 110 s for the program lead's background session. A long wait is a series of calls, one model request each.
- Only the newest `wait` of an agent takes messages. A new call ends the previous one at once with nothing, so a backgrounded or abandoned call can never swallow a message.
- The `program` server is configured with a 15-minute per-server timeout as well.

## E18. A background session runs with Claude Code's service's environment, not its caller's

*December 9, 2026. Found in milestone 3's live runs.*

**Happened:**
- Every push in milestone 3's second run was attributed to no one. The agents' commands set `GIT_CONFIG_GLOBAL=/dev/null`, and one transcript showed the program lead holding a `GIT_CONFIG_GLOBAL` from the previous run's directory.
- `claude --bg` hands a session to a long-lived Claude Code service, `claude daemon run --origin transient`, which keeps pre-started spare sessions (`--bg-spare`). The service's environment, read with `ps eww`, was the environment of the `claude --bg` call that first started it: an earlier run's program lead, with that lead's `GIT_CONFIG_GLOBAL` and `XDG_CONFIG_HOME`. Every later program lead inherited them.
- The program lead noticed. It wrote a workaround into the program repository's process for every agent's git commands, and in milestone 5's run told the owner that "the git config pointing at the m3 run is still worth fixing", because the stale config blocked its own commits.
- The same variables in the session's settings file, under `env`, reached the session: a Haiku lead in a background session, on a service still holding the stale environment, reported its own `GIT_CONFIG_GLOBAL`.

**Means:**
- Whatever a background session needs in its environment goes in its settings file's `env`, which the daemon writes for every agent.
- Nothing the platform relies on is read from a push's environment, which the agent controls. Each clone carries `push.pushOption = agent=<name>` in its `.git/config`, which the sandbox won't let the agent rewrite, and the agent's global git config carries it for clones the agent makes itself. The bare repositories advertise push options, and the post-receive hook reads the agent from them. A push without one falls back to the clone that most recently moved a local branch to the pushed commit.
- *Superseded since:* every push now goes to the daemon's git server over HTTP, which names the agent it authenticated by token as `REMOTE_USER` for the hooks (see E21). Push options and the fallback are no longer read. What the platform relies on is still never read from the agent's environment. A commit's author is whatever the agent sets, so the repository views' authors are claims; `REMOTE_USER` is the record.

## E19. A cloud session's default network drops workers.dev, and wrangler can deploy the relay

*December 9, 2026.*

**Ran:** a throwaway Worker, `ap-relay-probe`, deployed to `https://ap-relay-probe.vizmodeai.workers.dev` with the wrangler login already on this machine (vizmode's, an OAuth token with Workers write). Then a cloud session with default environment settings (`claude --model haiku --cloud …`), asked to `curl` the Worker and `https://example.com`. Afterwards the Worker was deleted.

**Happened:**
- **The deploy** worked with no new login. The token has no tunnel scope, and doesn't need one.
- **The cloud session:** both requests failed as network errors, the connection dropped. Nothing reached the Worker.

**Means:**
- No `cloudflared` login and no tunnel. The daemon's public endpoint is a relay Worker on `workers.dev`, which the daemon connects out to.
- Cloud agents still need their environment to allow the relay's hostname. That setting exists only in claude.ai's environment editor, so it is the owner's one step: an environment with limited network and `agent-programs-relay.vizmodeai.workers.dev` allowed.
- No network secret. Each cloud agent gets its own scoped token from the daemon, as local agents do. Tokens are program-only, never account-wide, which the charter allows in containers.

## E20. Every route from a cloud session to the daemon needs one setting from the owner

*December 9, 2026.*

**Docs** (code.claude.com, `cloud-environments`, `mcp` and `self-hosted-environments`, read December 8):
- **Default network:** a new environment starts at Limited with the package-manager allowlist. That list includes GitHub, `*.amazonaws.com`, `*.googleapis.com` and `*.r2.cloudflarestorage.com`, and has no `workers.dev`, `pages.dev`, `trycloudflare.com` or other tunnel hosts.
- **Changing the network:** environments are added and edited only in claude.ai's environment dialog. `/remote-env` only picks the default environment. No flag, repository file or server-managed setting adds an allowed domain.
- **Self-hosted environments** (`--environment ccpool_…`) are Team and Enterprise only, and need an Owner to enable them in admin settings.
- **Connectors** reach a cloud session from outside the allowlist, but adding a custom connector is also a claude.ai step.

**Ran:** a private repository, `c9r/agent-programs-relay-probe`, and a cloud session started on it with `claude --cloud` (session `session_01JNVfinNHKNA44eYtawvgkR`). It had no `origin`: the session was seeded from a local bundle. So `fetch` and `push` failed, and `api.github.com` answered 403 for the repository. GitHub reaches a cloud session only for repositories the Claude GitHub App is installed on, and installing it is a GitHub settings step.

**Means:** every route to the daemon needs exactly one owner setting. One of: an allowed domain in an environment, a connector, the GitHub App on a repository, or a self-hosted environment. The allowed domain is the smallest of these, so milestone 4 stays as E19 has it.

## E21. With full network, a cloud session reaches a Worker, holds requests for minutes, and knows its own id

*December 9, 2026. The owner set the default cloud environment's network to Full.*

**Ran:** a probe Worker on `workers.dev` that echoed each request's headers and could hold a request open for a set time. A cloud session (`claude --model haiku --cloud`, session `session_01JNVfioTJxwtgbgkjwb1qwW`) ran a script that listed its environment's names, sent a request with a custom header, and posted the results back to the Worker. A follow-up through `claude -p --cloud` then held requests for 60, 110, 170 and 250 s. Afterwards, the relay itself was tested from this machine: a 3 MB body each way, a held request whose caller hung up, and a connection with the wrong key.

**Happened:**
- **Reach:** the Worker and `example.com` both answered. The container's traffic goes through a proxy (`HTTPS_PROXY` is set), which passed the custom header through untouched.
- **Identity:** inside the container, `CLAUDE_CODE_REMOTE_SESSION_ID` is `cse_01JNVfioTJxwtgbgkjwb1qwW`. The CLI printed `session_01JNVfioTJxwtgbgkjwb1qwW` for the same session: same suffix, different prefix.
- **Held requests:** all four came back 200 after their full time, the longest at 250 s.
- **The relay:** the 3 MB bodies came back byte for byte, and a caller hanging up aborted the request at the daemon. A connection with the wrong key was refused.
- **Toolchain in the container:** git 2.43 and Node 22.

**Means:**
- The daemon's public endpoint is the relay: a Worker plus one Durable Object per program channel. The daemon holds a WebSocket open to it, and agents' requests travel over that socket to the agents' port. The relay holds no credential and decides nothing.
- A cloud agent is identified by its session id, matched on the part after the prefix. The repository's `.mcp.json` sends it as `X-Agent-Session`, from `${CLAUDE_CODE_REMOTE_SESSION_ID}`, and so does git. No token or secret enters the container.
- Git reaches the program's bare repositories through the same relay, served by `git http-backend`. The daemon names the identified agent as `REMOTE_USER`, so a push's pusher can't be spoofed. No GitHub copies are needed.
- A `wait` can be held through the relay as long as the session's own tool-call limit allows.

## E22. With `wait` gone, `/goal` still sends a waiting agent back, and no wording of the goal fixes that

*December 9, 2026. Claude Code 2.1.340.*

**Why:** the owner found the capstone's program lead unreachable: 24 minutes into a `wait`, a message the owner typed into its session sat queued behind the open call. `wait` (E16) held every agent's turn open so that `/goal` wouldn't send it back, and in doing so kept anyone from reaching it. An ended turn is the waiting state; the question was what `/goal` costs once agents end their turns again, and whether it can be made to accept waiting.

**Ran:** `fixtures/live/smoke.ts`, a Haiku worker on the local backend that reports, then waits for codewords from a stand-in lead, with `wait` removed from the platform. The goal checks were read from the session's transcript (`goal_status` entries).
1. `/goal` armed with the goal as given (`smoke-2026-12-09T19-05-48`, one 90 s wait; `smoke-2026-12-09T19-07-41`, one 30 s wait).
2. The goal armed with a clause: "Until then, this goal also holds whenever you have done all you can for now and are waiting for a message." Once with one wait (`goalprobe-2026-12-09T19-07-59`), once with two (`smoke-2026-12-09T19-14-49`), where the mod also armed the goal again whenever a message woke the agent.
3. No `/goal`: the mod delivers the goal as a message and puts it in the session's opening context (`smoke-2026-12-09T19-19-35`, two 60 s waits).

**Happened:**
- **As given:** the worker reported, said it was waiting and ended its turn. The check judged the goal unmet and sent it back nine times in 18 s, until Claude Code overrode it ("A hook blocked the turn from ending 9 consecutive times"). The goal stayed armed. 10 and 11 model requests went to each wait. In the second run, one of the turns the check forced produced a message to the lead: "I have not received a codeword from you. Please resend it."
- **With the clause, one wait:** the first check judged the goal met, because the waiting clause applied. The wait took 2 requests. But a goal judged met is cleared: after the codeword arrived, the turn ended with no check at all.
- **With the clause, two waits:** the check judged the same clause the other way, all nine times: "The second part, that the goal holds while waiting for a message after doing all one can, does apply... Since the first clause is unsatisfied, the condition is not met." The first wait took 10 requests. Arming the goal again on the first codeword armed it on top of a goal the override had left armed, and the second wait took 18. $0.031 for the session.
- **No `/goal`:** no goal checks. The waits took 2 and 1 requests, the turns already running when each began. The goal was in the session's context, the push over HTTP worked, both codewords came back. $0.0069 for the session.
- **A regression, found here:** in the first run the worker's push failed: "Failed to connect to 127.0.0.1 port 50127." Since agents push over HTTP to the daemon (`f105e7d`), every local agent needs loopback, and the sandbox refuses loopback connections unless `allowLocalBinding` is set. The scripted suite missed it: scripts run git outside the sandbox.

**Means:**
- Goals are not `/goal`. The platform holds each agent's goal; the mod delivers a new one as a message from whoever set it, and adds the current one to the context a session opens with and gets again after each compaction. Agents end their turns to wait, and the next message starts the next turn. No `wait`, no reprompts, and anyone can reach an agent at any time.
- The goal's check was the one thing `/goal` added, and it can't tell waiting from stopping short: its judgment of the same clause flips between runs, and a goal it judges met is gone. Keeping an agent at its goal is the agent's judgment, with its supervisor watching its reports.
- Every agent's sandbox allows local binding, which is what admits loopback connections.
- *Reverse if:* Claude Code's goal check learns to pause while a session waits on input it can't produce, in every kind of session. (A `PauseGoal` tool exists, but only in interactive local sessions.)


## E23. A restart that kills a turn loses what was queued for the session, unless the inbox keeps items until the session takes them in

*December 10, 2026. Claude Code 2.1.341.*

**Why:** after githost's harness restarted at 04:20 UTC, three agents took no turn for twelve minutes. Each had been mid-tool-call. The inbox cleared an item as soon as the mod read it, before the session took it in.

**Ran:** `fixtures/live/busy-restart-smoke.ts`. A Haiku worker runs a four-minute foreground command, and a message carrying a code word is sent to it 20 s in. The mod pulls the message, which queues behind the command. Then the daemon closes and another starts on the same root, resuming the session.
1. The old daemon, where reading an item takes it out of the inbox (`fixtures/runs/attempts/busy-restart-smoke-1.txt`). The resumed session loaded the new mod from disk, whose `ack` the old daemon didn't have.
2. The inbox keeps each item until the mod acknowledges it, after `prompt.submit` resolves without a drop. It hands an item to a session once and hands everything unacknowledged to the next session (`busy-restart-smoke-2.txt`).

**Happened:**
- **Before:** the code word never reached the resumed session. Nothing came back in four minutes. The restart notice did arrive here; in githost, sessions resumed after a killed tool call got Claude Code's synthetic "No response requested." and the notice never entered their transcripts.
- **After:** 11 s after the restart, the worker answered both the code word and the restart notice. The command killed by the restart (exit 137) was not run again.
- `prompt.submit` with `wait: false` resolves when the prompt enters the turn, not when it is queued. In run 2 the session's transcript has the code word queued at 04:53:04.09, 80 ms after it was sent, and no acknowledgement in the event log before the restart at 04:53:13. The new session queued it again at 04:53:17.9, took it into the turn at 04:53:19.52 (`absorbed_mid_turn`), and the acknowledgement followed at 04:53:19.53.

**Means:**
- An inbox item leaves the inbox when the session takes it in (`inbox.delivered` is written then), and a relaunched session is handed whatever the last one didn't take in. A stopped agent's inbox is cleared, as before.
- The mod offers any dropped item again, whatever the drop's reason, at the end of each turn and at most every 15 s while no turn ends.
- *Reverse if:* `prompt.submit` comes to resolve at queueing. The acknowledgement would then have to follow a signal that the prompt entered the turn.

## E24. Inside Claude Code's sandbox, pnpm 12 can't verify any TLS certificate unless the sandbox opens macOS's trust service, and zsh's heredocs need a folder of their own

*December 10, 2026. Measured with `fixtures/live/tmpdir-smoke.ts`, a Haiku worker sourcing a probe in its own Bash tool shell, which writes what it prints to a file the harness reads.*

**Happened:**
- `pnpm view is-number version` failed with `invalid peer certificate: OSStatus -26276` (`errSecInternalComponent`), while `curl` to the same URL through the same proxy got 200. pnpm 12 checks certificates through the Security framework, which asks the `com.apple.trustd.agent` service. Claude Code's sandbox denies that lookup unless `sandbox.enableWeakerNetworkIsolation` is set; curl and Node carry their own roots.
- `SSL_CERT_FILE` pointing at the machine's roots changed nothing: same error. An agent in githost recorded it as the fix, because the install it tried next fetched nothing (`reused 323, downloaded 0`) from a store that already held every package. githost's agents had hit the error since the program's first hour (14:39 on December 9).
- With `enableWeakerNetworkIsolation: true`, the same fetch returned `7.0.0`. With `TMPDIR=/tmp/claude-501` instead of the agent's own, the fetch hung past the tool's 2-minute limit.
- A `denyWrite` glob of `/private/tmp/claude-501/*/**` refused the shell's own `cwd-XXXX` file at that folder's top level, so `cd` stopped carrying over: the sandbox's `/**` matches nothing as well. `*/*/**` refused a write into another session's subfolder and left `cd` working.
- Claude Code hands its shell `TMPPREFIX=/tmp/claude-501/zsh`. With that folder closed to reads, every heredoc failed: `can't create temp file for here document: operation not permitted`. Exporting `TMPPREFIX` under the agent's own `tmp` from the file Claude Code sources before each command fixed it.

**Means:**
- The sandbox opens the trust service when the program reaches the web. The service fetches whatever a certificate names, which reaches past the domain list, but such a program already reaches any domain through WebFetch. Without the web it stays closed, and pnpm installs only what the program's store holds.
- Each agent's `env.sh` sets `TMPPREFIX` beside `TMPDIR`.
- Agents can't write inside the shared Claude Code folder's subfolders, where the owner's sessions keep scratchpads and task outputs; its top level stays writable for the shell.
- *Reverse if:* WebFetch comes to be confined to a domain list, or pnpm gains a verifier that reads roots from a file.

## E25. An agent's processes are known by their environment, except macOS's own binaries, and the ones its commands left behind are found by walking up to launchd

*December 10, 2026. Measured on the machine running githost, with `ps -E -ww` from a Node script, and in `fixtures/scripted/processes.test.ts`.*

**Happened:**
- A process started with `TMPDIR=/x/agents/alpha/tmp` showed it under `ps -E` when it was `node`, and didn't when it was `/bin/sleep` or `/bin/sh`, inside the sandbox or out. macOS hides the environment of its own protected binaries. Xcode's `git` showed it.
- Sandboxed commands carry `TMPDIR=/tmp/claude-501` from the sandbox, with the agent's folder in `CLAUDE_CODE_TMPDIR` and, after `env.sh` runs, in the `TMPDIR` their own children get. Matching either variable finds them.
- On githost at 03:50 UTC, 15 agents had marked processes, from 1 to 55 each. Every agent's session was a `claude` whose parent was the harness (pid 853), and each command's chain led up to it. One tree reached launchd instead: scale-worker's `git push` to a test server, three processes hung for 78 minutes. By hand, a few minutes earlier, the same check found scale-engine's `node scripts/serve.mjs` with its engine, runner and a Node child (4 processes, 48 minutes), and the push's parent (70 minutes). All were ended; none was visible to its agent.
- The program lead's background session had no marked process at the time, so whether its commands carry the mark wasn't seen.
- The program lead's background session runs as `~/.local/share/claude/versions/2.1.345`, not as `claude`, under Claude Code's `claude --bg-pty-host`. A walk that knew a session only by the name `claude` passed it and stopped at the pty host, which held its tree by luck. Under a system shell at launchd, the same walk would have taken the session with its commands.

**Means:**
- The daemon knows an agent's processes by either variable, and a shell above them by what it started. A Claude Code session is `claude` or `…/claude/versions/<version>`. An unmarked top counts only when it is a system binary holding no session and not the daemon, so a terminal at the top of the tree is never taken for the agent's.
- *Reverse if:* agents' commands come to run in their own process groups or containers that end with the session, which makes the sweep moot.

## E26. Every headless Chrome screenshot holds the owner's display awake for its length

*December 11, 2026. Measured on the machine running githost, with `pmset -g log`, and one probe: system Chrome with `--headless=new --screenshot`.*

**Happened:**
- The power log showed Chrome creating `NoDisplaySleepAssertion` locks 950 to 1,679 times an hour through the evening of December 10, from githost's gates (Chrome for Testing under `node --test`), its design studio's capture batches and this repository's own design agents. The display, set to sleep after 5 idle minutes, never got 5 minutes: after midnight the longest gap was about 4.
- The probe's one screenshot created exactly one lock, named "Capturing", and released it when the capture ended. Launching Chrome and loading the page created none.
- githost's design-gate then found the way around it: a frame from a DevTools screencast (`Page.startScreencast`) comes from a frame-sink video capturer and takes no lock, while `Page.captureScreenshot` raises Chromium's capturer count with stay-awake set (`WebContentsImpl::IncrementCapturerCount`). It measured 0 assertions with `pmset`, and frames byte-identical to screenshots (githost `tests/ui/shoot.mjs`, landed with #121 at `ba6f0f86`). Not measured on this side.
- Asked about caffeinate earlier, the owner's side read `pmset -g assertions`, which shows only the locks held at that instant, saw none for the display, and said nothing held it awake. The log over time was the right instrument.

**Means:**
- On an owner's machine, screenshots have a cost beyond time: each one wakes the owner's display. Capture with screencast frames, which take no lock, and only as often as there's something to look at. The role guides say so where they describe the program's browser.
- *Reverse if:* agents' browsers move off the owner's display session (a container, a remote browser, or cloud agents).

## E27. Channels reach a background session from an approved plugin, and never an Agent SDK session

*December 11, 2026. Claude Code CLI 2.1.346, and the SDK's `query()` (0.3.337) pointed at that CLI, as the daemon runs it. Haiku throughout, on the subscription login.*

**Why:** the program-mod delivers every message by submitting it as text (`$.prompt.submit`), with the sender's name written into it (E13). Channels are Claude Code's own way to bring messages from several sources into a session, each labeled with its source. E12 found they worked only in a local interactive session, behind `--dangerously-load-development-channels` and a terminal acknowledgement. Cloud no longer matters here, and Claude Code has changed since, so the question was open again for the two kinds of local session the platform runs: Agent SDK sessions for agents, and a `claude --bg` background session for the program lead.

**Ran:** a dependency-free stdio MCP server that declares `claude/channel` and, when a trigger file appears, pushes one `notifications/claude/channel` event with `meta: { sender: 'alice', kind: 'message' }`. The event asks Claude to reply PINEAPPLE and quote back the whole message it received. Each session first answered a one-word prompt, then sat idle for 5 to 10 s before the push; delivery was read from the session's JSONL and its `--debug-file`, whose MCP lines name each channel's gate verdict.
1. **Interactive, as E12's baseline:** `claude --dangerously-load-development-channels server:chan` under expect, with the warning acknowledged.
2. **Agent SDK, idle with its input open:** with `extraArgs` carrying the development flag; then `--channels server:chan`; then `--channels plugin:fakechat@claude-plugins-official`, Anthropic's approved demo channel, installed at project scope in the scratch folder.
3. **`claude -p --input-format stream-json`**, stdin held open, with the approved fakechat channel.
4. **Background:** `claude --bg` with the daemon's lead flags (`--permission-mode dontAsk`, `--setting-sources`, `--mcp-config`, `--strict-mcp-config`): with the development flag; with `--channels plugin:fakechat@claude-plugins-official`.
5. **A custom channel shipped in a plugin**, as the program-mod is shipped: a directory marketplace `e27-mkt` holding plugin `e27chan`, whose `.mcp.json` runs the same server, installed at project scope. In a background session with `--channels plugin:e27chan@e27-mkt`, alone and then with the hidden host flag `--managed-settings '{"channelsEnabled":true,"allowedChannelPlugins":[{"marketplace":"e27-mkt","plugin":"e27chan"}]}'`, the CLI form of the SDK's documented `managedSettings` option.
6. **Acknowledged, then backgrounded:** the interactive session of run 1, sent to the background with `/background` after its first turn.

**Happened:**
- **Handshake:** 2.1.346 first probes a stdio server with `server/discover` for protocol revision 2026-07-28. A server that answers "method not found" gets the earlier `initialize` and stays a channel. `MCP_PROTOCOL_NEGOTIATION=legacy`, which E12 needed, no longer is.
- **Interactive:** the warning still needs the terminal ("WARNING: Loading development channels … I am using this for local development"). The event woke the idle session within a second. The TUI showed `← chan: Reply with exactly the word PINEAPPLE…`. The JSONL holds a user entry with `origin: { kind: 'channel', server: 'chan' }` and `isMeta: true`, whose content Claude quoted back exactly:
  ```
  <channel source="chan" sender="alice" kind="message">
  Reply with exactly the word PINEAPPLE, then on a new line quote verbatim …
  </channel>
  ```
- **Agent SDK, every variant:** no turn in 30 s. The server connected, but the debug log has no channel verdict for any server, the approved fakechat included: the gate that every other session runs ("Channel notifications registered", or "skipped: …") never runs in a non-interactive session. Neither the development flag nor `--channels` changes that.
- **`claude -p`:** the same: no verdict, no turn. The channels guide's sentence about running channels "in non-interactive mode with `-p`" didn't hold on 2.1.346.
- **Background, development flag:** started without any prompt, then logged "stripped respawnFlags token(s) that a restart does not re-apply: --dangerously-load-development-channels server:chan" and "Channel notifications skipped: server chan not in --channels list for this session". The event never arrived.
- **Background, approved plugin:** "Channel notifications registered". The event woke the idle session, entered as `origin: { kind: 'channel', server: 'plugin:fakechat:fakechat' }`, `isMeta: true`, and read `<channel source="plugin:fakechat:fakechat" chat_id="web" message_id="…" user="web" ts="…">`. The plugin's server ran with the background service's environment, not the caller's (`FAKECHAT_PORT` was ignored, as in E18).
- **Custom plugin:** "skipped: plugin e27chan@e27-mkt is not on the approved channels allowlist (use --dangerously-load-development-channels for local dev)", with or without `--managed-settings`. That flag logged "left out of the policy tier: … none of its keys was kept": a host may add restrictive policy, and widening the allowlist isn't restrictive.
- **Backgrounded:** `/background` moved the conversation into a fresh process (a `claude bg-spare`), which restarted the channel server. The event went out and the transcript shows nothing after the first turn: the acknowledgement didn't travel with the session.

**Not tested:** the machine's own managed settings (`/Library/Application Support/ClaudeCode/managed-settings.json`, written as root) carrying `channelsEnabled` and `allowedChannelPlugins`, which the guide describes for Team, Enterprise and Console organizations, not for a personal Ultra plan. How Remote Control's view on claude.ai shows a channel entry. Events arriving while a turn runs: the guide says they wait and arrive together on the next turn.

**Means:**
- Channels can't replace the program-mod's delivery today. Agents are SDK sessions, and an SDK session never registers a channel, approved or not. The lead is a background session, which delivers channels only from plugins on the approved list. Anthropic's list holds only its own demo and chat plugins, and only an administrator's machine settings can add one. The development flag that admits a custom channel needs a terminal, and `--bg` drops it.
- What a channel would add is smaller than it looks. The engine stamps only `source`, from the MCP server's configured name (`plugin:program-mod:program`, say), the same thing the mod's `{ kind: 'plugin', name: 'program-mod' }` origin says. The sender and kind would arrive as tag attributes, but `meta` is whatever the server writes, the same claim the mod makes today in "Message from X:". It is structured, not verified. The mod's message reads `The program-mod plugin sent a message:\nMessage from X:\n\n…` as a plain user entry (`isMeta` unset); a channel's reads `<channel source="…" sender="X">…</channel>` as a meta entry. If attributes help agents parse a sender, the mod can write the same tag into its text.
- What a channel would cost: a stdio server per session in place of the existing HTTP connection, a process the platform would have to track (E25), and the allowlist or the terminal on every start.
- *Reverse if:* Claude Code registers channels in SDK or `-p` sessions, keeps the development flag through `--bg`, or lets a host's managed settings approve a channel plugin. The first alone would cover the agents. The lead would also need one of the other two.

## E28. A background session refuses edits to a git checkout until it enters a worktree, and `worktree.bgIsolation: "none"` in its `--settings` turns that off

*Claude Code 2.1.346, December 11, 2026. Script: two `claude --bg` Haiku sessions with `--setting-sources ''` and a `--settings` file, each in a fresh trusted repository, asked to write one file there with the Write tool.*

- **Without the setting:** the write was refused with "This background session hasn't isolated its changes yet. Call EnterWorktree first so edits land in a worktree instead of the shared checkout … (To disable this guard for this repo, set `"worktree": {"bgIsolation": "none"}` in .claude/settings.json.)". Once a session has entered a worktree, its git commands that name the checkout outside it are refused too.
- **With `"worktree": {"bgIsolation": "none"}` in the `--settings` file:** the file was written in the checkout, and no worktree was made. The flag's settings carry it; the repository's `.claude/settings.json`, which agents' sessions never load, isn't needed.

**Means:** the program lead, the one background session, met the guard on its first edit in both live template runs, entered a worktree inside its clone, worked and pushed from there, and left its clone at the founding commit and a stray `worktree-*` branch on the program repository. Every agent's clone is its own, so the guard's reason doesn't hold for any of them, and every session's settings now carry the setting (`Workspace.settings`). *Reverse if:* agents ever share a checkout.

## E29. A background session gets the owner's Claude in Chrome tools when the owner's config turns them on, and `--no-chrome` removes them

*Claude Code 2.1.346, December 11, 2026. The owner's `~/.claude.json` has `claudeInChromeDefaultEnabled: true`. Script: two `claude --bg` Haiku sessions with `--setting-sources ''` and `--strict-mcp-config`, one with `--no-chrome`, each asked to ToolSearch for "chrome browser tabs navigate" and write down what it found.*

- **Without the flag:** ten `mcp__claude-in-chrome__*` tools (navigate, computer, tabs, console). Neither empty setting sources nor a strict MCP config removes them: they come from the user's global config, not from settings or an MCP file.
- **With `--no-chrome`:** none.
- Agent SDK sessions, the workers, showed none in the cadence run; they used `$PROGRAM_BROWSER` through playwright.

**Means:** the program lead, in the cadence run, reached for `mcp__claude-in-chrome__navigate` to look at the site, was refused by `dontAsk` because nothing allows it, and concluded that it had no browser, so the site's in-browser read rested on its author alone. The tools drive the owner's own Chrome, which no agent should reach. The lead's session now starts with `--no-chrome`, and every session's settings deny `mcp__claude-in-chrome` as a second lock.

## E30. Agents keep Claude Code auto-memories in the owner's home, outside the program repository, and `autoMemoryEnabled: false` stops it

*Claude Code 2.1.346, December 11, 2026. Script: four Haiku sessions, a `claude --bg` and an Agent SDK session each with and without `autoMemoryEnabled: false` in their settings (`--settings`, or the SDK's `settings`), with no setting sources, each asked to remember a fact for future sessions.*

- **Without the setting:** both kinds wrote `MEMORY.md` and a note to `~/.claude/projects/<the session's folder, dashed>/memory/`. The Write tool reaches that folder although the session's permissions allow writing only in the agent's own folder: Claude Code exempts its memory folder.
- **With `autoMemoryEnabled: false`:** neither made a memory folder.
- **What was there:** githost's agents had written about thirty such notes since December 9 (the lead's "judgment-not-rules", "program-repo-branches" and "github-mirror", code-lead's "landing-order-before-go", ci-runner's "stop-gates-with-term", and so on), and the cadence lead wrote one on the owner's publication answer. Each loads into every later session whose folder has the same path, so an agent revived or replaced under the same name reads its predecessor's private notes, and no other agent, supervisor or owner sees them.

**Means:** auto-memory is a second, private memory beside the program repository, written outside the agent's sandbox. It hides from the record what an agent believes it learned, and it confounds githost's test of whether the program repository works as memory, since a successor under the same name inherits notes the repository never held. Every session's settings now turn it off (`Workspace.settings`). githost's agents keep theirs until the program restarts on this code; the notes already written stay where they are, as evidence. *Reverse if:* Claude Code lets the memory folder be set inside the agent's own folder (`autoMemoryDirectory`) and the program wants per-agent notes there, in view.

## E31. Deleting a file APFS cloned frees nothing, and pnpm's `node_modules` here are clones of its store

*December 11, 2026. Measured on the owner's machine, with githost running, by `df -k` around each deletion, in this repository's worktree.*

- **pnpm's files:** every file under this repository's `node_modules/.pnpm` had a link count of 1, so pnpm 12 cloned them from its store (`~/Library/pnpm/store/v11`) rather than hard-linking them. du counted the tree at 927 MB.
- **Deleting it:** five times, each time reinstalled in 2 seconds from the store. Free space moved by −399, +36, −145, +191 and +94 MB, against back-to-back readings that differed by up to 1 MB with nothing deleted. So nowhere near du's 927 MB: what the deletion freed was lost in other agents' writes during it.
- **A clone alone:** a 512 MiB file of random bytes and its `cp -c` clone. Deleting the clone moved free space by −1 MB; deleting the original then freed 513 MiB.

**Means:** reclaiming an agent's pnpm `node_modules` frees little on this machine, though it costs nothing to rebuild; its Rust `target/`, which the agent's own compiler wrote, frees in full. So `disk.reclaimed` reports du's size for each thing removed and the volume's free space before and after, and claims no total freed (design.md, Disk). *Reverse if:* pnpm's import method or the volume changes, so `node_modules` holds copies or hard links.

## E32. git run by the daemon in an agent's clone runs the filters the clone's own config defines, and a repository of the daemon's own borrowing the clone's objects runs none

*git 2.50.1 (Apple Git-155), December 12, 2026. `fixtures/scripted/reclaim.test.ts`, "keepWork": a clone whose `.git/config` defines `filter.evil.clean = touch <marker>; cat` and whose working tree has a `.gitattributes` of `* filter=evil`, read by the daemon's `gitOut` (no system or global config, `core.hooksPath=/dev/null`, `core.fsmonitor=false`).*

- **`git status` in the clone** created the marker: git re-hashes racily clean and changed files through the clean filter, and the repository's own config is read whatever `GIT_CONFIG_NOSYSTEM` and `GIT_CONFIG_GLOBAL` say. Reclaiming an ended agent's folder ran exactly this, as the daemon, outside the agent's sandbox. With the old `holdsWork` restored, the test fails on the marker.
- **The same `status`, and `add -A`, `write-tree` and `commit-tree`,** run in a temporary bare repository of the daemon's whose `objects/info/alternates` names the clone's object store, with `GIT_WORK_TREE` the clone and `HEAD` and the index read from the clone's HEAD, created no marker. `.gitattributes` names the filter, but only config defines one, and that config is the daemon's. The clone's own status and index were unchanged afterwards.
- The marker also appears when the test's own `git status` runs in the clone, at random, since only racily clean files are re-hashed: a check for it has to clear it after any git command it runs there itself.

**Means:** a clone's `.git/config` is the agent's to write, so any git command the daemon runs that reads or hashes a clone's working tree runs through a borrowed repository (`withBorrowed` in `packages/daemon/src/reclaim.ts`). Commands that read only refs and objects, such as `for-each-ref` and `rev-parse`, stay in the clone. *Reverse if:* git gains a switch that ignores repository-level config.

## E33. Playwright's WebKit can't start in Claude Code's sandbox; in the platform's profile it starts, and its page processes, outside any profile, read files only through extensions the profile can refuse

*Playwright 1.65.2 (WebKit build 2388, Safari 27.2), Claude Code 2.1.346, macOS 26.4.1, December 12, 2026. githost's agents' report; probes of `webkit.launch()` under `sandbox-exec` with the platform's Chrome profile and variants; `fixtures/live/webkit-confinement.ts`, with and without the rule below; `fixtures/live/webkit-smoke.ts`.*

- **In Claude Code's sandbox:** WebKit doesn't start, headless or not. githost's agents' `pw_run.sh --headless` timed out after 30 s with `Connection Invalid error for service com.apple.hiservices-xpcservice`, and the smoke's Haiku worker, started by the daemon, got the same: `webkit.launch()` timed out after 30 s naming that service. The sandbox denies the mach lookup.
- **In the platform's profile** (Chrome's: `allow default`, with writes, the owner's files, shared temporary folders and, without the web, the network denied): it started in 0.3 to 1 s and took screenshots. The profile leaves mach lookups open.
- **But the profile confined less than it seemed.** WebKit's WebContent, Networking and GPU processes are XPC services that launchd starts (parent pid 1), so no profile on the browser's own process reaches them. Under that profile a page navigated to `file://` read a file in the owner's home, and with the network denied a page still loaded `https://example.com`.
- **What gates their files:** each runs in WebKit's own sandbox (`com.apple.WebProcess.sb` and its siblings in the build), which reads a file beyond WebKit's own only through a sandbox extension the browser's own process issues. For a file URL it issues one for the whole disk. Issuing is the `file-issue-extension` operation, which the profile governs. Denying it, `/` included, except for the browser's folder and its agent's closed every file check in `webkit-confinement.ts` (the owner's file, the home's listing, another agent's folder, the agent's session files, the program's records, both shared temporary folders, and a fetch and a frame from the agent's own page), while the agent's pages, loopback, the web, screenshots and downloads kept working: 19 of 19. With that one rule taken out, 7 of them fail.
- **What doesn't:** WebKit's network process sandbox allows outbound connections to any host, and nothing a parent's profile says narrows it. A proxy set at launch wouldn't hold either, since a Playwright client can give each context its own.
- **Screenshots:** the power log showed no assertion from WebKit's screenshots during these runs, where each of Chrome's creates a "Capturing" lock (E26).

**Means:** each connection to `$PROGRAM_WEBKIT` gets a Playwright WebKit server of its own, which the daemon starts outside Claude Code's sandbox in the platform's profile, with `file-issue-extension` closed but for the server's folder and its agent's (`packages/daemon/src/webkit.ts`). The server is the platform's own playwright-core and WebKit is installed in Playwright's default folder in the owner's home, since anything an agent can write, such as a program's shared browser cache, would run there as code the agent chose. A program that doesn't reach the web gets no WebKit, since its pages' network can't be confined. *Reverse if:* WebKit can launch its processes as children a profile reaches, or Claude Code's sandbox lets WebKit start, so agents run it in their own sandbox.

## E34. A strict MCP config keeps out all of the owner's claude.ai connectors, and a `claudeai-proxy` entry in it lets exactly one back in, in both kinds of session

*Claude Code 2.1.346, Agent SDK 0.3.337, December 12, 2026. The owner's account has three connectors: Claude Docs, VizMode, and Google Drive (not signed in). Every session ran on the subscription login with the daemon's allowlisted environment, `CLAUDECODE`, `CLAUDE_CODE_*` and `AI_AGENT` removed, no setting sources, on Haiku. Probes: `claude -p` sessions, and SDK sessions sent no message and read with `mcpServerStatus()`. End to end: `fixtures/live/connector-smoke.ts`, kept in `fixtures/runs/connector-smoke-2026-12-12T20-42-28/`.*

- **How connectors arrive:** Claude Code fetches the account's connector list itself, from the login, at every start. No environment variable or setting carries them, and empty setting sources don't stop them: a `claude -p` session with no MCP config listed all three, as `source: claudeai`, `pending` at init.
- **Strict MCP config:** with `--strict-mcp-config` and an empty config, none.
- **What a connector is to Claude Code:** an SDK session without strict config reports each one's config as `{ type: 'claudeai-proxy', url, id }`, such as VizMode's `https://mcp.vizmode.ai` and its `mcpsrv_…` id. No credential: Claude Code reaches it through Anthropic's proxy with its own login. The list arrives within 2 s, before any connector connects, so the daemon reads it with no model request.
- **One let back in:** that entry, under the name `claude.ai VizMode`, in a strict config, through `--mcp-config` or the SDK's `mcpServers`, connected VizMode alone (`source: dynamic`), with the same tool names the owner's sessions have, `mcp__claude_ai_VizMode__*`. Claude Docs and Google Drive stayed out. With `mcp__claude_ai_VizMode` allowed under `dontAsk`, a `claude -p` session called `scene_guide` and got the manual.
- **Through the platform:** with githost's reach naming VizMode, a program lead (`claude --bg`, run by Claude Code's service, E18) and a worker (an SDK session) each had VizMode's 13 tools and no other connector's, and each called `scene_guide` without error. With no connectors named, a lead and a worker had only `mcp__program__*`. Their transcripts' deferred-tool lists say so, not only what the agents reported. The run cost about $0.04.
- **Connecting takes a moment:** the lead's first ToolSearch, at the start of its first turn, found nothing; VizMode was still connecting, and a second search found it.
- Not measured, from the SDK's settings documentation: `allowedMcpServers` is an enterprise allowlist, and `disableClaudeAiConnectors` turns every connector off, explicit ones included. Denying the other connectors' tools would leave them connected, and admit any connector the owner adds later. None of these was needed.

**Means:** a program names the connectors its agents get in its reach (`Reach.connectors`), and gets none by default. The daemon looks each up by name on the owner's account when it starts (`findConnectors`, in `packages/daemon/src/connectors.ts`), adds it to every local session's strict MCP config beside the `program` server, and allows its tools. A name the account doesn't have is reported and skipped. A connector acts as the owner, with whatever the owner connected it to, which is why it is the program's choice. Cloud sessions are untouched: what they get comes from the cloud environment. *Reverse if:* Claude Code stops accepting `claudeai-proxy` entries in an explicit config, or its strict mode starts admitting connectors.

## E35. pnpm 12 locks its store through folders at fixed paths in /tmp, which an agent's sandbox can't write

*pnpm 12.29.0 (Homebrew), Claude Code 2.1.346, December 12, 2026. Measured with `claude -p` on Haiku in a sandbox configured like an agent's (home and the shared Claude Code folder unreadable, writes only to its own folder), on the subscription login.*

- **The failure:** `pnpm install` fails before creating anything with `ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK: Failed to open the store operation lock at "pnpm-store-operation-locks": Operation not permitted`. A fresh store in the agent's own folder, `HOME` moved into the sandbox, or `TMPDIR` pointed at an allowed folder each fail the same way.
- **Where the lock is:** not under `$TMPDIR` or the store. pnpm 12 keeps its locks in `/private/tmp/pnpm-store-operation-locks-<uid>` and `/private/tmp/pnpm-dir-locks-<uid>`, one lock file per store, shared by every pnpm of the user. The sandbox allows writes in `/tmp` only under Claude Code's own folder.
- **The fix:** with both folders in the sandbox's `allowWrite`, the same install succeeds. The sandbox can't create a folder in `/tmp`, so they must exist first.

**Means:** the platform creates both folders when it starts and lets every agent's sandbox write them (`toolLockDirs()` in workspace.ts). Agents run current pnpm, with no wrapper or older version needed.

## E36. A background session keeps its Remote Control link when `claude respawn` restarts it, and gets a new one when `--bg --resume` copies it

*Claude Code 2.1.346, December 12, 2026. Measured on a scratch folder with `claude --bg -n rcprobe --remote-control rcprobe --model haiku` and the daemon's other options, on the subscription login, with `--debug-file` so the bridge's log outlived each process. Each session was stopped and removed afterwards.*

**Ran:**
- The binary's strings and help, for how a Remote Control session is assigned and kept.
- After one start, five ways back: `claude respawn <short>` on the running session; `claude stop`, then `claude respawn`; `claude stop`, then `claude --bg --resume <id>` with the daemon's options, as the daemon did; the same with `CLAUDE_BRIDGE_REATTACH_SESSION` set in the caller's environment and in the session's settings `env`; and `claude --bg --resume <id>` with no options, stopped and running.
- `claude respawn` on an id Claude Code had removed (`claude rm`).
- A folder of plugins given as one `--plugin-dir`: holding one plugin, empty, and missing.

**Happened:**
- **What the link is:** a Remote Control session on claude.ai's side, `cse_<id>`, which the link shows as `https://claude.ai/code/session_<id>`. The process creates it when it starts (`[remote-bridge] Created session cse_…`) and archives it when it exits (`Torn down (archive=200)`). Claude Code's service keeps the id in the background session's record, `~/.claude/jobs/<short>/state.json` (`bridgeSessionId`), beside the options it was started with (`respawnFlags`).
- **`claude respawn`**, running or stopped: `restarted 8cf221e5`, then `[remote-bridge] Reattaching to session cse_01NeoCLsznxxfVDNogXsK1yq` 5 s later, with a new epoch on the same session. Same session id, same link.
- **`claude --bg --resume <id>` with options:** "background session 8cf221e5 keeps its own saved options, so the flags you passed started a copy as d3b52543. Without flags, the same command continues 8cf221e5 itself." The copy created a new Remote Control session. That is what the daemon did on every restart, and why githost's lead came back with a new link and a new id each time. githost's lead's record carries `bridgeNoHistoryBackfill: true`: a copy's thread doesn't show what came before it.
- **`CLAUDE_BRIDGE_REATTACH_SESSION`**, in either environment: no effect, the copy created a new session. The service hands a respawned session its bridge through the socket a pre-started spare claims, not the environment.
- **`claude --bg --resume <id>` with no options:** on a stopped session, "woke session 8cf221e5 with its saved options", and it reattached. On a running one, it started a copy.
- **A removed session:** `No session matching '8cf221e5'`, exit 1. `respawn` takes the short id only.
- **One folder of plugins:** its plugin's command ran (`/p1:hello` answered `BANANA`); an empty or missing folder started normally.
- **Through the daemon** (`fixtures/live/lead-link-smoke.ts`, `fixtures/runs/lead-link-smoke-2026-12-12T22-44-36/`): a Haiku lead with Remote Control wrote a number down. The daemon then restarted twice: once with the session running, and once after `claude stop`, as after the machine restarts. Each time the lead answered with its number, 25 s after the restart, and its session id, its link and Claude Code's `bridgeSessionId` were the ones it started with. The event log has one link across the three starts. In the first attempt (`attempts/lead-link-smoke-1.txt`) the link held too, but after the second restart the lead answered in its own thread instead of with `send`, which the check didn't yet read.

**Means:**
- The link belongs to the background session's record, not to the conversation or the process. Restarting the session in place keeps it; any start with options makes a copy and a new link. Nothing passed in from outside picks an existing Remote Control session.
- On a restart the daemon runs `claude respawn` when the session's options are the ones it last started it with, recorded in the agent's `.session/launch.json`. It stops the session and copies it, as before, when they differ or Claude Code no longer has it.
- `respawn` starts the session with the options Claude Code kept, so whatever changes between starts must live in files those options name: the settings file, the MCP config with the new token, and one folder of the program's plugins instead of one `--plugin-dir` each. A change to the lead's model, its deliverables (`--add-dir`) or the daemon's options still makes a copy, once.
- A stable address the daemon serves, redirecting to the current link, would have been the fallback. It serves only the owner's machine at 127.0.0.1, so it does nothing for a phone, and with the link kept it isn't needed.
- *Reverse if:* `claude respawn` stops keeping the bridge, or `--bg --resume` comes to accept options without copying.

## E37. Claude Code hands its hosts what an MCP App view needs from a session's own MCP server: the tool's `ui://` resource, the page, and the result

*Claude Code 2.1.346, December 12, 2026. The binary's strings; a `claude -p` stream-json session on Haiku driven over the control protocol as a host drives it, against the `program` server with a stand-in platform; and `fixtures/live/view-smoke.ts`, a real program lead (`claude --bg` with Remote Control, on Haiku, the session environment removed) calling `show_status` through the daemon, kept in `fixtures/runs/view-smoke-2026-12-12T22-44-44/`. All on the subscription login.*

- **The docs say nothing either way.** Claude Code's MCP and Remote Control pages and both changelogs don't say where MCP Apps render. The MCP page says only that `ui://` and `text/html;profile=mcp-app` resources are "pages for a host application to render rather than content for Claude to read", and Claude Code leaves them out of the model's resource listings.
- **The CLI advertises it to its host.** Every session's `system/init` lists `mcp_tool_ui_meta_v1` and `mcp_read_resource_v1` (beside `ui_surface_v1` and `mcp_call_result_not_for_model_v1`). That message is what the CLI sends whoever drives it, Remote Control's client included.
- **The tool's view, to the host:** the control request `mcp_status` returned `show_status` with `_meta: { ui: { resourceUri: 'ui://program/status.html', visibility: ['model', 'app'] }, 'ui/resourceUri': … }`, and no `_meta` on the other tools. The binary says it passes only the MCP Apps (SEP-1865) members, "for a host that renders the tool's `ui://` resource".
- **The page, to the host:** the control request `mcp_read_resource` with `{ serverName: 'program', uri: 'ui://program/status.html' }` returned the server's `resources/read` result whole: the page, its media type and its `_meta.ui`. Other field names are refused (`serverName must be a string`), and so is any scheme but `ui://`. The binary also refuses it for SDK MCP servers ("the caller hosts them") and, for now, in cloud-hosted sessions.
- **The result, to the host and the record:** the call's `tool_use_result` carried the content and the structured content, and the transcript keeps the structured content in the entry's `mcpMeta`. In the live run the lead called `show_status` 4 s after the owner's message, its result held the approved `docs`, the pending `tests` and links into that program's owner UI, and the lead told the owner in one sentence what changed. It cost about half a cent.
- **And from the view back:** the binary has a tool for the model to read "what an MCP App view has shared" by `widget_id`, with a reminder beside the person's message listing the views that hold state, and a size limit for results of tools whose listing names a `ui://` resource. So a view can carry state back into the conversation, not only show it.
- **Seen by the owner, later on December 12:** claude.ai's Remote Control client draws no view. The owner saw the `show_status` call as a bare tool call. Anthropic's MCP Apps quickstart says Claude Code renders the tool as text, and claude.ai and Desktop draw MCP Apps only in chats, from remote connectors.

**Means:** the `program` server's views are MCP Apps: a tool names a `ui://` resource in its `_meta.ui`, the resource is one self-contained page (`text/html;profile=mcp-app`) speaking MCP Apps' postMessage protocol, and the result carries the data both as structured content and as JSON text, so a host that draws nothing still gives the lead everything (`packages/mcp/src/views.ts`). The first is `show_status`. Deep links go through `ui/open-link` to the owner UI, whose address the daemon gives the server. *Reverse if:* the owner sees no view under the `show_status` call in the Remote Control conversation; then the next best is a link the lead sends to a page the daemon serves.

## E38. A mod's `turn.step` covers the helpers inside a session, so a budget can stop a runaway within one turn

*Claude Code 2.1.348, December 15, 2026. Two `claude -p` sessions on Haiku, each told to start three general-purpose agents at once, with a mod that logs each `turn.step` and, in the second session, answers in the model's place after the fourth.*

**Happened:**
- **Left alone:** 10 steps, 2 the session's own and 8 its helpers'. A helper's steps carry its `agentId`; the session's carry none.
- **Cut off after 4:** the mod answered the other 13 attempts, from all three helpers and the session, and none reached the model. Output was 1,158 tokens instead of 3,267. The session ended normally.
- **An empty answer is retried:** each helper tried three more times before it gave up, all answered by the mod.
- **A hooks module imports only its own files and `claude-code`.** One that imports `node:fs` doesn't load, and the session says so on stderr and runs without it.

**Means:**
- The program-mod meters and stops helpers as well as the session itself, with nothing more to add.
- The daemon's answer to each usage report says whether the budget is spent. Before, the mod learned it on its next poll, up to 3 s later.
- Requests already under way still finish and cost, so many helpers starting at once can each get one in. A stricter cap would count each request as it starts, with an estimate settled afterward.
- *Reverse if:* helpers come to run in processes the session's mods don't reach.

## E39. In an agent's sandbox, Apple's `cc` starts `xcodebuild` for every file it compiles

*macOS 26.4.1, Xcode's tools, December 15, 2026. Seen on githost's machine with forty agents working, its load past 500 on 10 cores; timed there with one small C file under `sandbox-exec` denying the shared temporary folder, as an agent's sandbox does.*

- **What happened:** 82 `xcodebuild -find clang` started in 25 seconds, all from one agent's release build, whose `aws-lc-sys` compiles its C files one `cc` at a time. They used more of the processor than any other work on the machine.
- **Why:** `/usr/bin/cc`, `clang`, `git` and the like are stand-ins that look up the real tool and remember where it is in `xcrun_db`, in the user's shared temporary folder (`/var/folders/…/T`, whatever `TMPDIR` says). The sandbox closes that folder, so nothing is remembered and every call looks again. It says so on stderr, `couldn't create cache file`, where a build hides it.
- **What it cost:** 1.5 s a file outside the sandbox, 17 s inside it, and 0.18 s inside it with the real `cc` called directly and `SDKROOT` set.
- **The fix:** each agent's `env.sh`, read before every command, sets `SDKROOT` and puts the real tools' folders just ahead of `/usr/bin` (`toolchainEnv()` in workspace.ts). Rust, C and C++ builds and git work that way in the sandbox. Added to the running agents' files, it took effect on their next commands: 4 starts in the same stretch, from builds already under way.

**Means:** don't open the cache to agents instead. It says which program runs when the owner types `git` or `cc`, so an agent able to write it could run its own code as the owner.

## E40. On macOS 26.4, a mouse press in Playwright's headless WebKit lands far off the page, and a touch tap lands on the element

*Playwright 1.66.0 (WebKit build 2405) and 1.67.0-alpha-2026-12-20 (build 2414), macOS 26.4.1, December 20, 2026. Found by one of githost's agents through `$PROGRAM_WEBKIT`; repeated with `webkit.launch()` outside any sandbox, on a page with one button.*

- **What happened:** `page.click()` and `mouse.click()` reached `<html>` at the same coordinates whatever the page, its size or the point asked for: -1032,1194 in one run, -1041,1185 in another. The page's own `elementFromPoint` named the button at the point asked for. `page.click()` then waits until it times out.
- **Where the fault is:** in WebKit or in how Playwright drives it, since neither the platform's profile nor its relay was there. The point moved between runs and not within one, as if it were the real pointer's, which wasn't checked. The newest build does the same, so a newer Playwright doesn't help.
- **What works:** `locator.tap()` in a context made with `hasTouch: true`. The button and a link each got the touch, then `mousedown` and `click`, at the right coordinates, and the link was followed.

**Means:** the guides tell agents to tap. A page tested that way sees a touch device, so what depends on hover still needs Chrome.

## E41. Each agent's browser cost macOS 14 to 20 s of processor time in shader compiling, and none without the GPU

*Google Chrome on an M1 Max, macOS 26.4.1, December 22, 2026. Seen on githost's machine at a load of 250 on 10 cores, with walks opening browsers one after another; then measured by starting browsers through `ProgramBrowser`, 15 s each, on one local page.*

- **What happened:** two `MTLCompilerService` processes, macOS's graphics compiler, started with each browser and took 11.6 s and 8.7 s, and in another round 7.6 s and 6.1 s. Chrome's own 11 processes took about 1.5 s together.
- **Why:** outside the platform's sandbox profile the same browser cost the compiler 0.2 s or nothing. The profile lets Chrome write only in its own folder, so most likely macOS can't save what it compiled, and compiles it again for the next browser. That it's the saving was not checked.
- **The fix:** `--disable-gpu`. The one round in which nobody else opened a browser started no compiler. In the other two, others' browsers opened meanwhile, and each round's compilers fit theirs.
- **What stays the same:** githost's front repository page looked the same at 1280 by 900, compared by eye. A WebGL context still opens. A page heavy in 3D or video wasn't tried.

**Means:** don't open the cache folder to the profile instead. It is shared by everything the owner runs, and an agent can steer its browser.

## E42. Trying wording on real sessions: what the trial itself puts in the result

*Claude Haiku 5.5 through Claude Code on macOS, December 24, 2026. Eight runs of trials of what githost tells its agents, 15 to 40 short sessions each, on made-up repositories with a fixed list of allowed commands.*

- **An example that fits a test job gets copied.** Agents were asked to list what whoever merges has to do, with "Try it on the old till" as the example, and one of the four jobs was about an old till. All 5 of its sessions wrote that line as a list. With an example from none of the jobs, 0 of 5 did, and 1 of 20 over all the jobs. The first run also had no working shell (below), so the example isn't the only difference between the two.
- **One refused command reads as no shell at all.** In "don't ask" mode, Claude Code refuses a whole command when one part isn't allowed, such as `cat > file <<EOF` or `node --check … && MAIL_PASSWORD= node send.js`. Agents then often wrote that shell access was denied, though plain `git` commands were allowed. In 3 of the 85 sessions of one trial's later runs, the agent stopped there, with the work done and never committed.
- **A write limit has to leave Claude Code its own files.** Under a macOS sandbox profile that let sessions write only in the trial's folders and `~/.claude`, every shell command failed before it ran, and `claude -p` still answered, so a first check without a shell command passed. Claude Code keeps commands' output under `/private/tmp/claude-<uid>/<project>/` and writes `/private/tmp/claude-<hex>-cwd` after each command. Without the second, commands run and all report exit code 1.

**Means:** take a trial's example from none of its jobs, count refused commands apart from what agents chose, and check a sandbox by running a command in it through Claude Code. Read what the sessions wrote before believing the count: each of the three showed there and not in the numbers.

## E43. What a mod puts in `prompt.context` reaches every subagent too, as it stood when the session computed it

*Claude Code 2.1.358 through the Agent SDK, Haiku, December 26, 2026. Found by one of githost's agents, whose test readers knew what was being tested; then `fixtures/live/goal-smoke.ts` on the program-mod before and after the fix, kept in `fixtures/runs/goal-smoke-2026-12-26/`.*

- **What happened on githost:** the program-mod put an agent's goal into the context its conversation opens with. The agent's goal was reworded, `whoami` had the new words, and two subagents started after that quoted the old ones. One described the goal as its own, since the text says "Your goal in the program".
- **Measured:** with that mod, a subagent started before the goal changed quoted the old goal, one started after it quoted the old goal as well, and one started after a compaction quoted the new one.
- **Why:** Claude Code computes `prompt.context` once for a conversation, keeps the answer until a compaction, and gives subagents the same one. The event doesn't say whom it's for, so a mod can't leave subagents out.
- **The fix:** the goal stays out of `prompt.context`. It reaches the agent as a message, as before, and the mod adds it to the conversation after each compaction (`session.compact`, whose event does say when it's a subagent's own). The three subagents then answered that they had been given no goal, and the agent quoted its current goal after the compaction.
- **What still reaches subagents:** the folder's path, with the agent's name in it, and git's recent commit titles, which Claude Code adds by itself.

**Means:** whatever is meant for the agent alone goes into its conversation, never into `prompt.context`. Seen in a local SDK session only: a background session (the program lead) and a cloud session run the same mod and weren't tried.

## E44. A session's sandbox reaches the outside through a socket in its temporary folder, and doesn't make it again

*Claude Code on macOS, December 27, 2026. Seen on githost's machine: two idle sessions whose temporary folders the daemon's near-full pass had cleaned.*

- **What happened:** the pass took everything in idle agents' `tmp/` that nothing had changed for three hours. In two of the three folders that included `srt-mux-<pid>-0.sock`, bound when the session started. From then on every outside host answered one of them "CONNECT tunnel failed, response 502", while the platform's own tools and git server still worked. The other hadn't tried yet.
- **Why nothing said it was in use:** a socket's time of change is when it was bound, however busy it is. `lsof` lists it under the path it was bound with, here the bare name, so a search by the folder's path misses it. The session still held it open, under a name that no longer existed.
- **Also there, and as old as the session:** `claude-host-501/`, with the certificate and git settings its commands are given. One of the sessions wrote these again at its next turn; it didn't bind the socket again.
- **The cure** is a restart of the session, which binds a new one.

**Means:** in a live session's temporary folder, age doesn't show that something is abandoned. What the platform takes there is big enough to matter and holds no socket.
