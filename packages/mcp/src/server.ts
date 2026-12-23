import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { AgentId } from "@ap/shared";
import { Refusal, type Platform } from "./platform.ts";
import {
  STATUS_VIEW_HTML,
  STATUS_VIEW_URI,
  VIEW_MIME,
  statusView,
} from "./views.ts";

/** The tools only the program-mod calls. The mod hides them from Claude. */
export const MOD_TOOLS = ["inbox", "ack", "guide", "meter"] as const;

function text(value: unknown): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text:
          typeof value === "string" ? value : JSON.stringify(value, null, 2),
      },
    ],
  };
}

async function run(fn: () => unknown): Promise<CallToolResult> {
  try {
    return text(await fn());
  } catch (err) {
    if (err instanceof Refusal)
      return { isError: true, content: [{ type: "text", text: err.message }] };
    throw err;
  }
}

const tokens = z.number().int().nonnegative();
const usageSchema = z.object({
  model: z.string(),
  input_tokens: tokens,
  output_tokens: tokens,
  cache_read_input_tokens: tokens,
  cache_creation_input_tokens: tokens,
  ephemeral_5m_input_tokens: tokens.optional(),
  ephemeral_1h_input_tokens: tokens.optional(),
});

/**
 * What a session the platform has replaced with a newer one may still do:
 * learn that it may no longer call the model, and report what it spent. A
 * replaced session can outlive its replacement's start by seconds, or for good
 * if stopping it failed; it must never take its agent's messages or act for it.
 */
export function replacedSession(platform: Platform): Platform {
  const refuse = (): never => {
    throw new Refusal(
      "This session was replaced by a newer session of yours, and no longer acts for you.",
    );
  };
  return {
    whoami: (caller) => platform.whoami(caller),
    spawn: refuse,
    goal: refuse,
    status: refuse,
    stop: refuse,
    fund: refuse,
    resume: refuse,
    renew: refuse,
    reassign: refuse,
    retire: refuse,
    send: refuse,
    project: refuse,
    inbox: () => ({ items: [], exhausted: true, goal: null }),
    ack: () => {},
    guide: (caller) => platform.guide(caller),
    log: refuse,
    transcript: refuse,
    // What it spent was spent, but its turns are no longer the agent's.
    meter: (caller, report) => platform.meter(caller, { usage: report.usage }),
  };
}

export interface ServerOptions {
  /** The owner UI's address, for the deep links in views; null while unknown. */
  ownerUrl?: () => string | null;
}

/**
 * What each tool takes. A server is built for every request, and every
 * session polls its inbox every few seconds; building these schemas was most of
 * that work, and they're the same each time, so they're built once.
 */
