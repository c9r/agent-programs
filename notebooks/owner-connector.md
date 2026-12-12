# The owner's connector: steering a program from any Claude chat

*December 12, 2026, the owner's side. A design note and a first step. The first step's endpoint and tools are built and shown live ("Built: the first step", below). Adding it on claude.ai, its second check, comes next.*

## The direction

The program lead stays a Claude Code session. It runs the program-mod, which delivers its messages mid-turn, wakes it and meters it, and a claude.ai chat can run none of that. What changes is where the owner meets the program. Any of the owner's Claude chats, with a connector to the program installed, can act on the owner's behalf. It can read the record, show views, make decisions and message the lead, and the chat draws the views inline. Remote Control to the lead stays available but stops being the only door. The two aren't exclusive: the owner can talk to the lead in Remote Control and steer from a chat on the same afternoon, and both land in one record.

This note answers four questions:
1. What the connector needs.
2. How agent-programs can offer it now, as githost's bootstrap.
3. How githost offers the same later.
4. What a chat can do with a reply that takes minutes.

## What claude.ai offers, December 2026

The design rests on these facts, from Anthropic's current docs (sources at the end):

- **Reach.** claude.ai connects to a custom connector from Anthropic's infrastructure, never from the owner's machine. The server must meet four conditions:
  - it is reachable from the public internet on port 443, and a URL that names another port fails;
  - its hostname has a public IPv4 `A` record, because connectors are IPv4-only;
  - every address the hostname resolves to is globally routable;
  - it speaks Streamable HTTP.

  For a server on a laptop, the docs recommend a tunnel. MCP tunnels, Anthropic's own, are an API and Managed Agents feature and "not available as connectors in claude.ai".
- **Authentication.** A custom connector can use one of three schemes:
  - **OAuth 2.0** with PKCE, by Dynamic Client Registration or Claude's Client ID Metadata Document, with the callback `https://claude.ai/api/mcp/auth_callback`. A `401` carrying `resource_metadata` starts the sign-in.
  - **A static credential in a request header** (`authorization`, `x-api-key`, `x-auth-token`). The owner enters it once, and it is available on every plan.
  - **No authentication.**

  A connector's credential can't be edited afterwards: the owner removes the connector and adds it again.
- **Views.** MCP Apps render inline in claude.ai on the web, on desktop and on mobile. A view can call its own server's tools "without a prompt", and it can send Claude a message, which Claude acts on only with the person's agreement. For a custom connector, a view's sandbox origin is `ui.domain`: the first 32 hex characters of the SHA-256 of the server URL, plus `.claudemcpcontent.com`. Under protocol revision 2026-07-28, each request's `_meta` carries the client's capabilities, so a server knows on each call whether its view will be drawn. VizMode already uses that to decide (`~/Code/vizmode/packages/mcp/src/service.ts`).
- **Time.** A tool call in claude.ai has 240 seconds. A longer job can answer with an **MCP task** (the tasks extension, protocol 2026-07-28), and that works in new chats on paid plans. The docs say: "You can leave while a task runs. When it completes or fails, Claude usually picks up the result unprompted, even in a session that stopped for inactivity." claude.ai polls the task, from every second up to every 30 seconds as it ages, and stops tracking it after seven days. One exception matters here: a call to a tool that names a view is never made a task in a chat's main conversation.
- **Elicitation.** Under protocol 2026-07-28, a tool can ask the person to fill in a form or follow a link, shown inline in claude.ai chats.
- **Nothing else wakes a chat.** I checked the alternatives:
  - A scheduled task "starts fresh" in a session of its own.
  - A Claude Code task's `/fire` endpoint starts a new Claude Code session.
  - Dispatch is retired.
  - Claude Code's channels reach only Claude Code.

  A pending MCP task is the only way a result reaches an existing chat without the owner writing in it.
- **Long chats.** With code execution on, claude.ai summarizes earlier messages as a chat nears its context limit and keeps the full history visible. For the owner's chats that is fine. They hold no program state, because the record does.
- **Working precedent.** The owner's VizMode is exactly this kind of server: a remote MCP server on a Cloudflare Worker, with OAuth from `@cloudflare/workers-oauth-provider` and views drawn in the owner's chats. It is also on this session's account as a connector.

## 1. What the connector needs

### Tools

