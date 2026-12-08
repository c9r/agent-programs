# Status

Validation is done, and the design is ready to build. Nothing is implemented yet. The next step is milestone 1 in `PLAN.md`.

## Established

From `notebooks/validation.md`:
- **E1:** Agent SDK sessions run on the subscription login.
- **E2:** a message can be pushed into a running session, and a session whose process died resumes in about 1.5 s.
- **E3:** a spawned session mounts an HTTP MCP server, and a per-agent token identifies the caller.
- **E4:** Astro 7 builds in the pnpm workspace. Node 26 runs `.ts` and `node:sqlite` natively.
- **E5:** cloud sessions can be created from this machine and sent messages. A container knows its own session id. Default egress blocks unknown hosts.
- **E6:** the SDK sandbox keeps a local agent away from the owner's credentials.
- **E7:** the subscription login can be checked without a model call.
- **E8:** a cloud session runs the model it was started with.
- **E9:** Claude Code's messaging reaches Agent SDK sessions by name and wakes them. A stopped session can't be reached. A cloud session can message local ones only once the owner allows it.
- **E10:** `/goal` keeps an SDK session working until its condition holds. Only a session's input can set its goal.
- **E11:** MCP elicitation reaches an SDK host and the terminal of an interactive session, but not Remote Control, which shows only a notification. Owner approval is out of band, through the daemon's owner API.
- **E12:** a channel wakes an idle local interactive session and delivers to it. A cloud session runs the channel's server but drops its events, and the SDK ignores the development-channel flag.
- **E13:** a mod delivers messages and goals into an idle local SDK session, pulling them through the session's own MCP connection, labeled as the plugin's. In a cloud session started from an uploaded repository, the mod didn't run.
- **E14:** the mod runs in cloud sessions when the program repository ships it as a marketplace, enables it, and adds the marketplace from the clone with a `SessionStart` hook. An idle cloud session kept running it for 10 minutes.

## Next

Build milestone 1: the workspace, `shared`, the daemon's store and spawn gate, the MCP tools, the `program-mod` and the role guides, the local and program lead backends, and the test fixture, and run it live.
