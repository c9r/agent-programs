#!/bin/sh
# Connects a cloud agent's session to its program. Run by SessionStart; does
# nothing outside Claude Code's cloud. Installed by the agent-programs platform.
#
# The session's id identifies the agent: the daemon maps it to the agent it
# started. Git sends it as a header to the daemon's repositories, reached
# through the same relay as the `program` MCP server in .mcp.json.
[ -n "$CLAUDE_CODE_REMOTE_SESSION_ID" ] || exit 0
dir="$CLAUDE_PROJECT_DIR"

# The program-mod, from this repository's marketplace (E14).
claude plugin marketplace add "$dir" >/dev/null 2>&1 || true

base=$(node -e 'const u = require(process.argv[1]).mcpServers.program.url; console.log(u.replace(/\/mcp$/, ""))' "$dir/.mcp.json" 2>/dev/null)
[ -n "$base" ] || { echo "This program has no cloud connection (.mcp.json)."; exit 0; }
header="X-Agent-Session: $CLAUDE_CODE_REMOTE_SESSION_ID"

# The daemon learns this session's id once the session is created, so ask until
# it knows.
me=""
i=0
while [ $i -lt 45 ]; do
  me=$(curl -sf -m 20 -H "$header" "$base/agent") && break
  i=$((i + 1)); sleep 2
done
[ -n "$me" ] || { echo "The program did not recognize this session."; exit 0; }
name=$(printf '%s\n' "$me" | sed -n 1p)
repos=$(printf '%s\n' "$me" | sed -n 2p)

git config --global "http.$base/.extraHeader" "$header"
git config --global user.name "$name"
git config --global user.email "$name@agents.invalid"
cd "$dir" || exit 0
git remote remove origin >/dev/null 2>&1
git remote add origin "$base/git/program.git"
git fetch --quiet origin
clones=""
for r in $repos; do
  [ -d "../$r/.git" ] || git clone --quiet "$base/git/$r.git" "../$r"
  clones="$clones $(cd "../$r" && pwd)"
done
echo "You are $name, in a cloud session. This clone's origin is the program repository; your clones of the deliverables:$clones. Push to their origins as usual."
