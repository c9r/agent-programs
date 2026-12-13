import type { ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import { programLead } from "@ap/shared";
import {
  ClockContext,
  Cluster,
  ComposerNote,
  Conversation,
  IconButton,
  LinkButton,
  RichText,
  StatusDot,
  TurnBubble,
  TurnEvent,
  TurnStatus,
  TurnText,
  TurnTime,
  ViewBar,
  formatTime,
} from "../design/index.ts";
import type { View } from "../lib/program.ts";
import { ModelBadge, Provide } from "./bits.tsx";
import { nonEmpty } from "../design/filled.ts";

type Event = View["events"][number];
type Of<T extends Event["type"]> = Extract<Event, { type: T }>;

type Turn = {
  ts: string;
  kind: "brief" | "owner" | "lead" | "goal";
  text: string;
  via?: string;
};

/** A pause long enough that the conversation marks the time it resumed. */
const GAP_MS = 20 * 60_000;

/**
 * The conversation the owner has with the program lead, set as chat apps set
 * one: the brief that started it and what the owner said, in bubbles on the
 * right; what the lead sent the owner, as text on the page; the goals the
 * owner set, as marked events between them. Times stay quiet: one where the
 * conversation resumed after a pause, and each turn's own on hover. The
 * composer, an island, is set where `composer` goes; with no lead, a note
 * stands in its place.
 */
export function Chat({
  v,
  composer,
}: {
  v: View;
  composer?: ComponentChildren;
}) {
  return (
    <Provide v={v}>
      <ChatBody v={v} composer={composer} />
    </Provide>
  );
}

function ChatBody({ v, composer }: { v: View; composer?: ComponentChildren }) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const lead = programLead(s);
  const opening = v.events.find(
    (e): e is Of<"agent.spawned"> =>
      e.type === "agent.spawned" &&
      e.actor === "owner" &&
      lead !== undefined &&
      e.data.agent.id === lead.id,
  );
  const turns: Turn[] = !lead
    ? []
    : [
        ...(opening !== undefined
          ? [
              {
                ts: opening.ts,
                kind: "brief" as const,
                text: opening.data.agent.brief,
              },
            ]
          : []),
        ...s.messages
          .filter(
            (m) =>
              (m.from === "owner" && m.to.includes(lead.name)) ||
              (m.from === lead.name && m.to.includes("owner")),
          )
          .map((m) => ({
            ts: m.ts,
            kind: m.from === "owner" ? ("owner" as const) : ("lead" as const),
            text: m.text,
            ...(m.via !== undefined && m.via !== "" ? { via: m.via } : {}),
          })),
        ...v.events
          .filter(
            (e): e is Of<"goal.set"> =>
              e.type === "goal.set" &&
              e.actor === "owner" &&
              e.data.id === lead.id,
          )
          .map((e) => ({
            ts: e.ts,
            kind: "goal" as const,
            text: e.data.condition,
          })),
      ].sort((a, b) => a.ts.localeCompare(b.ts));
  const full = (ts: string) =>
    new Date(ts).toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "medium",
    });

  return (
    <div class="chat">
      <ViewBar
        width="wide"
        title="Program lead"
        context={
          lead && (
            <Cluster inline gap="2">
              <StatusDot state={lead.state} />
              {lead.name} · {lead.state}
              <ModelBadge model={lead.model} />
            </Cluster>
          )
        }
      >
        {nonEmpty(lead?.url) && (
          <LinkButton href={lead.url} size="sm" variant="ghost" external>
            Open in Remote Control
          </LinkButton>
        )}
      </ViewBar>

      <div class="chat__scroll" data-scroll-end>
        <Conversation variant="page" label="Conversation" class="chat__column">
          {turns.map((t, i) => {
            const prev = turns[i - 1];
            const gap =
              t.kind !== "goal" &&
              (!prev ||
                Date.parse(t.ts) - Date.parse(prev.ts) > GAP_MS ||
                new Date(prev.ts).toDateString() !==
                  new Date(t.ts).toDateString());
            const at = {
              id: `turn-${t.kind}-${Date.parse(t.ts)}`,
              title: full(t.ts),
            };
            return (
              <>
                {gap && <TurnTime>{formatTime(t.ts, clock, "clock")}</TurnTime>}
                {t.kind === "goal" ? (
                  <TurnEvent
                    {...at}
                    icon="goal"
                    marker={
                      <>You set its goal · {formatTime(t.ts, clock, "clock")}</>
                    }
                  >
                    {t.text}
                  </TurnEvent>
                ) : t.kind === "lead" ? (
                  <TurnText {...at}>
                    <RichText class="t-chat" text={t.text} />
                  </TurnText>
                ) : (
                  <TurnBubble
                    {...at}
                    note={nonEmpty(t.via) && <>Via {t.via}</>}
                  >
                    {t.kind === "brief" && <p class="t-label">Brief</p>}
                    <RichText class="t-chat" text={t.text} />
                  </TurnBubble>
                )}
              </>
            );
          })}
          {lead?.state === "working" && (
            <TurnStatus>
              <StatusDot state="working" />
              <span class="t-small shimmer">{lead.name} is working</span>
            </TurnStatus>
          )}
          {lead && !turns.length && <li class="t-meta">Nothing said yet.</li>}
        </Conversation>

        <footer class="chat__foot">
          <div class="chat__column">
            <IconButton
              class="chat__latest"
              variant="float"
              icon="down"
              label="Latest"
            />
            {lead ? (
              composer
            ) : (
              <ComposerNote icon="lead" title="No program lead yet">
                Start it from Home; then you can talk to it here.
              </ComposerNote>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
