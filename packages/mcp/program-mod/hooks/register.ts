// The program-mod: the platform's half inside every agent's session, local or
// cloud.
//
// It pulls the agent's messages and goals from the `program` MCP server through
// the session's own connection and puts them into the session, adds the agent's
// role guide to its system prompt, and meters every model request. The server
// identifies the agent from that connection, so the mod holds no credential.
//
// The mod can start more than once in one session (E14), and the inbox clears
// as it is read, so each item reaches the session once whichever copy pulls it.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Api = any;

interface Item {
  kind: 'message' | 'goal';
  id: string;
  from: string;
  text?: string;
  condition?: string;
  asUser?: boolean;
  /** Set on a goal being retried, which was announced already. */
  retry?: boolean;
}

const POLL_MS = 3000;
const SERVER = 'program';
const HIDDEN = ['inbox', 'guide', 'meter'].map((t) => `mcp__${SERVER}__${t}`);

let polling = false;
let busy = false;
/** Goals wait for the session's first turn, so the brief arrives before the goal. */
let begun = false;
/** The program says this agent's budget is spent: answer without calling the model. */
let exhausted = false;
let guide: string | null = null;
/** Items the session refused or dropped, to retry when a turn ends. */
const pending: Item[] = [];
/** Messages submitted that haven't entered the session yet. */
let inFlight = 0;

function decode(result: any): any {
  const text = result?.content?.[0]?.text;
  return typeof text === 'string' ? JSON.parse(text) : null;
}

async function call($: Api, tool: string, args: Record<string, unknown> = {}): Promise<any> {
  return decode(await $.mcp.call(SERVER, tool, args));
}

function framed(item: Item): string {
  return `Message from ${item.from}:\n\n${item.text ?? ''}`;
}

/**
 * Puts one item into the session. A message enters the running turn, or starts
 * one. A goal is announced the same way, so an agent mid-turn knows it at once,
 * and is set with /goal, which Claude Code runs when the turn ends.
 */
async function deliver($: Api, item: Item): Promise<void> {
  if (item.kind === 'goal') {
    if (!item.retry) void $.prompt.submit({ text: `Message from ${item.from}:\n\nYour goal is now: ${item.condition}`, wait: false });
    try {
      await $.command.run({ command: 'goal', args: item.condition ?? '' });
    } catch (err) {
      const why = String((err as Error)?.message ?? err);
      if (/stopped and nobody has sent input|removed from the queue/.test(why)) pending.push({ ...item, retry: true });
      else $.ui.log(`goal not set: ${why}`);
    }
    return;
  }
  // The owner's words read bare, as typed; an agent's are framed as a message
  // from it. Either enters the running turn.
  const args = item.asUser ? { text: item.text ?? '', asUser: true, wait: false } : { text: framed(item), wait: false };
  let why = '';
  inFlight++;
  try {
    why = (await $.prompt.submit(args))?.drop ?? '';
  } catch (err) {
    why = String((err as Error)?.message ?? err);
  } finally {
    inFlight--;
  }
  // Tell the platform it entered, so a wait no longer has to step aside for it.
  if (!why) void meter($, { entered: [item.id] });
  if (/stopped and nobody has sent input|removed from the queue/.test(why)) pending.push(item);
}

async function poll($: Api): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const reply = await call($, 'inbox');
    if (!reply) return;
    exhausted = Boolean(reply.exhausted);
    for (const item of reply.items as Item[]) {
      if (item.kind === 'goal' && !begun) pending.push(item);
      else void deliver($, item);
    }
  } catch {
    // The server is unreachable for now; the next poll tries again.
  } finally {
    busy = false;
  }
}

function flush($: Api): void {
  if (!begun) return;
  for (const item of pending.splice(0)) void deliver($, item);
}

async function meter($: Api, report: Record<string, unknown>): Promise<void> {
  try {
    await call($, 'meter', report);
  } catch {
    // Metering is best effort; the plan's usage windows still bound the
    // session.
  }
}

async function loadGuide($: Api): Promise<void> {
  if (guide !== null) return;
  try {
    const result = await $.mcp.call(SERVER, 'guide', {});
    const text = result?.content?.[0]?.text;
    if (typeof text === 'string' && !result.isError) guide = text;
  } catch {
    // Not connected yet; prompt.compose asks again.
  }
}

export function register(on: any): void {
  on('session.start', async ($: Api, e: any, next: any) => {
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

  on('turn.start', async ($: Api, e: any, next: any) => {
    if (e.agentId === undefined) {
      begun = true;
      void meter($, { state: 'working' });
    }
    return next(e);
  });

  on('turn.complete', async ($: Api, e: any, next: any) => {
    if (e.agentId === undefined) {
      void meter($, { state: 'idle' });
      flush($);
    }
    return next(e);
  });

  on('turn.step', async function* ($: Api, e: any, next: any) {
    if (exhausted) {
      // Answer in the model's place: the budget is spent, and the platform
      // stops the session.
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null };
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
          ...(u.ephemeral_5m_input_tokens !== undefined ? { ephemeral_5m_input_tokens: u.ephemeral_5m_input_tokens } : {}),
          ...(u.ephemeral_1h_input_tokens !== undefined ? { ephemeral_1h_input_tokens: u.ephemeral_1h_input_tokens } : {}),
        },
      });
    }
    return result;
  });

  // A message the mod has submitted enters after the running tool call. If
  // Claude calls wait meanwhile, that wait must not block, or the message would
  // wait behind it.
  on('tool.call', { tool: `mcp__${SERVER}__wait` }, async ($: Api, e: any, next: any) => {
    // A tool call's arguments sit beside `tool` on the event.
    if (inFlight > 0) return next({ ...e, seconds: 0 });
    return next(e);
  });

  // The mod's own tools are for the mod, not for Claude.
  on('tool.offer', { tool: HIDDEN }, async () => ({ isOffered: false }));

  on('prompt.compose', async ($: Api, e: any, next: any) => {
    const composed = await next(e);
    await loadGuide($);
    if (!guide) return composed;
    return { sections: [...composed.sections, { id: 'program-mod:role-guide', text: guide, scope: 'session' }] };
  });
}
