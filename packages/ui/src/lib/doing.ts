import {
  branchOf,
  type Agent,
  type ProgramEvent,
  type TranscriptEntry,
} from "@ap/shared";
import type { View } from "./program.ts";
import { nonEmpty } from "../design/filled.ts";

/**
 * What an agent is doing now, as far as anything here can tell. Two sources
 * answer it. The transcript, Claude Code's own record of a local session, says
 * what the agent last did in its own session: the tool it last called, or the
 * last thing it said. The event log says what it last did on the platform: a
 * message, a push, a spawn. The newer of the two is the answer, labeled with
 * where it came from, so a cloud agent, whose transcript lives at claude.ai,
 * still gets an honest line.
 */
export interface Doing {
  /** "running", "ran", "said", or a platform verb: "sent", "pushed"… */
  verb: string;
  /** The tool, for a tool call: Bash, Edit, program.send. */
  tool?: string;
  text: string;
  ts: string;
  source: "transcript" | "platform";
  /** A tool call with no result yet: still running. */
  running: boolean;
}

type Entry = TranscriptEntry;

/** An agent's transcript as the page has it: read, or not on this machine. */
export type TranscriptState =
  | { status: "read"; entries: Entry[] }
  | { status: "absent" };

const firstLine = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean) ?? "";
const sentence = (s: string) => {
  const line = firstLine(s);
  const m = line.match(/^(.{20,}?[.!?])\s/);
  return m ? m[1]! : line;
};

/**
 * A tool call as the owner would say it: the tool's name, and what it was for,
 * from its description if it has one, else its file, pattern, command or
 * message.
 */
/**
 * An absolute path as the owner needs it: its last few parts. The rest is the
 * agent's own folder, the same on every line.
 */
function shortPath(s: string): string {
  if (!/^\/[^\s]+$/.test(s)) return s;
  const parts = s.split("/").filter(Boolean);
  return parts.length > 3 ? `…/${parts.slice(-3).join("/")}` : s;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function toolCall(
  name: string,
  input: string,
): { tool: string; what: string } {
  const tool = name
    .replace(/^mcp__program__/, "program.")
    .replace(/^mcp__[^_]+__/, "");
  let args: unknown = {};
  try {
    args = JSON.parse(input);
  } catch {
    /* a truncated input */
  }
  const pick = (k: string): string | null => {
    const value = isRecord(args) ? args[k] : undefined;
    return typeof value === "string" ? value : null;
  };
  const command = pick("command");
  const what =
    pick("description") ??
    pick("file_path") ??
    pick("path") ??
    pick("pattern") ??
    pick("url") ??
    (command !== null && command !== "" ? firstLine(command) : null) ??
    pick("to") ??
    pick("condition") ??
    pick("text");
  return { tool, what: nonEmpty(what) ? shortPath(firstLine(what)) : "" };
}

export function fromTranscript(entries: Entry[]): Doing | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]!;
    if (e.kind === "tool") {
      const running = e.result === null && i === entries.length - 1;
      const call = toolCall(e.name, e.input);
      return {
        verb: running ? "running" : "ran",
        tool: call.tool,
        text: call.what,
        ts: e.ts,
        source: "transcript",
        running,
      };
    }
    if (e.kind === "assistant" && e.text.trim())
      return {
        verb: "said",
        text: sentence(e.text),
        ts: e.ts,
        source: "transcript",
        running: false,
      };
  }
  return null;
}

/** The last thing the agent did on the platform, from the event log. */
export function fromPlatform(events: ProgramEvent[], a: Agent): Doing | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.type === "message.sent" && e.actor === a.id)
      return {
        verb: `told ${e.data.to.join(", ")}`,
        text: sentence(e.data.text),
        ts: e.data.sentAt ?? e.ts,
        source: "platform",
        running: false,
      };
    if (e.type === "repo.updated" && e.data.pusher === a.name)
      return {
        verb: "pushed",
        text: `${e.data.repo}:${branchOf(e.data.ref)}${nonEmpty(e.data.subject) ? ` · ${e.data.subject}` : ""}`,
        ts: e.ts,
        source: "platform",
        running: false,
      };
    if (e.type === "agent.spawned" && e.actor === a.id)
      return {
        verb: "started",
        text: `${e.data.agent.name}, ${e.data.agent.role === "worker" ? "a worker" : "a project lead"}`,
        ts: e.ts,
        source: "platform",
        running: false,
      };
    if (e.type === "project.created" && e.actor === a.id)
      return {
        verb: "proposed",
        text: `the project ${e.data.project.name}`,
        ts: e.ts,
        source: "platform",
        running: false,
      };
    if (e.type === "goal.set" && e.actor === a.id)
      return {
        verb: "set a goal",
        text: sentence(e.data.condition),
        ts: e.ts,
        source: "platform",
        running: false,
      };
  }
  return null;
}

/** The newer of the transcript's answer and the platform's. */
export function doingOf(
  v: View,
  a: Agent,
  t: TranscriptState | undefined,
): Doing | null {
  const fromT = t?.status === "read" ? fromTranscript(t.entries) : null;
  const fromP = fromPlatform(v.events, a);
  if (!fromT) return fromP;
  if (!fromP) return fromT;
  return fromT.ts >= fromP.ts ? fromT : fromP;
}

/** A working agent whose newest activity is older than this reads as quiet. */
export const QUIET_MS = 10 * 60_000;