| Tool | Does | Called by |
| :- | :- | :- |
| `program_status` | The program at a glance: projects, agents, spend, what's waiting on the owner. Draws the status view | model |
| `record` | Reads the program repository (a file, a branch, history, a diff) and the event log (messages, decisions, landings), with paging | model |
| `ask_lead(text)` | Says something to the lead as the owner, and returns the lead's reply, or a handle to it (section 4) | model |
| `lead_replies(after?)` | The lead's messages to the owner since a point, including escalations nobody asked for | model |
| `decide(item, choice)`, `approve(project, budget?)`, `set_goal(text)` | The owner's acts, the ones the owner API holds today | model, and the views' buttons |
| `show_decision(item)`, `show_project(name)` | Views, below | model |

Reads stay cheap and broad. The acts are few, and they are the owner API's own (`/api/lead/say`, `/api/lead/goal`, `/api/projects/:name/approve`), so the connector adds a door, not a power.

### Views

Each view is one self-contained page under the MCP Apps protocol, as `show_status` already is (E37, `packages/mcp/src/views.ts`). Each gives its data as structured content too, so a client that draws nothing still gives Claude everything.
- **Status:** the existing `show_status` page, served to the owner's endpoint as well.
- **A decision:** what is being decided, the lead's recommendation and each level's reasoning, the options with their effects, and a button for each.
- **A project:** its goal, lead, agents, spend, its branch's recent commits, and what it's waiting on.

### Identity

- **The chat acts as the owner.** Every act through the connector is the owner's, and the record says how it came:
  - **Clicked in a view:** the view calls an app-only tool (`visibility: ['app']`), which takes only the arguments the view rendered, plus a one-time token minted for that rendering. That is a witnessed owner act, the strongest a chat can give. This is VISION V10a's "what you see is what you sign".
  - **Asked of Claude in the chat:** the owner's act, labeled as made through Claude in a chat (`via: 'Claude chat'`), the way `daemon.say` already labels tools acting for the owner.
- **The lead stays itself.** The lead never holds the owner's credential. Its tools are the `program` server's, under its own token, and its acts are attributed to it. The owner's connector also sits on the owner's claude.ai account, which every Claude Code session on the owner's login fetches (E34). The daemon's strict MCP config already keeps those connectors out of agents' sessions. `Reach.connectors` must refuse to name this one, so that no program can grant its agents the owner's door.
- **Cloud agents are the exception to check.** A cloud session gets the account's connectors from the cloud host, whatever its network allowlist says. Before any cloud agent runs while this connector exists, deny its tools in the program repository's settings, which cloud agents load (E14). If that deny rule doesn't hold, the connector stays off for programs that run cloud agents.
- **Text in the record is data, not instructions.** The owner's chat reads what agents wrote, and the chat can act as the owner. So the acting tools stay at claude.ai's **Needs approval**, and the reads at **Always allow**. Either the owner confirms each act the model proposes, or the owner makes it in a view. An agent's text can then shape a recommendation but can't make the owner's decision.

## 2. Offering it now, as the bootstrap

### The endpoint

