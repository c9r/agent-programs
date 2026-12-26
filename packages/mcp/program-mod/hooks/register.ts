// The program-mod: the platform's half inside every agent's session, local or
// cloud.
//
// It pulls the agent's messages and goals from the `program` MCP server through
// the session's own connection and puts them into the session, adds the agent's
// role guide to its system prompt, says its goal again after a compaction, and
// meters every model request. The server identifies the agent from that
// connection, so the mod holds no credential.
//
// The mod can start more than once in one session. The platform hands
// each item to a session once, whichever copy pulls it, and keeps it until the
// mod acknowledges that the session took it in: an item the session never took
// in, because it was dropped or the session ended first, is not lost.

// The host's API, as far as the mod uses it. Claude Code generates its full
// types when it loads the mod (.claude-plugin/types, not committed, and of
// whichever version loaded it), and the mod is copied into every program it
// runs in, so it imports nothing and states here the shapes it relies on.
// What the host hands back is read as unknown and narrowed where it is used.

/** `$`, the host's calls, as the mod makes them. */
interface Api {
  readonly mcp: {
    call(
      server: string,
      tool: string,
      args: Record<string, unknown>,
    ): Promise<unknown>;
  };
  readonly prompt: {
    submit(args: {
      text: string;
      asUser?: boolean;
      wait: boolean;
    }): Promise<unknown>;
  };
  readonly clock: { every(ms: number, fn: () => unknown): unknown };
  readonly session: { messages(): Promise<readonly unknown[]> };
}

/** A turn's start or end: a subagent's turn carries the subagent's id. */
interface TurnEvent {
  readonly agentId?: string;
}

interface StepEvent {
  readonly turnId: string;
  readonly index: number;
  readonly model: string;
}

/** A model request's usage, as a step reports it. */
interface StepUsage {
  readonly model?: string;
  readonly input_tokens?: number;
  readonly output_tokens?: number;
  readonly cache_read_input_tokens?: number;
  readonly cache_creation_input_tokens?: number;
  readonly ephemeral_5m_input_tokens?: number;
  readonly ephemeral_1h_input_tokens?: number;
}

interface StepResult {
  readonly usage?: StepUsage | null;
}

/** A compaction: a subagent's own carries the subagent's id. */
interface CompactEvent {
  readonly agentId?: string;
}

/** The conversation after a compaction, or none when it was skipped. */
interface Compacted {
  readonly messages?: readonly unknown[];
}

/** The system prompt as composed: the mod adds a section. */
interface PromptComposition {
  readonly sections: readonly unknown[];
}

type Next<E, R> = (e: E) => Promise<R>;

/** `on`, for the events the mod hooks. */
interface On {
  (
    event: "session.start",
    hook: (
      api: Api,
      e: unknown,
      next: Next<unknown, unknown>,
    ) => Promise<unknown>,
  ): void;
  (
    event: "turn.start" | "turn.complete",
    hook: (
      api: Api,
      e: TurnEvent,
      next: Next<TurnEvent, unknown>,
    ) => Promise<unknown>,
  ): void;
  (
    event: "turn.step",
    hook: (
      api: Api,
      e: StepEvent,
      next: (
        e: StepEvent,
      ) => AsyncGenerator<unknown, StepResult | null | undefined>,
    ) => AsyncGenerator<unknown, unknown>,
  ): void;
  (
    event: "tool.offer",
    matcher: { readonly tool: readonly string[] },
    hook: () => Promise<{ isOffered: boolean }>,
  ): void;
  (
    event: "session.compact",
    hook: (
      api: Api,
      e: CompactEvent,
      next: Next<CompactEvent, Compacted>,
    ) => Promise<Compacted>,
  ): void;
  (
    event: "prompt.compose",
    hook: (
      api: Api,
      e: unknown,
      next: Next<unknown, PromptComposition>,
    ) => Promise<PromptComposition>,
  ): void;
}

/** An inbox item, as the `program` server's `inbox` tool lists it. */
interface Item {
  readonly kind: "message" | "goal";
  readonly id: string;
  readonly from: string;
  readonly text?: string;
  readonly condition?: string;
  readonly asUser?: boolean;
}

