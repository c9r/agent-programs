import type { ComponentChildren } from "preact";
import { LIVE, programLead } from "@ap/shared";
import {
  Button,
  Columns,
  Link,
  NavList,
  Page,
  Setting,
  SettingsGroup,
  Stack,
  Time,
  ViewBar,
} from "../design/index.ts";
import type { View } from "../lib/program.ts";
import { AgentLink, Provide } from "./bits.tsx";
import { nonEmpty } from "../design/filled.ts";

export type Section = "appearance" | "program" | "session";
const SECTIONS: Array<{ key: Section; label: string }> = [
  { key: "appearance", label: "Appearance" },
  { key: "program", label: "Program" },
  { key: "session", label: "Sign-in and sessions" },
];

export function sectionOf(asked: string | undefined): Section {
  return asked === "program" || asked === "session" ? asked : "appearance";
}

/**
 * The owner's Settings: how this browser shows the UI, the limits the daemon
 * holds the program to, and how the owner is signed in and where else the
 * program lead can be reached. Each section is an address,
 * /settings/<section>, its body set where `children` goes.
 */
export function Settings({
  current,
  children,
}: {
  current: Section;
  children?: ComponentChildren;
}) {
  return (
    <>
      <ViewBar title="Settings" width="wide" />
      <Page wide>
        <Columns split="nav">
          <NavList
            label="Settings"
            items={SECTIONS.map((x) => ({
              href: `/settings/${x.key}`,
              label: x.label,
              current: x.key === current,
            }))}
          />
          <div class="measure measure--form">{children}</div>
        </Columns>
      </Page>
    </>
  );
}

/**
 * The limits section: what they are on, when they were last set, then the
 * form and the way to stop everything, both islands, in `form` and `stop`.
 */
export function ProgramSettings({
  v,
  form,
  stop,
}: {
  v: View;
  form?: ComponentChildren;
  stop?: ComponentChildren;
}) {
  const s = v.state;
  const limits = s.settings;
  const changed = [...v.events]
    .reverse()
    .find((e) => e.type === "settings.changed" || e.type === "program.created");
  return (
    <Provide v={v}>
      <Stack as="section" gap="3" aria-labelledby="settings-program">
        <h2 id="settings-program">Program</h2>
        {!limits ? (
          <p class="t-secondary">
            There is no program yet, so there are no limits to show.
          </p>
        ) : (
          <>
            <p class="t-secondary measure">
              The hard limits the daemon enforces on{" "}
              <span class="t-strong">{limits.name}</span>. Everything inside
              them is the agents' judgment.
              {changed && (
                <>
                  {" "}
                  Last set <Time ts={changed.ts} format="clock" /> by the owner.
                </>
              )}
            </p>
            {form}
            <SettingsGroup apart>{stop}</SettingsGroup>
          </>
        )}
      </Stack>
    </Provide>
  );
}

/** What the limits form shows beside each limit: where the program stands against it. */
export function standing(v: View) {
  const agents = Object.values(v.state.agents);
  const live = agents.filter((a) => LIVE.has(a.state));
  return {
    spent: agents.reduce((t, a) => t + a.spent, 0),
    deepest: agents.reduce(
      (m, a) => (LIVE.has(a.state) ? Math.max(m, a.depth) : m),
      -1,
    ),
    liveLocal: live.filter((a) => a.backend !== "cloud").length,
    liveCloud: live.filter((a) => a.backend === "cloud").length,
    live: live.length,
  };
}

export function SessionSettings({ v }: { v: View }) {
  return (
    <Provide v={v}>
      <Session v={v} />
    </Provide>
  );
}

function Session({ v }: { v: View }) {
  const s = v.state;
  const lead = programLead(s);
  const cloud = Object.values(s.agents).filter(
    (a) => a.backend === "cloud" && nonEmpty(a.url),
  );
  const external = (href: string, text: string) => (
    <Link external href={href}>
      {text}
    </Link>
  );
  return (
    <Stack as="section" gap="3" aria-labelledby="settings-session">
      <h2 id="settings-session">Sign-in and sessions</h2>
      <SettingsGroup>
        {v.access === "owner" && (
          <>
            <Setting
              name="This browser"
              hint={
                <>
                  You signed in with <code>pnpm ui</code>, or a login link the
                  daemon printed, which put the owner token in this browser.
                </>
              }
            >
              <span>Signed in as the program's owner.</span>
            </Setting>
            <Setting
              name="How long it lasts"
              hint="This browser keeps the owner token for this address only, and its service worker sends it with each request, page loads included."
            >
              <span>
                Until you sign out here, across daemon restarts. Deleting{" "}
                <code>owner-token</code> in the program’s folder signs every
                browser out: the next start makes a new one.
              </span>
            </Setting>
            <Setting
              name="Another browser"
              hint="Any browser on this machine can be signed in at once."
            >
              <span>
                Run <code>pnpm ui --print</code> and open the address it prints
                there.
              </span>
            </Setting>
            <Setting
              name="Signing out"
              hint="Forgets the token in this browser. The daemon's other browsers stay signed in."
            >
              <Button data-sign-out="">Sign out of this browser</Button>
            </Setting>
          </>
        )}
        {v.access !== "owner" && (
          <Setting
            name="This browser"
            hint="A browser stays signed in, across daemon restarts, until you sign it out."
          >
            <span>
              Not signed in. On this machine, run <code>pnpm ui</code> in
              agent-programs: it opens this UI signed in.
            </span>
          </Setting>
        )}
        {v.access === "owner" && (
          <Setting
            name="Remote Control"
            hint="The program lead runs as a Claude Code session with Remote Control on, so you can also talk to it at claude.ai, outside this UI. Its link stays the same when the platform restarts, so you can keep it on your phone."
          >
            {!lead ? (
              <span class="t-secondary">No program lead yet.</span>
            ) : nonEmpty(lead.url) ? (
              <span>
                <AgentLink name={lead.name} />
                's session: {external(lead.url, "open it at claude.ai")}
                {!LIVE.has(lead.state) && (
                  <span class="t-meta"> · {lead.state}</span>
                )}
              </span>
            ) : (
              <span class="t-secondary">
                Its link appears when its session starts.
              </span>
            )}
          </Setting>
        )}
        {cloud.length > 0 && (
          <Setting
            name="Cloud sessions"
            hint="Agents running in Claude Code cloud sessions, whose transcripts live at claude.ai."
          >
            <Stack as="ul" gap="1" role="list">
              {cloud.map((a) => (
                <li>
                  <AgentLink name={a.name} /> {external(a.url!, "open")}
                  {!LIVE.has(a.state) && (
                    <span class="t-meta"> · {a.state}</span>
                  )}
                </li>
              ))}
            </Stack>
          </Setting>
        )}
      </SettingsGroup>
    </Stack>
  );
}
