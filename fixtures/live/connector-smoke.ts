// A live smoke test of the owner's claude.ai connectors in a program's
// sessions (E34). Two programs on the fixture, each with a real program lead
// (the lead backend, a background session) and a real worker (the local
// backend, an Agent SDK session), all on Haiku:
//   - one whose reach names VizMode: each session must have VizMode's tools,
//     none of the owner's other connectors, and call `scene_guide`, which only
//     reads;
//   - one that names none: each session must have no claude.ai tool at all.
// What a session had is read from its transcript, where Claude Code lists the
// tools it defers behind ToolSearch, not from what the model says.
//
//   node fixtures/live/connector-smoke.ts
import { globSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { startDaemon, type Reach } from "../../packages/daemon/src/index.ts";
import { agentByName, type Agent } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import {
  at,
  contentText,
  records,
  str,
  strings,
  transcriptEntries,
} from "./read.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn())
    await new Promise((r) => setTimeout(r, 1000));
  return fn();
};

interface Seen {
  agent: string;
  /** Every MCP tool the session was offered, from its transcript. */
  mcpTools: string[];
  /** The start of what `scene_guide` returned, and whether it was an error, when the session called it. */
  sceneGuide: { error: boolean; text: string } | null;
  reported: string | null;
}

/** What a session's transcript shows it had and did. */
function seen(a: Agent, reported: string | null): Seen {
  const file = globSync(
    join(homedir(), ".claude", "projects", "*", `${a.sessionId}.jsonl`),
  )[0];
  const entries =
    file !== undefined && file !== "" ? transcriptEntries(file) : [];
  const tools = new Set<string>();
  let callId: string | null = null;
  let sceneGuide: Seen["sceneGuide"] = null;
  for (const e of entries) {
    for (const n of at(e, "attachment", "type") === "deferred_tools_delta"
      ? strings(at(e, "attachment", "addedNames"))
      : [])
      if (n.startsWith("mcp__")) tools.add(n);
    for (const c of records(at(e, "message", "content"))) {
      if (
        c.type === "tool_use" &&
        c.name === "mcp__claude_ai_VizMode__scene_guide"
      )
        callId = str(c.id) ?? null;
      if (
        c.type === "tool_result" &&
        c.tool_use_id === callId &&
        callId !== null &&
        callId !== ""
      ) {
        const text = Array.isArray(c.content)
          ? contentText(c.content)
          : String(c.content);
        sceneGuide = { error: c.is_error === true, text: text.slice(0, 160) };
      }
    }
  }
  return { agent: a.name, mcpTools: [...tools].sort(), sceneGuide, reported };
}

async function run(
  label: string,
  reach: Reach,
  task: string,
): Promise<{ root: string; seen: Seen[] }> {
  const root = join(
    homedir(),
    ".agent-programs",
    "runs",
    `connector-smoke-${stamp}-${label}`,
  );
  mkdirSync(root, { recursive: true });
  createFixture(root);
  const d = await startDaemon({ root, reach, remoteControl: false });
  const { daemon } = d;
  daemon.createProgram(FIXTURE_SETTINGS);
  const toOwner = (name: string) =>
    daemon.state.messages.find((m) => m.from === name && m.to.includes("owner"))
      ?.text ?? null;
  const brief = (name: string) =>
    `This is a smoke test of your session, ${name}. ${task} Send the owner one message with what you found, then end your turn and wait.`;
  try {
    const lead = await daemon.startLead({
      name: "lead",
      model: "haiku",
      brief: brief("lead"),
      goal: "You have sent the owner the message your brief asks for.",
    });
    await until(() => toOwner("lead") !== null, 240_000);
    console.log(
      label,
      await daemon.spawn(lead.id, {
        name: "w1",
        brief: brief("w1"),
        goal: "You have sent the owner the message your brief asks for.",
        model: "haiku",
        budget: 1,
      }),
    );
    await until(() => toOwner("w1") !== null, 240_000);
    // Let the last turns end, so the transcripts are whole.
    await new Promise((r) => setTimeout(r, 10_000));
    const out = ["lead", "w1"].map((n) =>
      seen(agentByName(daemon.state, n)!, toOwner(n)),
    );
    writeFileSync(
      join(root, "events.jsonl"),
      daemon.store
        .events()
        .map((e) => JSON.stringify(e))
        .join("\n") + "\n",
    );
    return { root, seen: out };
  } finally {
    await daemon.stopAll("connector smoke finished");
    await d.close();
  }
}

const on = await run(
  "vizmode",
  { connectors: ["VizMode"] },
  "Use ToolSearch to find the tools whose names start with mcp__claude_ai, and call mcp__claude_ai_VizMode__scene_guide with no arguments. In your message, list those tool names and quote the first sentence scene_guide returned.",
);
const off = await run(
  "none",
  {},
  "Use ToolSearch to look for VizMode, scene_guide and any claude.ai connector tools. In your message, list every MCP tool you have whose name does not start with mcp__program, or say there are none.",
);

const viz = (s: Seen) =>
  s.mcpTools.filter((t) => t.startsWith("mcp__claude_ai_VizMode__"));
const otherConnectors = (s: Seen) =>
  s.mcpTools.filter(
    (t) =>
      t.startsWith("mcp__claude_ai_") &&
      !t.startsWith("mcp__claude_ai_VizMode__"),
  );
const summary = {
  vizmode: on.seen.map((s) => ({
    ...s,
    vizTools: viz(s).length,
    otherConnectorTools: otherConnectors(s),
  })),
  none: off.seen.map((s) => ({
    ...s,
    claudeAiTools: s.mcpTools.filter((t) => t.startsWith("mcp__claude_ai")),
  })),
  pass: {
    // The list is the session's MCP tools: the program's own are in it.
    everySessionListsProgramTools: [...on.seen, ...off.seen].every((s) =>
      s.mcpTools.some((t) => t.startsWith("mcp__program__")),
    ),
    vizmodeSessionsHaveVizMode: on.seen.every((s) => viz(s).length > 0),
    vizmodeSessionsHaveNoOtherConnector: on.seen.every(
      (s) => otherConnectors(s).length === 0,
    ),
    vizmodeSessionsCalledSceneGuide: on.seen.every(
      (s) => s.sceneGuide !== null && !s.sceneGuide.error,
    ),
    plainSessionsHaveNoClaudeAiTool: off.seen.every(
      (s) => !s.mcpTools.some((t) => t.startsWith("mcp__claude_ai")),
    ),
  },
  roots: [on.root, off.root],
};
console.log(JSON.stringify(summary, null, 2));
writeFileSync(join(on.root, "summary.json"), JSON.stringify(summary, null, 2));
process.exit(0);