/** The `inbox` tool's reply. */
interface Inbox {
  readonly items: readonly Item[];
  readonly exhausted: boolean;
  readonly goal: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function optional(value: unknown, type: "string" | "boolean"): boolean {
  return value === undefined || typeof value === type;
}

function isItem(value: unknown): value is Item {
  return (
    isRecord(value) &&
    (value.kind === "message" || value.kind === "goal") &&
    typeof value.id === "string" &&
    typeof value.from === "string" &&
    optional(value.text, "string") &&
    optional(value.condition, "string") &&
    optional(value.asUser, "boolean")
  );
}

function inboxOf(value: unknown): Inbox | null {
  if (!isRecord(value)) return null;
  return {
    items: Array.isArray(value.items) ? value.items.filter(isItem) : [],
    exhausted: value.exhausted === true,
    goal: typeof value.goal === "string" ? value.goal : null,
  };
}

/** The text of a tool result's first block, if it has one. */
function textOf(result: unknown): string | null {
  if (!isRecord(result) || !Array.isArray(result.content)) return null;
  const first: unknown = result.content[0];
  return isRecord(first) && typeof first.text === "string" ? first.text : null;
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

/** Calls one of the server's tools: its answer is JSON in a text block. */
async function call(
  $: Api,
  tool: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  const text = textOf(await $.mcp.call(SERVER, tool, args));
  if (text === null) return null;
  const value: unknown = JSON.parse(text);
  return value;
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
  const args =
    item.asUser === true
      ? { text: item.text ?? "", asUser: true, wait: false }
      : { text: framed(item), wait: false };
  let dropped = false;
  try {
    const submitted = await $.prompt.submit(args);
    // The host says `drop` when the session would not take the prompt in.
    dropped = isRecord(submitted) && Boolean(submitted.drop);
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
      const reply = inboxOf(await call($, "inbox"));
      if (reply === null) return;
      exhausted = reply.exhausted;
      goal = reply.goal;
      for (const item of reply.items) {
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
    // The answer says whether this spent the budget, so the next request, the
    // session's or a helper's inside it, is held back without waiting for a
    // poll (E38).
    const reply = await call($, "meter", report);
    if (isRecord(reply) && typeof reply.exhausted === "boolean")
      exhausted = reply.exhausted;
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
    const text = textOf(result);
    if (text !== null && !(isRecord(result) && result.isError === true))
      guide = text;
  } catch {
    // Not connected yet; prompt.compose asks again.
  }
}

export function register(on: On): void {
  on("session.start", async ($, e, next) => {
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

  on("turn.start", async ($, e, next) => {
    if (e.agentId === undefined) {
      begun = true;
      void meter($, { state: "working" });
    }
    return next(e);
  });

  on("turn.complete", async ($, e, next) => {
    if (e.agentId === undefined) {
      void meter($, { state: "idle" });
      flush($);
    }
    return next(e);
  });

  on("turn.step", async function* ($, e, next) {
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

  // The goal reaches the agent as a message, and a compaction can summarize that
  // message away, so the goal is said again after each one. It stays out of
  // `prompt.context`: Claude Code computes that once and gives it to every
  // subagent as well, which then takes its supervisor's goal, as it stood back
  // then, for its own (E43).
  on("session.compact", async ($, e, next) => {
    const compacted = await next(e);
    if (e.agentId !== undefined || compacted.messages === undefined)
      return compacted;
    await poll($);
    if (goal === null || goal === "") return compacted;
    return {
      ...compacted,
      messages: [
        ...compacted.messages,
        {
          role: "user",
          text: `Your goal in the program, as it stands: ${goal}`,
          toolUses: [],
        },
      ],
    };
  });

  on("prompt.compose", async ($, e, next) => {
    const composed = await next(e);
    await loadGuide($);
    if (guide === null || guide === "") return composed;
    return {
      sections: [
        ...composed.sections,
        { id: "program-mod:role-guide", text: guide, scope: "session" },
      ],
    };
  });
}
