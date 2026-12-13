import { Fragment } from "preact";
import { useContext } from "preact/hooks";
import { agentByName, type Message } from "@ap/shared";
import {
  ClockContext,
  Cluster,
  Empty,
  Entry,
  Expandable,
  Icon,
  LinkButton,
  List,
  ListDay,
  ListFoot,
  ListRow,
  Page,
  RichText,
  Search,
  SegmentedLinks,
  Select,
  Time,
  ViewBar,
  dayLabel,
} from "../design/index.ts";
import { hueOf } from "../lib/hue.ts";
import type { View } from "../lib/program.ts";
import { AgentLink, Names, Provide } from "./bits.tsx";
import { nonEmpty } from "../design/filled.ts";

type Dir = "up" | "down" | "across";
const LABEL: Record<Dir, string> = { up: "Up", down: "Down", across: "Across" };
export const PAGE = 100;

/** What the messages view shows, all of it in its address. */
export interface MessageQuery {
  /** One agent's messages, or the owner's: /messages/<agent>. */
  who?: string | undefined;
  /** Text to search for: ?q=. */
  q: string;
  /** One direction in the org chart: ?dir=. */
  dir: "all" | Dir;
  /** How many of the newest to show: ?shown=. */
  shown: number;
}

/** The address of the messages view for a query. */
export function messagesHref(m: MessageQuery): string {
  const q = new URLSearchParams();
  if (m.q.trim()) q.set("q", m.q.trim());
  if (m.dir !== "all") q.set("dir", m.dir);
  if (m.shown > PAGE) q.set("shown", String(m.shown));
  const path = nonEmpty(m.who)
    ? `/messages/${encodeURIComponent(m.who)}`
    : "/messages";
  return q.size ? `${path}?${q}` : path;
}

/**
 * Every message the platform carried, newest first under day headings, since
 * the owner comes here to find out why something happened: search the text,
 * narrow to one agent's messages or to one direction in the org chart, and
 * read on in pages. Each of those is part of the address, so the server
 * renders the page for it, and a search typed here updates the page in place.
 */
export function Messages({ v, query }: { v: View; query: MessageQuery }) {
  return (
    <Provide v={v}>
      <MessagesBody v={v} query={query} />
    </Provide>
  );
}

function MessagesBody({ v, query }: { v: View; query: MessageQuery }) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const who =
    nonEmpty(query.who) && (query.who === "owner" || agentByName(s, query.who))
      ? query.who
      : undefined;
  const names = [...new Set(s.messages.flatMap((m) => [m.from, ...m.to]))].sort(
    (a, b) => (a === "owner" ? -1 : b === "owner" ? 1 : a.localeCompare(b)),
  );
  const q = query.q.trim().toLowerCase();
  const mine = nonEmpty(who)
    ? s.messages.filter((m) => m.from === who || m.to.includes(who))
    : s.messages;
  const matching = mine.filter(
    (m) =>
      (query.dir === "all" || m.direction === query.dir) &&
      (!q || m.text.toLowerCase().includes(q)),
  );
  const rows = [...matching].reverse();
  const page = rows.slice(0, query.shown);
  const count = (d: Dir) => mine.filter((m) => m.direction === d).length;
  const here = { ...query, who };

  return (
    <>
      <ViewBar title="Messages" fill>
        <form
          class="messages-bar"
          method="get"
          action={messagesHref({ ...here, q: "", dir: "all", shown: PAGE })}
          data-messages-search
        >
          <Search
            size="sm"
            name="q"
            placeholder="Search"
            value={query.q}
            label="Search the messages"
          />
          {query.dir !== "all" && (
            <input type="hidden" name="dir" value={query.dir} />
          )}
          <Select
            size="sm"
            class="messages-bar__who"
            aria-label="Whose messages"
            data-messages-who
          >
            <option
              value={messagesHref({ ...here, who: undefined, shown: PAGE })}
              selected={!nonEmpty(who)}
            >
              Everyone
            </option>
            {names.map((n) => (
              <option
                value={messagesHref({ ...here, who: n, shown: PAGE })}
                selected={n === who}
              >
                {n}
              </option>
            ))}
          </Select>
          <SegmentedLinks
            size="sm"
            label="Direction"
            value={query.dir}
            href={(d) => messagesHref({ ...here, dir: d, shown: PAGE })}
            items={[
              { key: "all", label: "All", count: mine.length },
              ...(["up", "down", "across"] as const).map((d) => ({
                key: d,
                label: (
                  <>
                    <Icon name={d} size="sm" />
                    {LABEL[d]}
                  </>
                ),
                count: count(d),
                disabled: !count(d),
              })),
            ]}
          />
        </form>
      </ViewBar>
      <Page>
        {q && (
          <p class="messages-found t-meta" role="status">
            {rows.length
              ? `${rows.length} ${rows.length === 1 ? "message" : "messages"} with “${query.q.trim()}”`
              : `No message has “${query.q.trim()}”.`}
          </p>
        )}
        {page.length ? (
          <>
            <List
              density="loose"
              ordered
              label="Messages, newest first"
              found={q || undefined}
            >
              {page.map((m, i) => {
                const day = new Date(m.ts).toDateString();
                const head =
                  i === 0 || new Date(page[i - 1]!.ts).toDateString() !== day;
                return (
                  <Fragment key={m.id}>
                    {head && <ListDay>{dayLabel(m.ts, clock)}</ListDay>}
                    <MessageRow v={v} m={m} />
                  </Fragment>
                );
              })}
            </List>
            {rows.length > query.shown && (
              <ListFoot>
                <LinkButton
                  href={messagesHref({ ...here, shown: query.shown + PAGE })}
                >
                  Show {Math.min(PAGE, rows.length - query.shown)} older
                </LinkButton>
                <span class="t-meta">
                  {query.shown} of {rows.length}
                </span>
              </ListFoot>
            )}
          </>
        ) : (
          !q && (
            <Empty>
              {s.messages.length
                ? "No messages go this way."
                : "No messages yet."}
            </Empty>
          )
        )}
      </Page>
    </>
  );
}

function MessageRow({ v, m }: { v: View; m: Message }) {
  const s = v.state;
  const from = m.from === "owner" ? undefined : agentByName(s, m.from);
  const dir = m.direction;
  return (
    <ListRow
      arrives
      id={`m-${m.id}`}
      hue={hueOf(s, from?.project)}
      owner={m.from === "owner" || m.to.includes("owner")}
    >
      <Entry
        time={<Time ts={m.ts} format="time" />}
        body={
          <Expandable lines={8}>
            <RichText class="t-talk measure" text={m.text} />
          </Expandable>
        }
      >
        <Cluster gap="1-5" align="center" wrap>
          <AgentLink name={m.from} />
          <span class="t-tertiary" title={`${LABEL[dir]} the org chart`}>
            <Icon name={dir} size="sm" label={LABEL[dir]} />
          </span>
          <span>
            <Names names={m.to} />
            {nonEmpty(m.via) && <span class="t-meta"> · via {m.via}</span>}
          </span>
        </Cluster>
      </Entry>
    </ListRow>
  );
}
