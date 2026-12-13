import type { EventOf, ProgramEvent, TranscriptRef } from "./events.ts";
import type { AgentId, AgentState } from "./types.ts";

/** One of the program lead's messages to the owner. */
export interface LeadReply {
  id: string;
  text: string;
  /** When the lead wrote it: by its session's clock for text read from its transcript. */
  at: string;
  /** How it came: text the lead's model wrote in its session, or a message it sent with the `send` tool. */
  how: "session" | "send";
}

/** What the lead has made of one of the owner's messages, as the record shows it. */
export interface RepliesTo {
  /** The owner's message. */
  message: string;
  /** When the lead's model first responded with the message in its context; null until it has. */
  seen: string | null;
  /** Whether the turn that took the message in has ended: the lead has taken it in and is idle since. */
  done: boolean;
  /** What the lead has said to the owner since taking it in, oldest first. */
  replies: LeadReply[];
}

function isLead(
  leads: ReadonlySet<AgentId>,
  e: ProgramEvent,
): e is EventOf<"message.sent"> {
  return (
    e.type === "message.sent" &&
    leads.has(e.actor) &&
    e.data.to.includes("owner")
  );
}

function reply(e: EventOf<"message.sent">): LeadReply {
  return {
    id: e.data.id,
    text: e.data.text,
    at: e.data.sentAt ?? e.data.inSession?.ts ?? e.ts,
    how: e.data.inSession ? "session" : "send",
  };
}

/**
 * Matches the program lead's replies to one of the owner's messages, through
 * the record: `events` are the log from the message's own event on, and
 * `leads` the program's leads, by id.
 *
 * The message is matched to the first response the lead's model made with it
 * in its context (`inbox.seen`, read from the lead's transcript). Its replies
 * are what the lead said to the owner from that response on: its text in its
 * session (`saidInSession`), and anything it sent the owner with `send`. What
 * it said before then answered something else. The turn is done once the lead
 * has taken the message in and gone idle since it was sent: a message that
 * entered a running turn is answered in that turn, and one sent to an idle
 * lead starts a turn of its own.
 *
 * `seen` can be recorded after the response it names, when the program-mod's
 * acknowledgement trails the model, so replies are chosen by the response's
 * time in the session, not by their order in the log.
 */
export function repliesTo(
  events: readonly ProgramEvent[],
  message: string,
  leads: ReadonlySet<AgentId>,
): RepliesTo | null {
  const sent = events.find(
    (e): e is EventOf<"message.sent"> =>
      e.type === "message.sent" && e.actor === "owner" && e.data.id === message,
  );
  if (!sent) return null;
  let seen: TranscriptRef | null = null;
  let state: AgentState | null = null;
  for (const e of events) {
    if (e.seq <= sent.seq) continue;
    if (!seen && e.type === "inbox.seen" && e.data.items.includes(message))
      seen = e.data.inSession;
    if (e.type === "agent.state" && leads.has(e.data.id)) state = e.data.state;
  }
  const replies = seen
    ? events
        .filter(
          (e): e is EventOf<"message.sent"> =>
            e.seq > sent.seq && isLead(leads, e),
        )
        .map(reply)
        .filter((r) => r.at >= seen.ts)
    : [];
  return {
    message,
    seen: seen?.ts ?? null,
    done: !!seen && state === "idle",
    replies,
  };
}

/**
 * The lead's messages to the owner after the event `after` (a seq), or its
 * last `last` when there is no such point: what the owner hasn't read, asked
 * for or not.
 */
export function leadMessages(
  events: readonly ProgramEvent[],
  leads: ReadonlySet<AgentId>,
  after: number | null,
  last = 10,
): LeadReply[] {
  const all = events
    .filter(
      (e): e is EventOf<"message.sent"> =>
        isLead(leads, e) && (after === null || e.seq > after),
    )
    .map(reply);
  return after === null ? all.slice(-last) : all;
}
