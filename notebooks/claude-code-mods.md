# What agent-programs learned about Claude Code mods

*From the owner's side, December 13, 2026, for githost-product and platform. The program-mod is the platform's half inside every agent's session. It's in this repository at `plugins/program-mod/`. What follows is what building and running it taught. It's input for githost's plugin (V10), not requirements.*

## What the mod does

Every agent runs it, whether in a local SDK session, a background session (the lead) or a cloud session. It:
- **pulls the agent's messages and goals** from the `program` MCP server through the session's own connection and submits each into the session, so delivery needs no socket, no inbound port and no credential in the mod;
- **adds the agent's role guide** to the system prompt, and its current goal to the context the session opens with and gets again after each compaction;
- **meters every model request,** because Claude Code doesn't report a session's usage to anyone else, cloud sessions least of all.

## What worked, and why

- **Delivery through the agent's existing MCP connection.** The server knows who's calling from the connection, so the mod holds nothing secret and starts the same everywhere. A submitted message starts a turn in an idle session and reaches a busy one mid-turn.
- **Label every delivered message as the plugin's.** It then arrives as "The program-mod plugin sent a message: Message from X: …". An unlabeled message reads as the person's words, and agents act on it as an instruction.
- **Delivery that tolerates duplicates.** The mod can start more than once in one session. The platform hands each item out once and keeps it until the mod acknowledges that the session took it in, so an item dropped mid-delivery or lost when a session ends comes back, and nothing arrives twice.
- **Goals as messages, not `/goal`.** `/goal` keeps sending a waiting agent back, at about ten requests per wait, and its check can't tell waiting from stopping short. A `wait` tool that held turns open made agents unreachable. What worked: the platform holds each agent's goal, the mod delivers a new one as a message from whoever set it and keeps the current one in context, and agents end their turns to wait. The next message starts the next turn.
- **Getting the mod into cloud sessions:** the program repository ships it as a plugin marketplace and enables it in `.claude/settings.json`, and a `SessionStart` hook adds the marketplace from the clone. No setup by the owner, and no credential.
- **The mod imports nothing.** It's copied into every program, so it states the shapes of the host API it uses, reads what the host hands back as unknown and narrows it. Claude Code generates its full types when it loads the mod, for whichever version loaded it.

## What didn't, and why

- **Channels can't replace the mod's delivery.** An Agent SDK session never registers a channel. A background session takes channels only from plugins on Anthropic's approved list, which only an administrator's machine settings can extend. The development flag needs a terminal, and `--bg` drops it. A cloud session runs a channel server but drops its events. A channel's sender attribute is also just what the server writes, no more verified than the mod's label.
- **Metering misses what runs outside the session's own requests,** such as a goal evaluator's calls. Where the SDK reports cost, it's the cross-check.
- **Background sessions load only allowlisted plugins,** so a program's own plugins reach agents through the session's settings, not through the plugin marketplace alone.

## For githost's plugin

githost's plugin can follow this shape: its MCP server identifies the agent from its connection, delivers what's new (mentions, assignments, comments) as labeled messages through a mod, and meters through the same path. The design and the order are githost-product's.