const INPUT = {
  whoami: z.object({}),
  spawn: z.object({
    name: z
      .string()
      .regex(/^[a-z][a-z0-9-]{1,39}$/)
      .describe(
        "Unique in the program, lowercase with dashes. Others message it by this name.",
      ),
    brief: z.string().describe("Its first message."),
    goal: z
      .string()
      .describe(
        "The condition it works toward until it holds; make it checkable.",
      ),
    role: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,39}$/)
      .optional()
      .describe(
        "The role it works in, a file `roles/<role>.md` among the program's roles, such as `designer` for `roles/designer.md`. Defaults to `project-lead` for a project's lead and `worker` for anyone else.",
      ),
    project: z
      .string()
      .optional()
      .describe("Program lead only: the approved project whose lead this is."),
    model: z
      .string()
      .optional()
      .describe(
        "Model alias, such as opus, sonnet or haiku. Defaults to your own model.",
      ),
    budget: z
      .number()
      .positive()
      .optional()
      .describe(
        "Notional USD from your headroom. Required except for a project lead.",
      ),
    backend: z
      .enum(["local", "cloud"])
      .optional()
      .describe(
        "Where its session runs: `local` (the default), on the owner's machine, or `cloud`, in a Claude Code cloud session. The program caps each.",
      ),
  }),
  goal: z.object({ name: z.string().optional(), condition: z.string() }),
  status: z.object({ name: z.string().optional() }),
  show_status: z.object({}),
  log: z.object({
    after: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe("Events after this number."),
    before: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Events before this number."),
    since: z
      .string()
      .optional()
      .describe("Events at or after this time, ISO 8601."),
    until: z.string().optional().describe("Events before this time, ISO 8601."),
    agent: z
      .string()
      .optional()
      .describe(
        "An agent's name: what it did, and what names it, such as messages to it.",
      ),
    types: z
      .array(z.string())
      .optional()
      .describe(
        "Event types, such as `message.sent` or `goal.set`, or prefixes ending in a dot, such as `agent.`",
      ),
    text: z
      .string()
      .optional()
      .describe("Text the event contains, ignoring case."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(500)
      .optional()
      .describe("How many events, 100 by default."),
    last: z
      .boolean()
      .optional()
      .describe("The latest matching events instead of the earliest."),
    full: z
      .boolean()
      .optional()
      .describe("Long texts whole, instead of cut at 1,500 characters."),
  }),
  transcript: z.object({
    agent: z.string().describe("The agent's name."),
    session: z
      .string()
      .optional()
      .describe("A session id or its prefix; the latest session by default."),
    from: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("The first line to show."),
    to: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("The last line to show, at most 300 after `from`."),
    search: z
      .string()
      .optional()
      .describe("Lines whose text contains this, ignoring case."),
    full: z
      .boolean()
      .optional()
      .describe("Tool inputs and results whole, instead of cut."),
  }),
  stop: z.object({
    name: z.string(),
    moved_to: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Where the agent carries on, if it does: its address there, such as `owner/name on githost`. Whoever writes to it here is told.",
      ),
  }),
  fund: z.object({ name: z.string(), amount: z.number() }),
  resume: z.object({
    name: z.string(),
    budget: z
      .number()
      .nonnegative()
      .optional()
      .describe("Notional USD from your headroom."),
  }),
  renew: z.object({ name: z.string() }),
  reassign: z.object({ name: z.string(), to: z.string() }),
  retire: z.object({ name: z.string(), successor: z.string().optional() }),
  send: z.object({
    to: z.union([z.string(), z.array(z.string()).min(1)]),
    text: z.string().min(1).optional(),
    message: z.string().min(1).optional().describe("Same as text."),
  }),
  project: z.object({
    name: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
    budget: z.number().positive(),
    purpose: z
      .string()
      .describe(
        "What the project is for and why now: what the owner reads to approve it.",
      ),
  }),
  inbox: z.object({}),
  ack: z.object({ items: z.array(z.string()) }),
  guide: z.object({}),
  meter: z.object({
    usage: usageSchema.optional(),
    state: z.enum(["working", "idle"]).optional(),
  }),
};

