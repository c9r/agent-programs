import type { ComponentChildren } from "preact";
import type { AgentState } from "@ap/shared";
import {
  AccountLabel,
  Actions,
  AgentRow,
  Badge,
  Button,
  Callout,
  Card,
  CardBar,
  CardBody,
  CardScroll,
  ChoiceCards,
  ClockContext,
  Cluster,
  CodeBlock,
  Columns,
  Composer,
  ComposerNote,
  Conversation,
  DialogPanel,
  Disclosure,
  Doing,
  Empty,
  Entry,
  Expandable,
  Field,
  Figure,
  Figures,
  INK,
  Icon,
  Miniature,
  IconButton,
  InlineText,
  Lane,
  Link,
  LinkButton,
  List,
  ListDay,
  ListFoot,
  ListRow,
  Mark,
  MenuPanel,
  Meter,
  Name,
  NavList,
  Page,
  PartHead,
  Rail,
  RailItem,
  RichText,
  Search,
  SectionHead,
  Segmented,
  SegmentedLinks,
  Select,
  Setting,
  SettingsGroup,
  Sha,
  Split,
  Stack,
  StatusDot,
  Swatch,
  Tabs,
  TextArea,
  TextInput,
  Time,
  TurnBubble,
  TurnEvent,
  TurnMore,
  TurnStatus,
  TurnText,
  TurnTime,
  TurnTool,
  ViewBar,
  type Hue,
  type IconName,
} from "./index.ts";
import { nonEmpty } from "./filled.ts";

/*
 * The library: every component of the design system in every state it has,
 * in light and dark side by side. It is for the owner and for agents working
 * on the UI, and it is the review surface: a change to a component shows
 * here first, in both schemes, beside every other component. It is drawn
 * from the system alone, with made-up data, so it needs no program and runs
 * wherever the UI does.
 *
 * Hover, pressing and keyboard focus can't be held still on a page, so a
 * component that has them takes `data-demo` to show one.
 */

const BLUE: Hue = { hue: 245, chroma: 1 };
const GREEN: Hue = { hue: 150, chroma: 1 };
const VIOLET: Hue = { hue: 315, chroma: 1 };

/** A part of the library: its name, what the part is for, and its specimens. */
function Part({
  id,
  title,
  about,
  children,
}: {
  id: string;
  title: string;
  about: string;
  children: ComponentChildren;
}) {
  return (
    <section class="lib__part" aria-labelledby={`lib-${id}`} id={id}>
      <SectionHead id={`lib-${id}`} title={title} aside={about} />
      <Stack gap="6">{children}</Stack>
    </section>
  );
}

/**
 * One specimen in both schemes: the same render twice, once under each
 * color scheme, so every token resolves as it would on a page in that scheme.
 */
function Specimen({
  title,
  note,
  wide,
  show,
}: {
  title?: string;
  note?: string;
  wide?: boolean;
  show: () => ComponentChildren;
}) {
  return (
    <div class="lib__specimen">
      {(nonEmpty(title) || nonEmpty(note)) && (
        <p class="lib__caption">
          {nonEmpty(title) && <span class="t-strong">{title}</span>}
          {nonEmpty(title) && nonEmpty(note) && " · "}
          {nonEmpty(note) && <span class="t-tertiary">{note}</span>}
        </p>
      )}
      <div class={wide === true ? "lib__pair lib__pair--wide" : "lib__pair"}>
        <div class="lib__pane lib__pane--light">
          <span class="lib__scheme">Light</span>
          {show()}
        </div>
        <div class="lib__pane lib__pane--dark">
          <span class="lib__scheme">Dark</span>
          {show()}
        </div>
      </div>
    </div>
  );
}

/** A state of a component, named under it. */
function State({
  name,
  children,
}: {
  name: string;
  children: ComponentChildren;
}) {
  return (
    <div class="lib__state">
      {children}
      <span class="lib__state-name">{name}</span>
    </div>
  );
}

/** Specimens in a row that wraps. */
function Row({ children }: { children: ComponentChildren }) {
  return <div class="lib__row">{children}</div>;
}

function Swatches({ tokens }: { tokens: string[] }) {
  return (
    <div class="lib__swatches">
      {tokens.map((t) => (
        <div class="lib__swatch">
          <span class="lib__chip" style={{ background: `var(${t})` }} />
          <code class="t-meta">{t.replace(/^--color-/, "")}</code>
        </div>
      ))}
    </div>
  );
}

const PARTS = [
  ["color", "Color"],
  ["type", "Type"],
  ["space", "Space, shape, elevation"],
  ["layout", "Layout"],
  ["button", "Buttons"],
  ["icon", "Icons"],
  ["name", "Names and links"],
  ["badge", "Badges"],
  ["mark", "Marks"],
  ["card", "Cards"],
  ["list", "Lists"],
  ["tabs", "Tabs"],
  ["segmented", "Segmented"],
  ["menu", "Menus"],
  ["nav", "Navigation"],
  ["field", "Fields"],
  ["setting", "Settings"],
  ["choice", "Choice cards"],
  ["dialog", "Dialog"],
  ["composer", "Composer"],
  ["callout", "Callouts"],
  ["meter", "Meters and figures"],
  ["text", "Text"],
  ["conversation", "Conversation"],
  ["rail", "Rail"],
  ["agent", "Agents"],
  ["viewbar", "View bar"],
] as const;

