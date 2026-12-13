// The program-mod: the platform's half inside every agent's session, local or
// cloud.
//
// It pulls the agent's messages and goals from the `program` MCP server through
// the session's own connection and puts them into the session, adds the agent's
// role guide to its system prompt and its goal to its context, and meters every
// model request. The server identifies the agent from that connection, so the
// mod holds no credential.
//
// The mod can start more than once in one session. The platform hands
// each item to a session once, whichever copy pulls it, and keeps it until the
// mod acknowledges that the session took it in: an item the session never took
// in, because it was dropped or the session ended first, is not lost.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Api = any;

interface Item {
  kind: "message" | "goal";
  id: string;
  from: string;
  text?: string;
  condition?: string;
  asUser?: boolean;
}

const POLL_MS = 3000;
const SERVER = "program";
/** How often items the session dropped are offered again while no turn ends. */
const RETRY_MS = 15_000;
const HIDDEN = ["inbox", "ack", "guide", "meter"].map(
  (t) => `mcp__${SERVER}__${t}`,
);

let polling = false;
/** The inbox read in flight, which every caller meanwhile shares. */
let reading: Promise<void> | null = null;
/** Goals wait for the session's first turn, so the brief arrives before the goal. */
let begun = false;
/** The program says this agent's budget is spent: answer without calling the model. */
let exhausted = false;
let guide: string | null = null;
/** Items the session refused or dropped, or goals before the first turn, to offer again. */
const pending: Item[] = [];
let lastRetry = 0;
/** The agent's current goal, as the platform last said. */
let goal: string | null = null;

function decode(result: any): any {
  const text = result?.content?.[0]?.text;
  return typeof text === "string" ? JSON.parse(text) : null;
}

async function call(
  $: Api,
  tool: string,
  args: Record<string, unknown> = {},
): Promise<any> {
  return decode(await $.mcp.call(SERVER, tool, args));
}

function framed(item: Item): string {
  const text =
    item.kind === "goal"
      ? `Your goal is now: ${item.condition ?? ""}`
      : (item.text ?? "");
  return `Message from ${item.from}:\n\n${text}`;
}

/**
 * Puts one item into the session: it enters the running turn, or starts one.
 * A goal arrives as a message from whoever set it. It is not a /goal: that
 * check sends an agent waiting on a message back about ten times per wait,
 * and no wording of the condition makes it reliably accept waiting.
 */
async function deliver($: Api, item: Item): Promise<void> {
  // The owner's words read bare, as typed; anything else is framed as a
  // message from its sender.
  const args = item.asUser
    ? { text: item.text ?? "", asUser: true, wait: false }
    : { text: framed(item), wait: false };
  let dropped = false;
  try {
    dropped = Boolean((await $.prompt.submit(args))?.drop);
  } catch {
    dropped = true;
  }
  if (dropped) {
    pending.push(item);
    return;
  }
  try {
    await call($, "ack", { items: [item.id] });
  } catch {
    // Unacknowledged, the item comes back to the next session, not to this one.
  }
}

function poll($: Api): Promise<void> {
  reading ??= (async () => {
    try {
      const reply = await call($, "inbox");
      if (!reply) return;
      exhausted = Boolean(reply.exhausted);
      goal = reply.goal ?? null;
      for (const item of reply.items as Item[]) {
        if (item.kind === "goal" && !begun) pending.push(item);
        else void deliver($, item);
      }
      if (pending.length && Date.now() - lastRetry > RETRY_MS) flush($);
    } catch {
      // The server is unreachable for now; the next poll tries again.
    } finally {
      reading = null;
    }
  })();
  return reading;
}

function flush($: Api): void {
  if (!begun) return;
  lastRetry = Date.now();
  for (const item of pending.splice(0)) void deliver($, item);
}

async function meter($: Api, report: Record<string, unknown>): Promise<void> {
  try {
    await call($, "meter", report);
  } catch {
    // Metering is best effort; the plan's usage windows still bound the
    // session.
  }
}

/**
 * Fetches the agent's guide each time the system prompt is composed: its role,
 * `roles/<role>.md` as it stands on main of the program repository, the
 * platform's own part, and the program's CLAUDE.md. So a change the program
 * makes to a role reaches its running agents at their next compaction. The
 * last one fetched stands in when the platform can't be reached.
 */
async function loadGuide($: Api): Promise<void> {
  try {
    const result = await $.mcp.call(SERVER, "guide", {});
    const text = result?.content?.[0]?.text;
    if (typeof text === "string" && !result.isError) guide = text;
  } catch {
    // Not connected yet; prompt.compose asks again.
  }
}

export function register(on: any): void {
  on("session.start", async ($: Api, e: any, next: any) => {
    if (!polling) {
      polling = true;
      $.clock.every(POLL_MS, () => poll($));
    }
    try {
      // A resumed session has a transcript already: its brief arrived long ago.
      const messages = await $.session.messages();
      if (messages.length > 0) begun = true;
    } catch {
      // Without a transcript to read, wait for the first turn.
    }
    void loadGuide($);
    return next(e);
  });

  on("turn.start", async ($: Api, e: any, next: any) => {
    if (e.agentId === undefined) {
      begun = true;
      void meter($, { state: "working" });
    }
    return next(e);
  });

  on("turn.complete", async ($: Api, e: any, next: any) => {
    if (e.agentId === undefined) {
      void meter($, { state: "idle" });
      flush($);
    }
    return next(e);
  });

  on("turn.step", async function* ($: Api, e: any, next: any) {
    if (exhausted) {
      // Answer in the model's place: the budget is spent, and the platform
      // stops the session.
      return {
        turnId: e.turnId,
        index: e.index,
        answer: "",
        toolUses: [],
        stopReason: "end_turn",
        usage: null,
      };
    }
    const result = yield* next(e);
    if (result?.usage) {
      const u = result.usage;
      void meter($, {
        usage: {
          model: u.model ?? e.model,
          input_tokens: u.input_tokens ?? 0,
          output_tokens: u.output_tokens ?? 0,
          cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
          cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
          ...(u.ephemeral_5m_input_tokens !== undefined
            ? { ephemeral_5m_input_tokens: u.ephemeral_5m_input_tokens }
            : {}),
          ...(u.ephemeral_1h_input_tokens !== undefined
            ? { ephemeral_1h_input_tokens: u.ephemeral_1h_input_tokens }
            : {}),
        },
      });
    }
    return result;
  });

  // The mod's own tools are for the mod, not for Claude.
  on("tool.offer", { tool: HIDDEN }, async () => ({ isOffered: false }));

  // The goal stands in the context a conversation opens with, and again after
  // each compaction, so the agent never loses it; a change arrives as a message.
  on("prompt.context", async ($: Api, e: any, next: any) => {
    const context = await next(e);
    if (goal === null) await poll($);
    if (!goal) return context;
    return {
      ...context,
      blocks: [
        ...context.blocks,
        {
          name: "program-mod:goal",
          text: `Your goal in the program, as it stands: ${goal}`,
        },
      ],
    };
  });

  on("prompt.compose", async ($: Api, e: any, next: any) => {
    const composed = await next(e);
    await loadGuide($);
    if (!guide) return composed;
    return {
      sections: [
        ...composed.sections,
        { id: "program-mod:role-guide", text: guide, scope: "session" },
      ],
    };
  });
}
