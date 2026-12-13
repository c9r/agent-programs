# What agent-programs learned about MCP, MCP Apps and connectors

*From the owner's side, December 13, 2026, for githost-product and platform. Lessons from building agent-programs' MCP servers, each measured where it says so, plus VizMode's when its maintainer's notes arrive. Input to use or not, not requirements.*

## Long calls

- **Claude Code cuts a long MCP call short.** An Agent SDK session aborted a call with no response after 300 s, whatever `MCP_TOOL_TIMEOUT` said. A background session (`claude --bg`) moved a call still open at 120 s into the background, and its turn went on without the result. Progress notifications don't extend the limit. (agent-programs E17)
- **What worked:** a tool that waits answers within about 110 s for a background session and about 240 s for an SDK session. A longer wait is a series of calls. Only the newest call of a caller takes the result, and a new call ends the previous one with nothing, so an abandoned call can never swallow what it was waiting for.
- **Asking another agent something and getting the reply:** hold the call for a while, then return a handle that a second tool fetches by. Match the reply in the record by the response that first had the question in context, not by wall-clock order. The acknowledgment can be recorded after the response it names.

## MCP Apps (views)

- **The shapes that work:**
  - The tool's listing carries `_meta.ui.resourceUri` pointing at a `ui://` resource. Also set the flat `ui/resourceUri` key, which older hosts read.
  - The resource has the media type `text/html;profile=mcp-app` and is one self-contained page with no outside requests.
  - The page speaks the MCP Apps postMessage protocol: `ui/initialize`, then `ui/notifications/tool-result` from the host, `ui/open-link` for links out, and `ui/notifications/size-changed` for resizing. It takes the host's style variables, so light and dark follow the host.
  - A Refresh button can call the tool again from inside the view. (agent-programs E37, `packages/mcp/src/views.ts`)
- **Return the data twice:** as structured content and as JSON text. A host that draws nothing still gives the model everything, and the transcript keeps the structured content.
- **Where views draw:** in Claude chats on claude.ai and Desktop, from remote connectors. Claude Code passes the view, the page and the result to whatever drives it, but nothing draws them, Remote Control included. The owner saw this. So the same tool is drawn inline in a chat and seen as a bare call in Claude Code, and the link to a live page is what reaches a Claude Code user. VizMode works the same way.
- **Views can carry state back:** Claude Code has a way for the model to read what a view has shared, so a view isn't only a display.

## Connectors

- **A strict MCP config keeps out every claude.ai connector on the account.** A `claudeai-proxy` entry (`{ type: 'claudeai-proxy', url, id }`, named `claude.ai <name>`) in that config lets exactly one back in. The entry holds no credential: Claude Code reaches the connector through Anthropic's proxy with its own login. This works through `--mcp-config` and through the Agent SDK's `mcpServers`. (agent-programs E34)
- **A connector added on claude.ai connects a moment after a session starts.** A tool search in the first second may not find it yet.
- **Custom connectors accept a static bearer header on every plan, and OAuth.** agent-programs used a bearer token for its owner connector because one person used it. githost, serving many, does OAuth, as VizMode does on the same platform.

## Delivering into a running session

- **A message can reach a Claude Code session mid-turn or start a turn in an idle one,** through a plugin that submits it. It must be labeled as the platform's, or the model takes it for the person's words. (agent-programs E13, the program-mod)
- **Whether a delivered message was read** is answered by the first model response that had it in context, read from the transcript. A delivery receipt only says it entered the session.