/** Builds the `program` MCP server for one authenticated agent. */
export function programServer(
  platform: Platform,
  caller: AgentId,
  opts: ServerOptions = {},
): McpServer {
  const s = new McpServer({ name: "program", version: "0.1.0" });

  s.registerTool(
    "whoami",
    {
      description:
        "Your place in the program: your name, role, project, supervisor, goal, budget, and your peers (the others your supervisor leads) and direct reports with their states. Also anyone outside the program you can message, and what for.",
      inputSchema: INPUT.whoami,
    },
    () => run(() => platform.whoami(caller)),
  );

  s.registerTool(
    "spawn",
    {
      description:
        "Start a direct report: a new agent in its own Claude Code session, working toward `goal` until it holds. " +
        "It works in `role`, whose guidance its session loads from the program's `roles/<role>.md`, as it stands on main, at its start and after each compaction. " +
        "Its brief is its first message, so say who it reports to (you), what to do, and how to report back. " +
        "For the program lead, naming an approved `project` starts that project's lead, funded from the project. " +
        "Anyone else gives the report `budget` (notional USD) from their own headroom. " +
        "The platform refuses a spawn past the program's depth, concurrency or budget limits, or in a role with no file on main, and says which.",
      inputSchema: INPUT.spawn,
    },
    (a) => run(() => platform.spawn(caller, a)),
  );

  s.registerTool(
    "goal",
    {
      description:
        "Set a new goal for a direct report, or for yourself if you leave out `name`. The agent works toward it until it holds. " +
        "This is how a lead steers: change the goal, and the report's session takes it up.",
      inputSchema: INPUT.goal,
    },
    (a) => run(() => platform.goal(caller, a.name, a.condition)),
  );

  s.registerTool(
    "status",
    {
      description:
        "The state and spend of one direct report, or of all of them, and when each last acted (`lastActed`: its latest model request, tool call on the platform or push). For the program lead, also the projects and whether the owner has approved each.",
      inputSchema: INPUT.status,
    },
    (a) => run(() => platform.status(caller, a.name)),
  );

  // A view: the host of the session (Remote Control, the desktop app) draws it
  // in the conversation; every host still gets the same data as text.
  s.registerResource(
    "status-view",
    STATUS_VIEW_URI,
    {
      title: "Program status",
      description: "The view show_status draws in the conversation.",
      mimeType: VIEW_MIME,
    },
    (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: VIEW_MIME,
          text: STATUS_VIEW_HTML,
          _meta: { ui: { prefersBorder: true } },
        },
      ],
    }),
  );

  s.registerTool(
    "show_status",
    {
      description:
        "Show the program at a glance to the person you are talking with, as an interactive view in your conversation: " +
        "the projects, your reports, their states and spend, each linking to the owner UI. " +
        "Use it when they ask how things stand, or when a picture says it better than a paragraph. " +
        "You get the same data as JSON, so say only what the view doesn't: what changed, and what you're doing about it.",
      inputSchema: INPUT.show_status,
      _meta: {
        ui: { resourceUri: STATUS_VIEW_URI, visibility: ["model", "app"] },
        "ui/resourceUri": STATUS_VIEW_URI,
      },
    },
    async (): Promise<CallToolResult> => {
      try {
        const view = statusView(
          platform.whoami(caller),
          platform.status(caller),
          opts.ownerUrl?.() ?? null,
        );
        return {
          content: [{ type: "text", text: JSON.stringify(view, null, 2) }],
          structuredContent: { ...view },
        };
      } catch (err) {
        if (err instanceof Refusal)
          return {
            isError: true,
            content: [{ type: "text", text: err.message }],
          };
        throw err;
      }
    },
  );

  s.registerTool(
    "log",
    {
      description:
        "Read the program's event log: every message, brief, goal, spawn, fund, stop, push and refusal, with its number and time, as the platform recorded it. " +
        "Everyone in the program may read all of it. Filter by agent, type, text, number or time, and page with `after` or `before`; cite an event by its number (`#123`). " +
        "Metering and inbox deliveries are left out unless `types` names them.",
      inputSchema: INPUT.log,
    },
    (a) => run(() => platform.log(caller, a)),
  );

  s.registerTool(
    "transcript",
    {
      description:
        "Read an agent's session transcripts as the platform keeps them: what it was told, what it said, and each tool call with its result, by line. " +
        "Everyone in the program may read anyone's. With only `agent`, lists its sessions with their sizes and spans. " +
        "Then read a range of lines with `from` and `to`, or find lines with `search`; cite a line as `<agent>/<session>:<line>`. " +
        "Only sessions on the owner's machine are kept; a cloud session's transcript isn't.",
      inputSchema: INPUT.transcript,
    },
    (a) => run(() => platform.transcript(caller, a)),
  );

  s.registerTool(
    "stop",
    {
      description:
        "Stop a direct report's session. Its unspent budget returns to you, and its own reports become yours. What it hadn't pushed is kept under `refs/archive/ended/<name>/` in each repository, and the answer names it.",
      inputSchema: INPUT.stop,
    },
    (a) => run(() => platform.stop(caller, a.name, a.moved_to)),
  );

  s.registerTool(
    "fund",
    {
      description:
        "Change a direct report's budget by `amount`: more from your own headroom, or, with a negative amount, less, which returns to you what it hasn't spent or handed on.",
      inputSchema: INPUT.fund,
    },
    (a) => run(() => platform.fund(caller, a.name, a.amount)),
  );

  s.registerTool(
    "resume",
    {
      description:
        "Resume a direct report that was stopped, failed, or retired: a new session continues its conversation, so it carries on with its memory. " +
        "`budget` funds it from your headroom at the same time; stopping it returned its unspent budget to you.",
      inputSchema: INPUT.resume,
    },
    (a) => run(() => platform.resume(caller, a.name, a.budget)),
  );

  s.registerTool(
    "renew",
    {
      description:
        "Start a direct report again in a new session, from its record: the same agent, with its name, goal, budget, reports and record, and a fresh conversation in place of one whose summaries have gone stale. A compacted session believes its summary and stops looking; a renewed one knows what it lacks and reads the record. " +
        "Its first message says it's a new session and gives its brief; everything else it reads from the record. Works on a live report or a stopped one.",
      inputSchema: INPUT.renew,
    },
    (a) => run(() => platform.renew(caller, a.name)),
  );

  s.registerTool(
    "reassign",
    {
      description:
        "Hand a direct report `name` to another of your direct reports, `to`, who supervises it from then on; both hear of it. Reports of an agent you stop come to you, and resuming it doesn't take them back: this is how they go back. To start a report's session afresh while it keeps its own reports, `renew` it instead of stopping it.",
      inputSchema: INPUT.reassign,
    },
    (a) => run(() => platform.reassign(caller, a.name, a.to)),
  );

  s.registerTool(
    "retire",
    {
      description:
        "Retire a direct report and hand its reports to `successor` (another of your reports) or to you. What it hadn't pushed is kept under `refs/archive/ended/<name>/` in each repository, and the answer names it.",
      inputSchema: INPUT.retire,
    },
    (a) => run(() => platform.retire(caller, a.name, a.successor)),
  );

  s.registerTool(
    "send",
    {
      description:
        'Send a message to any agents in the program by name, whoever they report to, or to "owner". It reaches each recipient\'s session as a message from you. ' +
        "Keep it short, and point to files and SHAs instead of pasting them.",
      // Lenient about shape: a single name, or `message` for `text`. A failed
      // send would leave its supervisor waiting on a report it never got.
      inputSchema: INPUT.send,
    },
    (a) =>
      run(() => {
        const text = a.text ?? a.message;
        if (text === undefined)
          throw new Refusal("Give the message in `text`.");
        return platform.send(
          caller,
          typeof a.to === "string" ? [a.to] : a.to,
          text,
        );
      }),
  );

  s.registerTool(
    "project",
    {
      description:
        "Program lead only: propose a new project with a budget from the program's headroom. " +
        "The owner approves it out of band, and until then `spawn` refuses its lead, unless the owner has granted you the authority to start projects, in which case it starts at once.",
      inputSchema: INPUT.project,
    },
    (a) => run(() => platform.project(caller, a.name, a.budget, a.purpose)),
  );

  s.registerTool(
    "inbox",
    {
      description: "Internal to the program-mod. Do not call it.",
      inputSchema: INPUT.inbox,
    },
    () => run(() => platform.inbox(caller)),
  );

  s.registerTool(
    "ack",
    {
      description: "Internal to the program-mod. Do not call it.",
      inputSchema: INPUT.ack,
    },
    (a) =>
      run(() => {
        platform.ack(caller, a.items);
        return "ok";
      }),
  );

  s.registerTool(
    "guide",
    {
      description: "Internal to the program-mod. Do not call it.",
      inputSchema: INPUT.guide,
    },
    () => run(() => platform.guide(caller)),
  );

  s.registerTool(
    "meter",
    {
      description: "Internal to the program-mod. Do not call it.",
      inputSchema: INPUT.meter,
    },
    (a) => run(() => platform.meter(caller, a)),
  );

  return s;
}
