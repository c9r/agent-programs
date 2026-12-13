import type { ComponentChildren } from "preact";
import { LIVE, programLead } from "@ap/shared";
import {
  Badge,
  Card,
  Meter,
  NavList,
  Sidebar as Frame,
  SidebarFoot,
  SidebarNote,
  SidebarSection,
  Stack,
  StatusDot,
  Time,
  type IconName,
} from "../design/index.ts";
import { money, readyForOwner, type View } from "../lib/program.ts";
import { Provide } from "./bits.tsx";

/** The views the navigation names, each with its path. */
export type Place =
  | "home"
  | "org"
  | "repo"
  | "messages"
  | "lead"
  | "settings"
  | "library";
export const PATHS: Record<Exclude<Place, "settings" | "library">, string> = {
  home: "/",
  org: "/org",
  repo: "/repo",
  messages: "/messages",
  lead: "/lead",
};

const SHOWN_READY = 3;

/** Something ready for the owner, as a card raised on the sidebar: its kind in clay over a line of it. */
function Ready({
  href,
  kind,
  children,
}: {
  href: string;
  kind: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <Card href={href} tone="chrome" size="sm">
      <Stack gap="0-5">
        <span class="t-kind">{kind}</span>
        <span class="t-small t-truncate">{children}</span>
      </Stack>
    </Card>
  );
}

/**
 * The chrome, rendered with the page: the program's name and its lead's state,
 * the views, what is ready for the owner, the spend, and the owner's own
 * control (`account`, an island). Narrower than a desk, it is a bar over the
 * page with the rest a tap away, in a drawer the menu button opens.
 */
export function Sidebar({
  v,
  place,
  account,
}: {
  v: View;
  place: Place;
  account?: ComponentChildren;
}) {
  const s = v.state;
  const out = v.access !== "owner";
  const lead = programLead(s);
  const agents = Object.values(s.agents);
  const { proposed, fresh } = readyForOwner(s);
  const live = agents.filter((a) => LIVE.has(a.state)).length;
  const spent = agents.reduce((t, a) => t + a.spent, 0);
  const budget = s.settings?.budget ?? 0;
  const nav: Array<{
    key: keyof typeof PATHS;
    label: string;
    icon: IconName;
    count?: number | undefined;
    countLabel?: string;
    accent?: boolean;
  }> = [
    { key: "home", label: "Home", icon: "home" },
    {
      key: "org",
      label: "Org chart",
      icon: "org",
      count: live || undefined,
      countLabel: `${live} live`,
    },
    { key: "repo", label: "Repository", icon: "branch" },
    {
      key: "messages",
      label: "Messages",
      icon: "messages",
      count: s.messages.length || undefined,
      countLabel: `${s.messages.length} messages`,
    },
    {
      key: "lead",
      label: "Program lead",
      icon: "lead",
      count: fresh.length || undefined,
      countLabel: `${fresh.length} new`,
      accent: true,
    },
  ];
  const status = out ? (
    <span>Not signed in</span>
  ) : (
    <>
      {/* The live script marks the page while its stream is down. */}
      <span class="sidebar__reconnecting t-danger">Reconnecting…</span>
      <span class="sidebar__state">
        {lead ? (
          <>
            <StatusDot state={lead.state} />
            <span class="t-truncate">
              {lead.name} · {lead.state}
            </span>
          </>
        ) : (
          <span>No program lead yet</span>
        )}
      </span>
    </>
  );
  return (
    <Provide v={v}>
      <Frame
        name={out ? "Program" : (s.settings?.name ?? "Program")}
        status={status}
        alert={fresh.length + proposed.length > 0}
      >
        <NavList
          label="Views"
          items={nav.map((n) => ({
            href: PATHS[n.key],
            label: n.label,
            icon: n.icon,
            current: place === n.key,
            end:
              n.count === undefined ? undefined : n.accent === true ? (
                <Badge tone="accent" count title={n.countLabel}>
                  {n.count}
                </Badge>
              ) : (
                <span title={n.countLabel}>{n.count}</span>
              ),
          }))}
        />

        {!out && (
          <SidebarSection id="ready-for-you" title="Ready for you">
            {proposed.map((p) => (
              <Ready href="/" kind="Project proposed">
                {p.name} · {money(p.budget)}
              </Ready>
            ))}
            {fresh.slice(-SHOWN_READY).map((m) => (
              <Ready
                href="/lead"
                kind={
                  <>
                    From {m.from} · <Time ts={m.ts} />
                  </>
                }
              >
                {m.text.split("\n")[0]}
              </Ready>
            ))}
            {fresh.length > SHOWN_READY && (
              <SidebarNote href="/lead">
                {fresh.length - SHOWN_READY} earlier in the chat
              </SidebarNote>
            )}
            {!proposed.length && !fresh.length && (
              <SidebarNote>Nothing right now.</SidebarNote>
            )}
          </SidebarSection>
        )}

        <SidebarFoot account={account}>
          {!out && (
            <Meter
              label="Spent"
              value={
                <>
                  {money(spent)} <span class="t-meta">of {money(budget)}</span>
                </>
              }
              spent={spent}
              given={budget}
            />
          )}
        </SidebarFoot>
      </Frame>
    </Provide>
  );
}