The relay already gives the daemon a public HTTPS address on port 443 that the daemon connects out to: `https://agent-programs-relay.vizmodeai.workers.dev/<channel>/…` (E19–E21). It carries bodies of several megabytes, holds a request for 250 s (longer than claude.ai's 240 s), and decides nothing itself.
- **A new path:** `/<channel>/owner/mcp`. Today the daemon hands every relayed request to the agents' port, so the daemon has to route this path to an owner MCP handler instead. That handler is a third face of the daemon, beside the agents' port and the owner's UI port, built on the same store and the owner API's operations.
- **The URL the owner enters:** `https://agent-programs-relay.vizmodeai.workers.dev/<channel>/owner/mcp`. It meets claude.ai's rules: HTTPS, port 443, a path allowed, and a workers.dev host with IPv4.
- **Views:** each resource names its `ui.domain` from that exact URL.

### Authentication

Use a **static bearer token in the `authorization` header**, not OAuth:
- **The token:** the daemon mints a connector token of its own for each program. It is never the UI's owner token, so the owner can revoke one without the other. The daemon keeps it beside `owner-token` and shows it once, for the owner to paste.
- **What reaches the program:** only requests carrying that token reach the owner handler; anything else gets a `401` and nothing more. The relay channel's name is not a secret, and doesn't need to be.
- **Why not OAuth now:** it would make the daemon an authorization server, with discovery metadata, DCR or CIMD, PKCE, a consent page and token rotation, for one person on one machine. githost needs all of that anyway (section 3), so it belongs there.
- **What would reverse it:** the owner wanting the connector on a Team or Enterprise account, where a header credential is shared by every member. Then OAuth comes first.

### The owner's one step

The owner adds a custom connector once:
1. Open claude.ai, **Customize → Connectors → Add custom connector**.
2. Enter the URL, choose **API key**, send it as **Authorization: Bearer**, and paste the token.
3. Set the acting tools to **Needs approval**.

After that it is in every chat, on every device, and toggled per chat in the **+** menu.

### What comes first

1. **`program_status` with its view.** It reuses `show_status`, so it is nearly free, and it shows whether claude.ai draws a view through the relay.
2. **`ask_lead` and `lead_replies`.** Together they are the steering loop.
3. **`record`**, for reading.
4. **`decide` and `approve`**, with the decision view, once a real decision is waiting.

### Known limits of the bootstrap

- **Links:** the views' deep links go to the owner UI at 127.0.0.1, which works only on the owner's Mac. On a phone a view must carry what it needs by itself. The relay can't safely serve the owner UI publicly with a token in the page, and githost (section 3) is the real answer.
- **The daemon must be running:** when it isn't, the connector reports that the program is offline.

## 3. How githost does the same, so the two converge

githost's VISION V10a has githost's MCP server offering live views (an approval, a project's status, a branch's changes, the record home), each deep-linking into githost. It is now one build serving every client: views inline where the client draws them, and links to githost's pages where it doesn't. The owner's connector is the same server, seen from the owner's chats:
- **Reach:** githost.ai and every self-hosted githost are public HTTPS Workers on a custom domain (`docs/SELFHOST.md`). claude.ai reaches them directly, with no relay or tunnel. A githost running under `wrangler dev` on a laptop is for development only. A Cloudflare Tunnel or a relay like this one gives it a public URL if it ever needs one.
- **Authentication:** OAuth, as VizMode does it on the same platform:
  - githost becomes an authorization server for its MCP resource, with RFC 9728 metadata, CIMD (and DCR as fallback), PKCE S256, and the `claude.ai` and loopback callbacks;
  - signing in is githost's own sign-in (`docs/SIGNIN.md`);
  - the token's principal is the person.
- **Identity:** githost already records who pushed and `on_behalf_of` for every act (`docs/API.md`). So the rule above becomes githost's: whoever's credential the connector carries is who acts, and the record names the client and the path (a view click, or Claude acting on the person's words). This amends V10a's draft, which attributed model-called tools to the lead. That held while the connector lived in the lead's own session. In an owner's chat the model is the owner's assistant, and the lead acts only through its own credential (V2's agents).
- **Views:**
  - Each view decides per call whether it will be drawn, from the client capabilities that come in each request's `_meta`.
  - When it won't be, the tool returns the same data and a link to githost's page for it.
  - Weighty acts open githost itself for a passkey tap, as V10a says. These are a merge to a protected branch, spending, a reserved call, or changing a grant.
- **Convergence:**
  - The tool names, their arguments, the views and the labels in the record are designed once, here first.
  - When githost's server ships them, the owner removes the bootstrap connector and adds githost's. The chats need nothing else.
  - The daemon's owner handler retires with the rest of the daemon, piece by piece, as handover.md lays out.

## 4. Replies that take time

A lead answers in seconds when idle and in minutes when mid-turn, since the program-mod delivers between its steps. A chat has three ways to wait, best last:

1. **Hold the call.** `ask_lead` sends the message, then waits up to about 200 s for the lead's reply, well under claude.ai's 240 s and the relay's 250 s. Most replies from an idle lead arrive inside that window. The daemon can already tell which response answered which message: it links each owner message to the first response the lead's model made with it (`inbox.seen`), and records the lead's text as a message to the owner (`saidInSession`).
2. **Return a handle.** If the window passes, `ask_lead` returns "sent; the lead hasn't answered yet", with the message's id. The owner, or Claude in a later turn, calls `lead_replies(after: id)`. The reply also stays in the owner UI and in Remote Control.
3. **Answer with an MCP task.** Where the request carries the tasks extension, `ask_lead` accepts at once with a task, and the task completes when the lead replies. The owner can close the chat. claude.ai keeps polling and "usually picks up the result unprompted", so the reply appears in the chat by itself. The same mechanism gives the chat a way to hear from the lead unasked:
   - `watch()` is a task that completes at the lead's next message to the owner, or the next decision waiting on the owner;
   - Claude re-arms it after each one.

   Neither `ask_lead` nor `watch` may name a view, or the chat won't make it a task. The view comes in a separate call.

Tasks need the 2026-07-28 protocol revision, which means moving `packages/mcp` from MCP SDK 1.x to 2.0. They also aren't promised in every chat, so 1 and 2 stay as the fallback, and the server picks per call from the capabilities the request declares.

## The first step

Build the owner endpoint, its token and the first two tools (`program_status`, `ask_lead` with the hold and the handle, and `lead_replies`) behind the relay. Check it on the test fixture before githost:
1. **Scripted:** `fixtures/live/owner-connector-smoke.ts` plays claude.ai's side through the real relay.
   - It sends `initialize` with the MCP Apps capability, calls `program_status` and reads its `ui://` resource.
   - It asks a live Haiku fixture lead a question and gets the reply inside the hold.
   - Without the token, it is refused.
   - The event log shows the message as the owner's `via: 'Claude chat'` and the reply as the lead's.
2. **Live:** the owner adds the connector once and, from a chat on the phone, asks the fixture lead how things stand. It is done when the status view is drawn inline, the lead's answer comes back in the chat, and the record shows both sides attributed. That also settles E37's open question, whether claude.ai draws this server's views, for chats.
3. **Then githost:** turn it on for githost's program at its next planned restart, which costs nothing extra because the relay is already linked. Then measure MCP tasks as the next step: the SDK upgrade, `ask_lead` as a task, `watch`, and how long claude.ai takes to pick up a result after the owner leaves. Record that as a validation entry.

## Built: the first step

*December 12, 2026, `17c2509`.*

**What exists:**
- **The endpoint.** `https://<relay>/<channel>/owner/mcp`. The relay Worker is unchanged: it already forwards every path under a channel. The daemon sends `/owner/*` to the connector (`packages/daemon/src/connector.ts`) and everything else to the agents' port, as before. The connector is reachable only through the relay, and only when the daemon has one.
- **The token.** `connector-token` in the program's folder, mode 0600, minted at the first start with a relay and kept across restarts (`apc_…`). It is not the owner UI's token, which it refuses. Every request without it gets a 401 and nothing else, on every path and method. It can be sent as `Authorization: Bearer` or as `x-api-key`. Deleting the file and restarting revokes it.
- **The server.** `ownerServer` (`packages/mcp/src/owner.ts`) is separate from the agents' `program` server. It has three tools:
  - **`program_status`** draws the status view, with its data as text too. It reads the lead's `whoami` and `status` without acting as the lead, so no `whoami` event is recorded for it. The view refreshes through `program_status`, and its resource names `ui.domain` from the connector's URL.
  - **`ask_lead`** says the text to the lead through `daemon.say`, the path `POST /api/lead/say` uses, under the owner channel `connector` with the name `Claude chat`. It then holds the call for up to 200 s, reading the lead's transcript every 2 s.
  - **`lead_replies`** takes `after`, a handle from `ask_lead`, and an optional `wait_seconds` of up to 200. Given one of the lead's own message ids instead, or nothing, it returns the lead's messages to the owner since then, or its latest.
- **Matching** (`repliesTo`, `packages/shared/src/replies.ts`). The owner's message is matched to the first response the lead's model made with it in context (`inbox.seen`). The reply is everything the lead said to the owner from that response on, both its session text and `send`. The response's time in the session decides, because `inbox.seen` can be recorded after the text it names. The turn is done once the message has been seen and the lead's latest state since it was sent is idle.
- **The record.** Each act is an owner `message.sent` with `source: { channel: 'connector', name: 'Claude chat' }` and `via: 'Claude chat'`, so an eval tells it from Remote Control (`session`), the UI (`ui`) and tools on the owner API (`api`). `POST /api/lead/say` now also returns the message's id.
- **No agent gets it.**
  - `Reach.connectors` refuses an owner's connector by its URL (any `…/owner/mcp`), whatever the owner named it, and by this program's connector name.
  - Every local session's settings deny `mcp__claude_ai_<program> owner`.
  - At each start with a relay, the platform adds the same deny rule to the program repository's `.claude/settings.json`, which cloud sessions load (E14), in the commit that writes `.mcp.json`. For githost that is one platform commit on its program repository's `main` at the restart that turns the connector on.
  - The rule names the connector. So the owner must add it under the name `pnpm connector` prints, `<program folder> owner` (for githost, `githost owner`).
- **Adding it.** `pnpm connector [program folder]` prints the name, URL and token, and the one-time steps from section 2.

**The live check** (`fixtures/runs/owner-connector-smoke-2026-12-12T23-24-03/`). `fixtures/live/owner-connector-smoke.ts` ran on the test fixture with a Haiku lead, through the real relay, with `CLAUDECODE`, `CLAUDE_CODE_*` and `AI_AGENT` removed. An MCP client played claude.ai, sending the MCP Apps capability, and all nine checks held:
- **Refusals.** Through the relay, no token, a wrong token, the owner UI's token, and another `/owner` path were all 401. The token was 200.
- **Status.** The three tools were listed in order. The view's page carried `ui.domain` `edb782b1…claudemcpcontent.com`, the SHA-256 of the URL, and refreshes through `program_status`. `program_status` returned the view's data as structured content and as text.
- **A reply inside the hold.** The lead was idle. `ask_lead` returned in 6 s with the lead's reply ("MANGO: My goal is…"), matched through the record and marked done.
- **A reply after the hold.** The lead was asked to run a 215 s command first. `ask_lead` took the message in 7 s and returned at 199 s with the handle, `seen` set and no reply. `lead_replies(after: handle, wait_seconds: 180)` returned 24 s later, when the turn ended, with "PAPAYA: The foreground command finished…".
- **The record.** Both owner messages are recorded as `connector` / `Claude chat`. The replies are the lead's own `message.sent` events, from its session.

The lead's earlier text to the owner, from its first turn, was rightly left out of both replies.

**Still to show:** the second check, the owner adding the connector on claude.ai and asking from a chat on the phone. It would settle whether claude.ai draws this server's view through the relay, and how claude.ai treats a held call near 200 s.

## Sources

- claude.ai connectors and custom connectors: [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted), [Authentication for connectors](https://claude.com/docs/connectors/building/authentication), [Build an MCP server for Claude](https://claude.com/docs/connectors/building/index) (240 s, ~150,000 characters, unsupported features), [Test your connector](https://claude.com/docs/connectors/building/testing) (tunnels, `clientInfo`), [Troubleshooting](https://claude.com/docs/connectors/building/troubleshooting) (IPv4, routable addresses)
- Views: [Get started with MCP Apps](https://claude.com/docs/connectors/building/mcp-apps/getting-started) (`ui.domain`), [Send messages from your MCP App](https://claude.com/docs/connectors/building/mcp-apps/send-messages), [Use interactive connectors](https://claude.com/docs/connectors/interactive) (web, desktop, mobile; approvals)
- Elicitation in chats: [Ask the user for input with MCP elicitation](https://claude.com/docs/connectors/building/elicitation)
- MCP tasks in claude.ai chats: [Claude Code MCP docs](https://code.claude.com/docs/en/mcp) ("MCP tasks in cloud sessions and claude.ai chats", "Get an MCP task's result in the cloud", "Choose a time to live and a poll interval")
- What else could wake a chat: [Schedule recurring tasks](https://claude.com/docs/cowork/scheduled-tasks) ("Each run starts fresh"), [Automate work with scheduled tasks](https://code.claude.com/docs/en/routines) (`/fire` starts a new session), [Cowork and chat in one conversation](https://claude.com/docs/cowork/overview) (Dispatch retired), [Projects in Claude Code](https://code.claude.com/docs/en/claude-projects)
- MCP tunnels: [MCP tunnels overview](https://platform.claude.com/docs/en/agents-and-tools/mcp-tunnels/overview)
- Connectors in cloud sessions: [Cloud environments](https://code.claude.com/docs/en/cloud-environments) ("connectors … work without adding their hosts to the Allowed domains"), [How connectors reach Claude Code](https://code.claude.com/docs/en/mcp#how-connectors-reach-claude-code)
- Long chats: [Understanding usage and length limits](https://support.claude.com/en/articles/11647753-understanding-usage-and-length-limits)
- This repository: validation.md E14, E19–E21, E34, E37; `packages/daemon/relay/src/index.ts`; `packages/daemon/src/http.ts` (the owner API); `packages/daemon/src/daemon.ts` (`say`, `saidInSession`, `seenInSession`); githost's VISION.md V10a (program repository, `projects/product/VISION.md`)