const ICONS: IconName[] = [
  "home",
  "org",
  "branch",
  "messages",
  "lead",
  "settings",
  "library",
  "person",
  "key",
  "chat",
  "search",
  "menu",
  "close",
  "check",
  "chevronRight",
  "chevronUpDown",
  "external",
  "up",
  "down",
  "across",
  "info",
  "alert",
  "landed",
  "goal",
  "stop",
  "system",
  "light",
  "dark",
];

const STATES: AgentState[] = [
  "working",
  "starting",
  "idle",
  "stopped",
  "retired",
  "failed",
];

const SAMPLE = `The pull request pages now render on the server.

- \`collab/pr-pages\` landed at 3f9a1c2, with the review thread
- the gate passes 36/36 on every landing
- **next:** the files-changed view`;

export function Library() {
  const now = Date.now();
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  return (
    <ClockContext.Provider value={{ now }}>
      <ViewBar
        title="Design library"
        width="wide"
        context="every component, in light and dark"
      />
      <Page wide>
        <Stack gap="10">
          <Stack gap="3" class="measure">
            <p class="t-lede">
              The owner UI’s design system: its tokens, its layout primitives,
              and each component in every state it has, each shown in light and
              dark.
            </p>
            <p class="t-secondary">
              Every view is composed from these. A view that needs a look not
              shown here needs a new variant here first. The reasoning is in{" "}
              <code>notebooks/ui.md</code>, under “The system”; the code is in{" "}
              <code>packages/ui/src/design/</code>, each component’s CSS beside
              it.
            </p>
          </Stack>
          <nav aria-label="Library" class="lib__toc">
            {PARTS.map(([id, label]) => (
              <a class="link" href={`#${id}`}>
                {label}
              </a>
            ))}
          </nav>

          <Part
            id="color"
            title="Color"
            about="OKLCH, every value a light and dark pair"
          >
            <Specimen
              title="Grounds"
              note="the page, the sidebar's layer, and what rises from or sinks into them"
              wide
              show={() => (
                <Swatches
                  tokens={[
                    "--color-bg",
                    "--color-bg-chrome",
                    "--color-surface",
                    "--color-surface-overlay",
                    "--color-surface-chrome",
                    "--color-surface-sunken",
                    "--color-surface-owner",
                    "--color-composer",
                    "--color-float",
                    "--color-code",
                  ]}
                />
              )}
            />
            <Specimen
              title="Text and lines"
              wide
              show={() => (
                <Swatches
                  tokens={[
                    "--color-text",
                    "--color-text-secondary",
                    "--color-text-tertiary",
                    "--color-text-disabled",
                    "--color-border",
                    "--color-border-strong",
                    "--color-border-hover",
                    "--color-inverse",
                  ]}
                />
              )}
            />
            <Specimen
              title="Clay, feedback and states"
              note="clay is the owner's"
              wide
              show={() => (
                <Swatches
                  tokens={[
                    "--color-accent",
                    "--color-accent-text",
                    "--color-accent-soft",
                    "--color-accent-border",
                    "--color-highlight",
                    "--color-success",
                    "--color-danger",
                    "--color-danger-soft",
                    "--color-focus",
                    "--color-state-ended",
                    "--color-meter-track",
                    "--color-meter-reserve",
                  ]}
                />
              )}
            />
            <Specimen
              title="Project hues"
              note="each project's mark, text, selected wash and area; ink for the lead's own"
              wide
              show={() => (
                <Stack gap="2">
                  {[
                    { h: INK, n: "ink" },
                    { h: BLUE, n: "245" },
                    { h: GREEN, n: "150" },
                    { h: VIOLET, n: "315" },
                  ].map(({ h, n }) => (
                    <Cluster
                      gap="3"
                      align="center"
                      class="hued"
                      style={{ "--hue": h.hue, "--hue-c": h.chroma }}
                    >
                      <span
                        class="lib__chip"
                        style={{ background: "var(--color-hue)" }}
                      />
                      <span
                        class="lib__chip"
                        style={{ background: "var(--color-hue-soft)" }}
                      />
                      <span
                        class="lib__chip"
                        style={{ background: "var(--color-hue-wash)" }}
                      />
                      <span class="t-hue t-medium">{n}</span>
                    </Cluster>
                  ))}
                </Stack>
              )}
            />
          </Part>

          <Part
            id="type"
            title="Type"
            about="a role names what the text is; the system decides its size"
          >
            <Specimen
              wide
              show={() => (
                <Stack gap="3">
                  <p class="t-wordmark">githost</p>
                  <p class="t-title">$2,545.41 · design-director</p>
                  <p class="t-prose">
                    t-prose: what agents wrote to be read, a goal or a report,
                    at 16 on 24.
                  </p>
                  <p class="t-chat">
                    t-chat: the owner's own conversation, at 16 on 26.
                  </p>
                  <p class="t-lede">
                    t-lede: a paragraph that introduces what follows it.
                  </p>
                  <p class="t-talk">
                    t-talk: messages in a list, scanned many at a time, at 14 on
                    21.
                  </p>
                  <p>
                    The interface, at 14 on 20: rows, names, controls.{" "}
                    <span class="t-medium">Medium for names,</span>{" "}
                    <span class="t-strong">Semibold for heads.</span>
                  </p>
                  <p class="t-small">
                    t-small: 12 on 16, a quiet line in the text color.
                  </p>
                  <p class="t-meta">
                    t-meta: who and when, the quiet line under a row.
                  </p>
                  <p class="t-label">t-label: small capitals over a part</p>
                  <p class="t-kind">
                    t-kind: the kind of a thing that is the owner's
                  </p>
                  <p>
                    Mono for what tools name: <code>proposal/plat-d1</code> at{" "}
                    <Sha sha="3f9a1c2b7e" />
                  </p>
                  <h1>A view's name · h1</h1>
                  <h2>A section's head · h2</h2>
                  <Cluster gap="4" wrap>
                    <span class="t-secondary">secondary</span>
                    <span class="t-tertiary">tertiary</span>
                    <span class="t-accent">accent</span>
                    <span class="t-danger">danger</span>
                    <span class="t-success">success</span>
                    <span class="t-num">1,234.50</span>
                  </Cluster>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="space"
            title="Space, shape, elevation"
            about="a 4 px grid; soft containers, crisp marks; a raised thing needs no border"
          >
            <Specimen
              wide
              show={() => (
                <Stack gap="4">
                  <Stack gap="1">
                    {[
                      "0-5",
                      "1",
                      "1-5",
                      "2",
                      "2-5",
                      "3",
                      "4",
                      "5",
                      "6",
                      "8",
                      "10",
                      "12",
                      "16",
                    ].map((s) => (
                      <Cluster gap="3" align="center">
                        <code class="t-meta lib__space-name">{s}</code>
                        <span
                          class="lib__space"
                          style={{ inlineSize: `var(--space-${s})` }}
                        />
                      </Cluster>
                    ))}
                  </Stack>
                  <Cluster gap="4" wrap>
                    {["xs", "sm", "md", "lg", "xl", "full"].map((r) => (
                      <State name={`radius ${r}`}>
                        <span
                          class="lib__shape"
                          style={{ borderRadius: `var(--radius-${r})` }}
                        />
                      </State>
                    ))}
                  </Cluster>
                  <Cluster gap="6" wrap>
                    {["raised", "overlay", "dialog", "composer"].map((e) => (
                      <State name={e}>
                        <span
                          class="lib__lift"
                          style={{ boxShadow: `var(--shadow-${e})` }}
                        />
                      </State>
                    ))}
                  </Cluster>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="layout"
            title="Layout"
            about="the primitives every arrangement is made of"
          >
            <Specimen
              title="Section head"
              note="its name, what it shows, its controls, over the rule its rows continue from"
              show={() => (
                <SectionHead
                  title="Pulse"
                  aside="agents working in each stream"
                  end={
                    <SegmentedLinks
                      size="sm"
                      label="Range"
                      value="24h"
                      href={() => "#layout"}
                      items={[
                        { key: "6h", label: "6h" },
                        { key: "24h", label: "24h" },
                        { key: "all", label: "All" },
                      ]}
                    />
                  }
                />
              )}
            />
            <Specimen
              title="Part head"
              note="beside, or below"
              show={() => (
                <Stack gap="4">
                  <PartHead title="Status" aside="kept by lead in STATUS.md" />
                  <PartHead
                    below
                    title="Project branches"
                    aside="each stream's working record"
                  />
                </Stack>
              )}
            />
            <Specimen
              title="Stack and cluster"
              note="one under another; side by side on a baseline"
              show={() => (
                <Stack gap="2">
                  <Cluster gap="2">
                    <span class="lib__block" />
                    <span class="lib__block" />
                    <span class="lib__block" />
                  </Cluster>
                  <Cluster gap="2" justify="between">
                    <span class="lib__block" />
                    <span class="lib__block" />
                  </Cluster>
                </Stack>
              )}
            />
            <Specimen
              title="Split"
              note="content and its act; the act under it on a phone"
              wide
              show={() => (
                <Split end={<Button variant="primary">Approve $560</Button>}>
                  <p class="t-secondary">
                    Content at a reading measure, its one act at the end.
                  </p>
                </Split>
              )}
            />
            <Specimen
              title="Actions"
              note="a form's acts at its end, its status at the start"
              show={() => (
                <Actions
                  status={<span class="t-small t-secondary">Saved.</span>}
                >
                  <Button variant="ghost">Revert</Button>
                  <Button variant="primary">Save changes</Button>
                </Actions>
              )}
            />
            <Specimen
              title="Columns"
              note="even, main, detail, nav: two columns, stacked when the page is narrow"
              show={() => (
                <Columns split="even">
                  <span class="lib__block lib__block--fill" />
                  <span class="lib__block lib__block--fill" />
                </Columns>
              )}
            />
          </Part>

          <Part id="button" title="Buttons" about="one indicator per state">
            {(
              [
                "secondary",
                "primary",
                "ghost",
                "danger",
                "danger-quiet",
              ] as const
            ).map((variant) => (
              <Specimen
                title={variant}
                show={() => (
                  <Row>
                    <State name="rest">
                      <Button variant={variant}>Save changes</Button>
                    </State>
                    <State name="hover">
                      <Button variant={variant} data-demo="hover">
                        Save changes
                      </Button>
                    </State>
                    <State name="pressed">
                      <Button variant={variant} data-demo="active">
                        Save changes
                      </Button>
                    </State>
                    <State name="focus">
                      <Button variant={variant} data-demo="focus">
                        Save changes
                      </Button>
                    </State>
                    <State name="disabled">
                      <Button variant={variant} disabled>
                        Save changes
                      </Button>
                    </State>
                    <State name="small">
                      <Button variant={variant} size="sm" icon="stop">
                        Stop
                      </Button>
                    </State>
                  </Row>
                )}
              />
            ))}
            <Specimen
              title="text, float, icon, link"
              show={() => (
                <Row>
                  <State name="text">
                    <Button variant="text">Show all</Button>
                  </State>
                  <State name="text hover">
                    <Button variant="text" data-demo="hover">
                      Show all
                    </Button>
                  </State>
                  <State name="float">
                    <IconButton variant="float" icon="down" label="Latest" />
                  </State>
                  <State name="icon">
                    <IconButton icon="menu" label="Menu" />
                  </State>
                  <State name="icon hover">
                    <IconButton icon="close" label="Close" data-demo="hover" />
                  </State>
                  <State name="link">
                    <LinkButton
                      href="#button"
                      variant="ghost"
                      size="sm"
                      external
                    >
                      Open in Remote Control
                    </LinkButton>
                  </State>
                </Row>
              )}
            />
          </Part>

          <Part
            id="icon"
            title="Icons"
            about="16-unit line drawings, stroked in the text color"
          >
            <Specimen
              wide
              show={() => (
                <div class="lib__icons">
                  {ICONS.map((n) => (
                    <State name={n}>
                      <Icon name={n} />
                    </State>
                  ))}
                </div>
              )}
            />
          </Part>

          <Part
            id="name"
            title="Names and links"
            about="a name reads as a name; a link is underlined"
          >
            <Specimen
              show={() => (
                <Stack gap="2">
                  <Cluster gap="3" wrap>
                    <Name href="#name">lead</Name>
                    <Name href="#name" hue={BLUE}>
                      platform-lead
                    </Name>
                    <Name href="#name" hue={GREEN}>
                      collab-queue
                    </Name>
                    <Name tone="owner">owner</Name>
                    <Name tone="quiet" hue={VIOLET}>
                      design-sys
                    </Name>
                    <Name mono href="#name">
                      githost
                    </Name>
                  </Cluster>
                  <Cluster gap="3" wrap>
                    <Link href="#name">a link</Link>
                    <Link href="#name" external>
                      open it at claude.ai
                    </Link>
                    <span
                      class="hued"
                      style={{ "--hue": GREEN.hue, "--hue-c": 1 }}
                    >
                      <Sha sha="3f9a1c2b7e44" />
                    </span>
                  </Cluster>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="badge"
            title="Badges"
            about="a short label on a thing; never a control"
          >
            <Specimen
              show={() => (
                <Row>
                  <State name="neutral">
                    <Badge>Recorded</Badge>
                  </State>
                  <State name="accent">
                    <Badge tone="accent">Project proposed</Badge>
                  </State>
                  <State name="success">
                    <Badge tone="success">Merged</Badge>
                  </State>
                  <State name="danger">
                    <Badge tone="danger">Failed</Badge>
                  </State>
                  <State name="model">
                    <Badge tone="model">Sonnet</Badge>
                  </State>
                  <State name="count">
                    <Badge tone="accent" count>
                      3
                    </Badge>
                  </State>
                </Row>
              )}
            />
          </Part>

          <Part
            id="mark"
            title="Marks"
            about="centered on the x-height of the text beside them"
          >
            <Specimen
              title="An agent's state"
              note="in its project's hue"
              show={() => (
                <Stack gap="2">
                  {[INK, BLUE].map((h) => (
                    <Cluster
                      gap="4"
                      wrap
                      class="hued"
                      style={{ "--hue": h.hue, "--hue-c": h.chroma }}
                    >
                      {STATES.map((st) => (
                        <Cluster inline gap="1-5">
                          <StatusDot state={st} />
                          {st}
                        </Cluster>
                      ))}
                    </Cluster>
                  ))}
                  <Cluster inline gap="1-5">
                    <StatusDot state="owner" />
                    owner
                  </Cluster>
                </Stack>
              )}
            />
            <Specimen
              title="Swatch and key marks"
              show={() => (
                <Cluster
                  gap="4"
                  wrap
                  class="hued"
                  style={{ "--hue": GREEN.hue, "--hue-c": 1 }}
                >
                  <Cluster inline gap="1-5">
                    <Swatch />
                    collab
                  </Cluster>
                  <Cluster inline gap="1-5">
                    <Mark shape="area" />
                    area
                  </Cluster>
                  <Cluster inline gap="1-5">
                    <Mark size="sm" tone="ink" />
                    landed
                  </Cluster>
                  <Cluster inline gap="1-5">
                    <Mark size="sm" tone="accent" />
                    you wrote
                  </Cluster>
                  <Cluster inline gap="1-5">
                    <Mark size="sm" shape="ring" tone="ink" />
                    it reported
                  </Cluster>
                </Cluster>
              )}
            />
          </Part>

          <Part
            id="card"
            title="Cards"
            about="a contained thing, raised; used sparingly"
          >
            <Specimen
              show={() => (
                <Stack gap="4">
                  <Card>
                    <CardBody>A card: a contained thing on the page.</CardBody>
                    <CardBody>Bodies divided by a hairline.</CardBody>
                  </Card>
                  <Card tone="accent">
                    <CardBody>
                      accent: ringed in clay, the owner's to take up.
                    </CardBody>
                  </Card>
                </Stack>
              )}
            />
            <Specimen
              title="On the sidebar's layer"
              note="a linked card is ready for the owner; hovered, it takes the clay ring"
              show={() => (
                <div class="lib__chrome">
                  <Stack gap="1-5">
                    <Card href="#card" tone="chrome" size="sm">
                      <Stack gap="0-5">
                        <span class="t-kind">Project proposed</span>
                        <span class="t-small t-truncate">search · $127</span>
                      </Stack>
                    </Card>
                    <div>
                      <a
                        class="card card--chrome card--sm"
                        href="#card"
                        data-demo="hover"
                      >
                        <Stack gap="0-5">
                          <span class="t-kind">From lead · 4m ago</span>
                          <span class="t-small t-truncate">hover</span>
                        </Stack>
                      </a>
                    </div>
                  </Stack>
                </div>
              )}
            />
            <Specimen
              title="Panel"
              note="a head, a sticky bar over a scrolling body"
              show={() => (
                <Card panel hue={BLUE}>
                  <CardBody as="header">
                    <Stack gap="1">
                      <h2 class="t-title">platform-lead</h2>
                      <p class="t-small t-secondary">Reports to lead</p>
                    </Stack>
                  </CardBody>
                  <CardScroll>
                    <CardBar>
                      <Tabs
                        label="Record"
                        current="messages"
                        href={() => "#card"}
                        items={[
                          { key: "transcript", label: "Transcript" },
                          { key: "messages", label: "Messages", count: 12 },
                          { key: "goal", label: "Goal and brief" },
                        ]}
                      />
                    </CardBar>
                    <Empty>No messages.</Empty>
                  </CardScroll>
                </Card>
              )}
            />
          </Part>

          <Part
            id="list"
            title="Lists"
            about="rows on hairlines; density is the room each row has"
          >
            {(["tight", "dense", "normal", "roomy"] as const).map((d) => (
              <Specimen
                title={d}
                show={() => (
                  <List density={d}>
                    <ListRow>The first row</ListRow>
                    <ListRow>The second row</ListRow>
                    <ListRow>The third row</ListRow>
                  </List>
                )}
              />
            ))}
            <Specimen
              title="A log"
              note="loose: days as heads, entries with a time column, the owner's marked in clay, a foot"
              show={() => (
                <>
                  <List density="loose">
                    <ListDay>Today</ListDay>
                    <ListRow hue={BLUE}>
                      <Entry
                        time={<Time ts={ago(4)} format="time" />}
                        body={
                          <p class="t-talk">
                            Merged into main; the gate passed.
                          </p>
                        }
                      >
                        <Cluster gap="1-5" align="center">
                          <Name href="#list" hue={BLUE}>
                            plat-d1
                          </Name>
                          <Icon name="up" size="sm" label="Up" />
                          <Name href="#list" hue={BLUE}>
                            platform-lead
                          </Name>
                        </Cluster>
                      </Entry>
                    </ListRow>
                    <ListRow owner>
                      <Entry
                        time={<Time ts={ago(9)} format="time" />}
                        body={<p class="t-talk">How's it going?</p>}
                      >
                        <Cluster gap="1-5" align="center">
                          <Name tone="owner">owner</Name>
                          <Icon name="down" size="sm" label="Down" />
                          <Name href="#list">lead</Name>
                        </Cluster>
                      </Entry>
                    </ListRow>
                  </List>
                  <ListFoot>
                    <LinkButton href="#list">Show 100 older</LinkButton>
                    <span class="t-meta">100 of 6,033</span>
                  </ListFoot>
                </>
              )}
            />
            <Specimen
              title="Decisions"
              note="dense entries, each a sentence"
              show={() => (
                <List density="dense">
                  <ListRow>
                    <Entry sentence time={<Time ts={ago(12)} format="time" />}>
                      <Name href="#list" hue={GREEN}>
                        collab-lead
                      </Name>{" "}
                      started{" "}
                      <Name href="#list" hue={GREEN}>
                        collab-queue
                      </Name>
                      , worker for collab, on claude-opus-4-5 with $40.
                    </Entry>
                  </ListRow>
                  <ListRow>
                    <Entry sentence time={<Time ts={ago(30)} format="time" />}>
                      The owner approved <Name hue={GREEN}>collab</Name> with
                      $488.
                    </Entry>
                  </ListRow>
                </List>
              )}
            />
          </Part>

          <Part
            id="tabs"
            title="Tabs"
            about="views of one thing; the current one marked on the straight edge"
          >
            <Specimen
              show={() => (
                <Stack gap="4">
                  <Tabs
                    label="Record"
                    current="transcript"
                    href={() => "#tabs"}
                    items={[
                      { key: "transcript", label: "Transcript" },
                      { key: "messages", label: "Messages", count: 12 },
                      { key: "goal", label: "Goal and brief" },
                    ]}
                  />
                  <div>
                    <nav class="tabs">
                      <a class="tab" href="#tabs">
                        rest
                      </a>
                      <a class="tab" href="#tabs" data-demo="hover">
                        hover
                      </a>
                      <a class="tab" href="#tabs" aria-current="page">
                        current
                      </a>
                    </nav>
                  </div>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="segmented"
            title="Segmented"
            about="one choice among a few, made in place"
          >
            <Specimen
              show={() => (
                <Stack gap="3">
                  <Segmented
                    label="Send as"
                    value="message"
                    onChange={() => {}}
                    items={[
                      { key: "message", label: "Message" },
                      { key: "goal", label: "New goal" },
                    ]}
                  />
                  <SegmentedLinks
                    size="sm"
                    label="Direction"
                    value="all"
                    href={() => "#segmented"}
                    items={[
                      { key: "all", label: "All", count: 6033 },
                      {
                        key: "up",
                        label: (
                          <>
                            <Icon name="up" size="sm" />
                            Up
                          </>
                        ),
                        count: 2104,
                      },
                      {
                        key: "across",
                        label: (
                          <>
                            <Icon name="across" size="sm" />
                            Across
                          </>
                        ),
                        count: 0,
                        disabled: true,
                      },
                    ]}
                  />
                  <nav class="segmented segmented--sm">
                    <a
                      class="segmented__item"
                      href="#segmented"
                      data-demo="hover"
                    >
                      hover
                    </a>
                    <a class="segmented__item" href="#segmented">
                      rest
                    </a>
                  </nav>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="menu"
            title="Menus"
            about="a short list of places, opened from a button"
          >
            <Specimen
              show={() => (
                <Stack gap="4">
                  <MenuPanel
                    label="Account"
                    hovered={0}
                    head={
                      <>
                        <span class="t-strong">Owner of githost</span>
                        <span class="t-meta">Signed in on this browser</span>
                      </>
                    }
                    entries={[
                      {
                        kind: "link",
                        label: "Settings",
                        href: "#menu",
                        icon: "settings",
                      },
                      {
                        kind: "link",
                        label: "Design library",
                        href: "#menu",
                        icon: "library",
                      },
                      {
                        kind: "link",
                        label: "Lead in Remote Control",
                        href: "#menu",
                        icon: "chat",
                        external: true,
                      },
                    ]}
                  />
                  <div class="lib__chrome">
                    <Stack gap="1">
                      {(["rest", "hover", "open"] as const).map((st) => (
                        <button
                          type="button"
                          class="account"
                          data-demo={st === "hover" ? "hover" : undefined}
                          aria-expanded={st === "open"}
                        >
                          <AccountLabel name="Owner" sub={st} />
                        </button>
                      ))}
                    </Stack>
                  </div>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="nav"
            title="Navigation"
            about="places; the current one a pressed wash on whatever layer it sits on"
          >
            <Specimen
              show={() => (
                <div class="lib__chrome">
                  <NavList
                    label="Views"
                    items={[
                      {
                        href: "#nav",
                        label: "Home",
                        icon: "home",
                        current: true,
                      },
                      {
                        href: "#nav",
                        label: "Org chart",
                        icon: "org",
                        end: <span>17</span>,
                      },
                      {
                        href: "#nav",
                        label: "Program lead",
                        icon: "lead",
                        end: (
                          <Badge tone="accent" count>
                            1
                          </Badge>
                        ),
                      },
                    ]}
                  />
                </div>
              )}
            />
          </Part>

          <Part
            id="field"
            title="Fields"
            about="inputs the owner types or picks in"
          >
            <Specimen
              show={() => (
                <Stack gap="4">
                  <Field label="Brief" hint="what you want the program to do">
                    <TextArea rows={2} value="Clone GitHub on Cloudflare." />
                  </Field>
                  <Row>
                    <State name="rest">
                      <TextInput narrow value="10000" />
                    </State>
                    <State name="hover">
                      <TextInput narrow value="10000" data-demo="hover" />
                    </State>
                    <State name="focus">
                      <TextInput narrow value="10000" data-demo="focus" />
                    </State>
                    <State name="invalid">
                      <TextInput narrow value="-3" aria-invalid />
                    </State>
                    <State name="disabled">
                      <TextInput narrow value="4" disabled />
                    </State>
                  </Row>
                  <Row>
                    <State name="select">
                      <Select>
                        <option>Opus</option>
                      </Select>
                    </State>
                    <State name="small">
                      <Select size="sm">
                        <option>Everyone</option>
                      </Select>
                    </State>
                    <State name="search, small">
                      <Search size="sm" label="Search" placeholder="Search" />
                    </State>
                  </Row>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="setting"
            title="Settings"
            about="a labeled control; over it on a phone"
          >
            <Specimen
              show={() => (
                <>
                  <SettingsGroup>
                    <Setting
                      name="Budget"
                      hint="Notional dollars the whole program may spend."
                    >
                      <Cluster inline gap="1-5">
                        <span class="t-secondary">$</span>
                        <TextInput narrow value="10000" />
                      </Cluster>
                    </Setting>
                    <Setting
                      name="Name"
                      hint="Set when the program was created."
                    >
                      <span class="setting__value">githost</span>
                    </Setting>
                  </SettingsGroup>
                  <SettingsGroup apart>
                    <Setting
                      name="Stop the program"
                      hint="Stops every live session."
                    >
                      <Button variant="danger-quiet" icon="stop">
                        Stop all 17 live agents…
                      </Button>
                    </Setting>
                  </SettingsGroup>
                </>
              )}
            />
          </Part>

          <Part
            id="choice"
            title="Choice cards"
            about="one choice among a few, each shown as what it gives"
          >
            <Specimen
              show={() => (
                <ChoiceCards
                  label="Color mode"
                  value="light"
                  onChange={() => {}}
                  items={[
                    {
                      key: "system",
                      label: "System",
                      icon: "system",
                      preview: <Miniature scheme="system" />,
                    },
                    {
                      key: "light",
                      label: "Light",
                      icon: "light",
                      preview: <Miniature scheme="light" />,
                    },
                    {
                      key: "dark",
                      label: "Dark",
                      icon: "dark",
                      preview: <Miniature scheme="dark" />,
                    },
                  ]}
                />
              )}
            />
          </Part>

          <Part
            id="dialog"
            title="Dialog"
            about="a decision that stops everything else; it opens on its safe choice"
          >
            <Specimen
              show={() => (
                <DialogPanel
                  title="Stop every agent?"
                  actions={
                    <>
                      <Button>Keep running</Button>
                      <Button variant="danger">Stop every agent</Button>
                    </>
                  }
                >
                  <p class="t-secondary">
                    The daemon ends all 17 live sessions now.
                  </p>
                </DialogPanel>
              )}
            />
          </Part>

          <Part
            id="composer"
            title="Composer"
            about="the owner's box, floating over the conversation"
          >
            <Specimen
              show={() => (
                <Stack gap="4">
                  <Composer
                    value=""
                    onInput={() => {}}
                    onSend={() => {}}
                    placeholder="Message lead"
                    label="Message the program lead"
                    action="Send"
                  >
                    <Segmented
                      size="sm"
                      label="Send as"
                      value="message"
                      onChange={() => {}}
                      items={[
                        { key: "message", label: "Message" },
                        { key: "goal", label: "New goal" },
                      ]}
                    />
                  </Composer>
                  <ComposerNote icon="lead" title="No program lead yet">
                    Start it from Home; then you can talk to it here.
                  </ComposerNote>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="callout"
            title="Callouts"
            about="a condition the owner should know, and what isn't there yet"
          >
            <Specimen
              show={() => (
                <Stack gap="3">
                  <Callout title="Nothing else signs you in">
                    There are no accounts or passwords.
                  </Callout>
                  <Callout tone="accent" title="Ready for you">
                    A project is proposed.
                  </Callout>
                  <Callout tone="danger" title="The message wasn’t sent">
                    The daemon refused it.
                  </Callout>
                  <Empty title="No messages yet">
                    They appear here as agents send them.
                  </Empty>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="meter"
            title="Meters and figures"
            about="spend against what was given; labeled values"
          >
            <Specimen
              show={() => (
                <Stack gap="4">
                  <Meter
                    label="Spent"
                    value={
                      <>
                        $2,545.41 <span class="t-meta">of $10,000</span>
                      </>
                    }
                    spent={2545}
                    given={10000}
                  />
                  <Meter
                    label="Spend"
                    value={
                      <>
                        $91.81 <span class="t-meta">of $560</span>
                      </>
                    }
                    spent={92}
                    given={560}
                    reserve={240}
                    legend={{
                      spent: "Spent $91.81",
                      reserve: "With its reports $240",
                    }}
                  />
                </Stack>
              )}
            />
            <Specimen
              title="Figures"
              wide
              show={() => (
                <Figures>
                  <Figure
                    label="Program lead"
                    value={
                      <>
                        <StatusDot state="working" />
                        Working
                      </>
                    }
                    sub={
                      <>
                        <Name href="#meter">lead</Name> on Opus 4.5
                      </>
                    }
                  />
                  <Figure
                    label="Live agents"
                    value={17}
                    sub="3 working · 14 idle"
                  />
                  <Figure
                    wide
                    label="Spent"
                    value="$2,545.41"
                    of=" of $10,000"
                    meter={{
                      spent: 2545,
                      given: 10000,
                      label: "Spent of the budget",
                    }}
                  />
                  <Figure
                    label="Landed in 24 hours"
                    value={74}
                    sub="250 on deliverables in all"
                  />
                </Figures>
              )}
            />
          </Part>

          <Part
            id="text"
            title="Text"
            about="what the program wrote, and the ways the UI holds it"
          >
            <Specimen
              title="Rich text"
              note="paragraphs, lists, code and SHAs kept"
              show={() => <RichText class="t-prose" text={SAMPLE} />}
            />
            <Specimen
              title="Expandable"
              note="cut to whole lines; the page's script shows the toggle where it runs past them"
              show={() => (
                <Expandable lines={2}>
                  <RichText class="t-talk" text={SAMPLE} />
                </Expandable>
              )}
            />
            <Specimen
              title="Disclosure and code"
              show={() => (
                <Stack gap="2">
                  <Disclosure summary="Closed">Hidden.</Disclosure>
                  <Disclosure open summary="Open">
                    <Stack gap="1-5">
                      <CodeBlock>{'{ "command": "pnpm test" }'}</CodeBlock>
                      <CodeBlock output>36 passed</CodeBlock>
                    </Stack>
                  </Disclosure>
                </Stack>
              )}
            />
            <Specimen
              title="Time, shimmer, inline"
              show={() => (
                <Stack gap="2">
                  <Cluster gap="4" wrap>
                    <Time ts={ago(4)} />
                    <Time ts={ago(90)} format="clock" />
                    <Time ts={ago(3000)} format="clock" />
                  </Cluster>
                  <p>
                    <span class="shimmer">lead is working</span> · the light
                    passing along text under way, still under reduced motion
                  </p>
                  <p>
                    <InlineText text="ui baselines: pulls as the gate settles it (`collab/pr-pages`)" />
                  </p>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="conversation"
            title="Conversation"
            about="set as chat apps set one: on the page, and in a panel"
          >
            <Specimen
              title="page"
              note="the owner's chat with the lead"
              show={() => (
                <Conversation variant="page" label="Conversation">
                  <TurnTime>9:41 AM</TurnTime>
                  <TurnBubble note="Via Remote Control">
                    <RichText
                      class="t-chat"
                      text="How's it going with the new product lead?"
                    />
                  </TurnBubble>
                  <TurnText>
                    <RichText
                      class="t-chat"
                      text="Well. Two projects landed this morning; the third waits on your call about the deploy."
                    />
                  </TurnText>
                  <TurnEvent icon="goal" marker="You set its goal · 9:52 AM">
                    Clone GitHub on Cloudflare, built for AI agents as much as
                    for people.
                  </TurnEvent>
                  <TurnStatus>
                    <StatusDot state="working" />
                    <span class="t-small shimmer">lead is working</span>
                  </TurnStatus>
                </Conversation>
              )}
            />
            <Specimen
              title="panel"
              note="an agent's transcript in its card"
              show={() => (
                <Card>
                  <Conversation variant="panel" label="Transcript">
                    <TurnMore>
                      <LinkButton variant="text" href="#conversation">
                        Show 240 earlier
                      </LinkButton>
                    </TurnMore>
                    <TurnBubble
                      from={
                        <>
                          Brief from <Name href="#conversation">lead</Name>
                        </>
                      }
                    >
                      <RichText
                        class="t-small t-secondary"
                        text="Build the queue for pull requests."
                      />
                    </TurnBubble>
                    <TurnText>
                      <RichText
                        class="t-talk"
                        text="Reading the repository first."
                      />
                    </TurnText>
                    <TurnTool
                      tool="Bash"
                      args="pnpm test"
                      input={'{ "command": "pnpm test" }'}
                      output="36 passed"
                    />
                    <TurnTool
                      tool="Edit"
                      args="src/queue.ts"
                      error
                      input="{}"
                      output="No such file"
                    />
                    <TurnTool
                      tool="Read"
                      args="…/use/1-code-390.png"
                      running
                      input="{}"
                      output={null}
                    />
                  </Conversation>
                </Card>
              )}
            />
          </Part>

          <Part
            id="rail"
            title="Rail"
            about="a history as a line of nodes, a merge as a ring"
          >
            <Specimen
              show={() => (
                <Rail label="Commits">
                  <RailItem
                    hue={GREEN}
                    merge
                    head="Merge collab/queue into main"
                  >
                    <p class="t-meta">
                      <span
                        class="hued"
                        style={{ "--hue": GREEN.hue, "--hue-c": 1 }}
                      >
                        <Sha sha="3f9a1c2b7e" />
                      </span>{" "}
                      · collab-lead · <Time ts={ago(28)} />
                    </p>
                  </RailItem>
                  <RailItem
                    hue={BLUE}
                    head={
                      <InlineText text="plat-d1: a D1 per tenant (`migrations/0004`)" />
                    }
                  >
                    <p class="t-meta">
                      platform-lead · <Time ts={ago(60)} />
                    </p>
                  </RailItem>
                  <RailItem hue={INK} head="STATUS: what's in flight">
                    <p class="t-meta">
                      lead · <Time ts={ago(90)} />
                    </p>
                  </RailItem>
                </Rail>
              )}
            />
          </Part>

          <Part
            id="agent"
            title="Agents"
            about="an agent as one line, what it is doing, and its activity"
          >
            <Specimen
              title="Rows"
              note="a list of agents, and the org chart's rows: rest, hover, chosen, faded"
              show={() => (
                <Stack gap="3">
                  <Stack gap="0-5">
                    <AgentRow
                      state="working"
                      name="platform-lead"
                      nameHref="#agent"
                      hue={BLUE}
                      role="lead"
                      spend="$91.81"
                    />
                    <Doing
                      verb="Running"
                      tool="Bash"
                      text="pnpm test --filter api"
                      running
                      when={<Time ts={ago(1)} />}
                    />
                  </Stack>
                  <Stack gap="0-5">
                    <AgentRow
                      state="idle"
                      name="plat-retain"
                      nameHref="#agent"
                      hue={BLUE}
                      badge={<Badge tone="model">Sonnet</Badge>}
                      spend="$15.74"
                    />
                    <Doing
                      verb="Said"
                      text="The second platform restart killed my gate just after its suites started."
                      when={<Time ts={ago(6)} />}
                    />
                  </Stack>
                  <Stack gap="0-5">
                    <AgentRow
                      state="working"
                      name="managed-lead"
                      nameHref="#agent"
                      hue={VIOLET}
                      role="lead"
                      spend="$9.16"
                    />
                    <Doing
                      verb="Ran"
                      tool="Bash"
                      text="api/2 on rebased harden-3"
                      quiet
                      when={
                        <>
                          quiet since <Time ts={ago(24)} />
                        </>
                      }
                    />
                  </Stack>
                  <div>
                    {(["rest", "hover", "chosen", "faded"] as const).map(
                      (n) => (
                        <AgentRow
                          state={n === "faded" ? "stopped" : "working"}
                          name={`collab-${n}`}
                          hue={GREEN}
                          role={n === "chosen" ? "leads collab" : undefined}
                          lane={
                            <Lane
                              spans={[
                                { from: 10, to: 30 },
                                { from: 55, to: 62 },
                                { from: 80, to: 100 },
                              ]}
                              label="Working 47% of the time shown"
                            />
                          }
                          spend="$15.90"
                          href="#agent"
                          current={n === "chosen"}
                          dim={n === "faded"}
                          demo={n === "hover" ? "hover" : undefined}
                        />
                      ),
                    )}
                  </div>
                </Stack>
              )}
            />
          </Part>

          <Part
            id="viewbar"
            title="View bar"
            about="what the view is, and its own controls"
          >
            <Specimen
              wide
              show={() => (
                <ViewBar title="Org chart" width="wide" context="18 live of 47">
                  <LinkButton
                    href="#viewbar"
                    size="sm"
                    variant="ghost"
                    external
                  >
                    Open in Remote Control
                  </LinkButton>
                </ViewBar>
              )}
            />
          </Part>
        </Stack>
      </Page>
    </ClockContext.Provider>
  );
}
