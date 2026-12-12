# The UI

*December 10, 2026, revised that night (see "An application, not a poster" below), its color reworked December 11 (see "Color for reading in"), its layers, contrast and type reworked later that day (see "The page you read in"), its type rebuilt in static cuts with a real hierarchy that evening (see "Type, set in real cuts"), and that night rebuilt as a server-rendered Astro app, its pages rendered by the daemon, working at every width (see "A server-rendered app"), and later rebuilt as a design system its views are composed from, with a library of every component (see "A design system"). Decisions extracted from the views as built and reviewed, in light and dark, at 1440 and 1100 px, against githost running (a snapshot of its event log, about 49,700 events and 47 agents, served with its live transcripts and repositories), milestone 4 whole, and cuts of milestone 4 with projects proposed, a report ready for the owner, and nothing but a created program. The design system is in `packages/ui/src/design/`, the views in `packages/ui/src/components/`, and the library of every component at `/library`.*

## Who it is for, and what they come to do

One person uses it: the program's owner. Using it on a running program, through the owner's tasks, set this order:

1. **"Is it getting where it should, and what is happening right now?"** Every visit starts here, so Home answers both on its first screen: the figures, and the pulse.
2. **"What is this agent doing?"** Answered on Home, a line per live agent, and at the head of the agent's panel in the org chart, with its transcript one tab away.
3. **"Why did this happen?"** The decisions on Home, the messages (searchable, by agent), and the agent's transcript, messages, goal and brief in its panel.
4. **"What landed?"** The marks along the pulse, the newest commits on each `main` on Home, and the repository view for the whole history and the branches.
5. **Talking to the program lead:** answering an escalation, steering. A view of its own, shaped like a chat.
6. **The owner's own things,** rarely: how this browser shows the UI, the limits the program runs under, how the owner is signed in. These live in Settings, behind the account control at the foot of the sidebar.

And on every view, the glance: the sidebar's status line, **Ready for you** (projects proposed and messages to the owner since the owner last spoke, or "Nothing right now", so silence is a statement), and the spend. States the owner takes up when they choose, never a queue they owe.

## The direction

The owner judged the first look of a sister program (githost: Inter, an indigo accent, rounded bordered cards, Lucide icons) "very like 2010", judged the developer-tool startup look (Vercel, Cursor, Zed, Graphite, Raycast) generic and bland, and withdrew a recommendation of "restraint, ink buttons, one grotesk, hairlines" for the same reason. This UI had drifted toward that look too: one serif, one system sans, every part in a bordered card, every agent with an "Opus" pill. The work was to find a look of its own, in claude.ai's spirit, that the owner reads for hours.

### What was looked at

- **The design field's own research.** Google's Material 3 Expressive research (46 studies, over 18,000 participants): expressive design was found faster (key elements up to four times faster in eye tracking), preferred across ages, and read as more modern, so long as standard patterns stayed and labels weren't removed; a strong minority prefers calm. Apple's Liquid Glass (WWDC 2025): depth is back, with navigation in its own layer above content. githost's own `research/look-2026-12`, which read the same sources and named the "AI slop" stack to avoid: blue or purple-to-blue accent, Inter, rounded-2xl cards, three feature cards, fade-up on scroll.
- **Products admired for their design,** screenshotted at 1440: Granola, Dia, Daylight, Things, Mercury, iA Writer, Family, Are.na, Teenage Engineering. The AI-era products among them (Granola, Dia, Daylight) share a move: an editorial serif with real character for the product's voice, warm paper and color, and the product's own data as the picture.
- **Type, on this program's real text.** Eight pairings of a text serif, a grotesk and a mono, set with a real message, real figures and real agent rows (Newsreader, Source Serif 4, Literata and Fraunces; Instrument Sans, Schibsted Grotesk, Host Grotesk, Funnel Sans, Atkinson Hyperlegible Next, Familjen Grotesk, Geologica, Onest; JetBrains Mono, Martian Mono, IBM Plex Mono, Spline Sans Mono), then ten grotesks' tabular figures, then three finalists in the app itself.
- **Depth and color, in the app.** The same Home with the sheet flat, on an ink canvas, on a clay canvas, on cool paper, and on the warm paper it had.

### What was rejected, and why

- **Schibsted Grotesk,** the first choice: its tabular figures are fully monospaced, so "$1,637.77" set as "$1 , 637 . 77", and a working tool needs tabular figures in every column.
- **Host Grotesk:** its hyphen draws like an en dash, and this program's names are full of hyphens (`push-perf`, `plat-accounts`).
- **Instrument Sans:** characterful, but tight at the 12.5 px of meta lines.
- **Martian Mono:** too wide for inline SHAs.
- **A flat sheet:** without depth the chrome and the content read as one plane again, which is where the old look was.
- **An ink canvas:** striking, but half the light theme turns dark, and a dark sidebar beside a light page is the chat-app look of a decade ago.
- **Cool paper:** loses the warmth that is claude.ai's spirit, and with it any identity.
- **A full clay canvas:** right idea, too peach; the canvas settled between it and the paper, and that night moved on to a warm neutral (see "An application, not a poster").
- **Model pills on every row:** where 46 of 47 agents run on Opus, "Opus" said nothing 46 times. Only the exceptions are marked.
- **A hue bar along the top of the agent panel:** a bar on a rounded edge curls at its ends, the defect the owner called out in githost. The hue is carried by a swatch instead.

### What was decided

Four ideas carry the look, each for a reason the owner can check:

1. **Voices in type.** (The faces and sizes named here were replaced on December 11; see "Type, set in real cuts".) Funnel Sans sets everything read: what agents *wrote to be read* (goals, status, reports, briefs) a little larger and more open, a conversation at chat size, and what the platform *knows* (names, states, figures, times) at the interface's sizes. Mono (JetBrains Mono) is what git and tools *name*: SHAs, branches, tool calls. The serif (Newsreader) is now only the program's name in the sidebar, a wordmark. Until December 11 the serif was a third voice for what agents and the owner wrote; the owner rejected it for machine-generated content (see "The page you read in"), so the distinction between an agent's words and the platform's record is carried by size, leading and place instead of face.
2. **Color says which part of the program.** Each project takes a hue, in OKLCH so every hue is equally light, and its agents' dots, names, lanes, branches and commits draw in it everywhere. The program lead and its own workers draw in ink. The one accent, clay, is kept for the owner: what is ready for them, their own messages, their mark. State moved out of color into shape and motion, since hue now names the project.
3. **Time is the picture.** The program's own activity, drawn from the event log: the pulse on Home, a lane per stream, and a lane in each row of the org chart. One look says whether the program is moving, where, and since when it isn't. This is data that was always in the log and that no view showed.
4. **Layers place the content.** The main pane is the base, the page read on, with the most contrast to its text; the sidebar is a quieter layer beside it. Until December 11 this was the other way round, the content a sheet raised over the sidebar's canvas (see "The page you read in"). Bars that stay put over scrolling content (every view's bar, the agent panel's tabs) are made of the surface they sit on, opaque (until December 11 they were translucent over blurred content).

Within those, the restraint the owner's working hours need: rows on hairlines rather than cards, cards only where something is contained (the agent panel, a proposed project), one indicator per state, a selection bar only on a straight edge.

### An application, not a poster

The same evening the owner judged a sister program's designs to be "applying marketing site design trends to an application", asked whether it had researched "the wrong thing again", pointed at baseline alignment in its rows that several reviewed passes had missed, warned against over-rotating on Material, and asked why Anthropic's and OpenAI's own design languages weren't among the first things looked at. Read against this UI, the four ideas above held, and the way the pages opened didn't. Home led with a landing-page hero: the program's name in a 52 px serif (the sidebar already names it), the goal as an italic tagline, and figures at 34 px. Every other view opened with a serif headline and a paragraph explaining the view. Those are a homepage's moves.

**What was looked at, this time applications in use and the systems behind them:**

- **Claude's apps and ChatGPT,** the most-used agent applications and the nearest kin, matched by eye from the apps, never from their CSS or assets. In both, a conversation's head is a small bar with its title at UI size; long model output is a reading column (Claude's in a serif); the person's own messages sit in a quiet bubble; the steps an agent takes are one quiet line each, folded; and work in progress shows as a shimmer passing along its text, not a badge. OpenAI's Apps SDK guidelines and tokens say it in writing: "Limit variation in font size as much as possible, preferring body and body-small sizes"; body 16 and 14 px, headings 16 to 24, three surface and three text levels, accents only on accents.
- **Design systems, for in-app type:** Carbon's split between a *productive* set for product UI (base 14 px, fixed headings) and an *expressive* set kept for marketing; Primer, whose default page title is 20 px semibold, larger only for titles people wrote, such as an issue's; Atlassian, where page titles in apps are 20 to 24 px and its two largest sizes are "suitable for brand and marketing content"; Carbon's row heights (24 to 64, 40 the default, the toolbar matching the rows).
- **githost's lead's research,** `research/apps-2026-12` on githost's `main`, which read Anthropic's tokens live, Linear's and Figma's redesign write-ups, Things, NetNewsWire, Sublime Merge, Spectrum, Radix, GOV.UK and Apple's HIG, and names the grammar they share: the work is the page and the chrome recedes; hierarchy from weight and color in a tight size range, nothing poster-like where a person works; structure from tone and spacing, not a box per section; color only for meaning; rows as one strong line and one quiet line; identity in an app's small places: the temperature of its neutrals, a face chosen for UI sizes, one accent, one mark for an agent at work. Material was one source among these, not the model.

**What changed:**

- **Every view opens on a view bar,** not a headline: the view's name in the grotesk at 16.5 px semibold, a line of context beside it in the tertiary color ("18 live of 47"), and the view's own controls at its end (the messages' search, whose messages and direction; the repositories as tabs whose mark sits on the bar's lower edge). It stays put over the content on the sheet's material, and its inner column is the page's, so the title starts where the content does. It is the chat's head, which already worked this way, made the system's. The ledes that explained each view ("Who started whom, as the platform recorded it…") are cut: an application doesn't introduce its screens. The one line about what the chosen repository is stays, as plain text above its history, since it tells the owner something about the data.
- **Home leads with the figures, at UI sizes.** The masthead is gone. The figures are a strip of labeled values: the label at 12.5 px, the value at 19 px in tabular figures, a quiet line under it, each cell at its natural width. The goal is the first part of **Standing**, at reading size with who set it and when, since it is what the rest of Standing is read against.
- **A proposed project** is a contained thing: a raised card ringed in clay, its purpose at a reading measure. As a full-bleed clay slab its purpose ran about 150 characters to the line.
- **The canvas is a warm neutral,** not clay-tinted (on December 11 it went further, to a warm grey; see "Color for reading in"). Claude's apps carry their identity in the temperature of their neutrals and keep clay for the few things that are the person's; a peach canvas spent the accent on chrome.
- **Sizes stay inside the UI range.** The largest type in the app is 19 px (20 since "Type, set in real cuts"): a figure's value, an agent's name over its panel, the program's name in the sidebar's serif.
- **Running work shimmers.** A tool call with no result yet, an agent's doing line while its call runs, and "lead is working" in the chat carry a light passing along their text, the one motion that says "under way", in place of a "running" badge. Under reduced motion it is still, in the quieter text color.

**Alignment, checked at 2x in both themes.** Every row with a mark beside text was cropped at 2x and measured: the sidebar's status, the figures, the pulse's labels and marks, Home's Now, Standing, Landed and Decisions, the org chart's rows and panel head, the transcript, the commit rail, the messages' heads, the chat's head. Defects of the kind the owner named in githost were here too:

- **Marks sat off their text.** In Home's Now each agent's dot was centered in its 28 px row while the name sat on the row's first baseline, so the dot hung about 3 px under the name's x-height. The commit rail's nodes were placed 12 px down by hand and sat about 3 px high. The stopped dash was lifted to the top of the dot's box, about 4 px above the x-height. The org chart's lanes sat 1.5 px high.
- **Mono beside text** in a transcript's tool rows was centered, not baseline-aligned, so the tool name sat 1 px above its description.
- **A row's height spaced the wrong things apart:** the 28 px agent row put more space between an agent's name and its own doing line than between that line and the next agent.

The fix is one rule, not a patch per row: **a mark beside text centers on the text's x-height.** A dot, a swatch, a lane or a commit node is an item with no text, so its baseline is its bottom edge; it is aligned by baseline and moved by half its height less half an ex, in the font of the text it sits with (`translate: 0 calc(h / 2 - 0.5ex)`), and the containers that hold one align by baseline. The commit node moved into its subject's first line, pulled back over the rail by margins that sum to nothing. After the fix every crop measured within half a pixel.

**What was rejected:**

- **Keeping the hero and shrinking it.** A smaller name over a smaller tagline is still a homepage's opening; the owner comes to see the program's state, and the sidebar already says which program it is.
- **Home with no bar,** as Claude's empty chat has none. Every other view has one, and the consistency is worth a short bar.
- **Big figures as the identity.** The figures are data the owner reads; at 34 px they were a dashboard poster. Atlassian keeps even its metric type at 16 to 28 px.
- **The controls in a second sticky bar under the view's bar,** as Messages had: two stacked bars over the content is chrome competing with the work.

## The information architecture

Unchanged in shape, derived from the tasks: **Home** (the overview), **Org chart** (the agents), **Repository** (what landed), **Messages** (everything said), **Program lead** (the conversation), each with an icon in the sidebar; **Settings** behind the account control. Every view, tab and filter is a page with a path, rendered by the server for that path:

| Path | Page |
|---|---|
| `/` | Home; `?range=6h\|24h\|all` for the pulse, `?decisions=all` for every decision |
| `/org`, `/org/<agent>`, `/org/<agent>/<transcript\|messages\|goal>` | the org chart, an agent's panel and its tab; `?all` for a whole transcript |
| `/repo`, `/repo/<repository>` | the repositories, the program repository first |
| `/messages`, `/messages/<agent>` | every message, or one agent's; `?q=` searches, `?dir=up\|down\|across`, `?shown=` pages |
| `/lead` | the conversation with the program lead |
| `/settings/<appearance\|program\|session>` | Settings |

An address from when the UI routed by fragment (`/#/org/lead/goal`, `/#/chat`) reaches the same page at its path: the page's head replaces it before anything renders, and a fragment followed from an open page is replaced the same way.

Why the theme lives in Settings > Appearance: choosing System, Light or Dark is a per-device preference set once, so it is the owner's, not the program's, and it costs the always-visible chrome nothing.

## The system

The UI is a design system and the views composed from it. The system is the single source of how the UI looks and behaves: its tokens are every raw value, its components are every pattern a view uses, each built once with its states, and a view arranges them. View-specific CSS is kept to what is genuinely one view's own. How it came to be this, and what it replaced, is under "A design system" below.

### Structure

- `design/` is the system. `design/system.css` is its one entry: it declares the cascade (`reset, tokens, base, layout, components, views, utilities`) and imports the rest in order. Every rule lives in one layer, so the layer order, not specificity, decides between a component and a view.
  - `tokens.css`: every raw value, named for its role.
  - `base.css`: the reset, the elements' defaults, the focus ring, and the type roles.
  - `layout.css` and `Layout.tsx`: the page, a section's head, and the primitives every arrangement is made of (see "Layout").
  - `Shell.css` and `Shell.tsx`: the frame (the main pane, `main`, which every container query answers to) and the sidebar.
  - One CSS file beside each component's Preact module: `Button.css` beside `Button.tsx`, and so on. `index.ts` exports them all.
  - `Library.tsx` and `Library.css`: the library page (see "The library").
- `components/` holds the views, Preact components rendered on the server, and beside them the CSS that is each view's alone (`Home.css`, `Pulse.css`, `Org.css`, `Repo.css`, `Messages.css`, `Chat.css`), gathered by `components/views.css` in the `views` layer. `components/bits.tsx` holds the compositions views share that read the program: `AgentLink`, `Names`, `ModelBadge`, `AgentRow` and `DoingLine` take an agent or a name and hand the system's components what to show.
- `islands/` holds the few components that hydrate; `Appearance.css` beside the color mode's miniature.
- `layouts/App.astro` is the frame every page sits in: it imports the typefaces as static cuts (OFL, from Fontsource, served with the UI), `design/system.css` and `components/views.css`; its inline script applies the stored color mode before the first paint, replaces an old fragment address, and signs the browser in; it renders the sidebar for the page's place and holds Astro's client router.
- `pages/` holds a page per view (see the table above), `pages/library.astro`, and `pages/live.ts`, the stream that says when the program changed. `scripts/` holds the page's two scripts, `live.ts` and `behave.ts`. See "A server-rendered app".

Nothing in `design/` reads the program or the host. A component takes what it shows as props (a name, a hue, a state, a spend already formatted), so the system needs neither the daemon nor `src/server/program.ts`, and moves to a Worker with the UI unchanged. The one host type it names is the agent's state, from `shared`.

### Tokens

Colors are OKLCH, so lightness means the same at every hue, and every color that differs by scheme is a `light-dark()` pair; `color-scheme` picks one. It follows the device unless the owner chose Light or Dark in Settings (`lib/theme.ts`, `localStorage.theme`, `data-theme` on the root). Because a pair resolves where it is used, an element that fixes its own `color-scheme` shows that scheme's colors inside it: the Appearance miniatures and the library's panes are drawn that way.

- **Surfaces:** `--color-bg` (the page, the base layer: near white in light, near black in dark), `--color-bg-chrome` (the sidebar's layer, a step toward the middle: a light grey; a lighter charcoal), `--color-surface` (a contained thing on the page), `--color-surface-overlay` (menus, dialogs), `--color-surface-chrome` (a card raised on the sidebar), `--color-composer` (the composer's box), `--color-float` (a round button over content), `--color-surface-sunken` (wells: a transcript's given turns, code blocks), `--color-code` (inline code, a wash that works on any ground), `--color-surface-owner` (the owner's chat bubbles), the washes `--color-surface-hover` and `-pressed`, and `--color-material`, the page's own color, for bars over scrolling content. Every ground is chroma 0.006 or less at hue 80.
- **Text:** `--color-text`, `-secondary`, `-tertiary` (at least 5:1 on every ground and surface in both schemes, the owner's bubble and the sidebar included), `-disabled`.
- **Lines:** `--color-border` (hairlines), `-strong` (a head's rule), `-hover`.
- **Inverse,** for the primary button.
- **The accent, clay:** `--color-accent`, `-text`, `-soft`, `-border`: what is ready for the owner, and the owner. `--color-highlight`, a clay wash, marks what a search found and the selection.
- **Feedback:** success, danger, focus.
- **Project hues:** an element sets `--hue` (an angle) and `--hue-c` (1, or 0 for ink) with the class `.hued` (`hueStyle` in `design/hue.ts`; components take a `hue` prop and do it themselves), and gets `--color-hue` (marks and lines), `--color-hue-text` (git names and counts, 4.5:1 or better), `--color-hue-soft` (a chosen row) and `--color-hue-wash` (the pulse's areas). A name in ink is the text color; a git name or a count in ink is the hue's own grey. `lib/hue.ts` gives projects their hues in the order they were proposed, from a sequence that spreads them apart and keeps clear of clay and of failure's red.
- **States:** `--color-state-idle`, `-ended`, `-failed`, `--color-owner`; working and starting draw in the agent's hue.
- **The pulse:** `--color-pulse-grid`, `--color-pulse-now`, the lane, label and axis sizes, and the strokes a drawing uses, unitless as SVG takes them.
- **Elevation:** `--shadow-raised`, `-overlay`, `-dialog`, `-composer` and `-composer-focus`, each a hairline and a shadow together, so a raised thing needs no border.
- **Type:** `--font-sans` (Red Hat Text), `--font-mono` (Red Hat Mono), `--font-serif` (Newsreader, the wordmark only); five sizes, `xs` 11, `sm` 12, `md` 14, `lg` 16, `xl` 20; leadings `tight` 1.25 (heads), `snug` 1.34 (meta, 16 on 12), `normal` 1.43 (the interface, 20 on 14), `prose` 1.5 (reading, 24 on 16, and messages in lists), `chat` 1.625; weights 400, 500 and 600, each a loaded cut; tracking for small capitals and for heads; `--mono-scale` and `--code-scale` for mono set inline. See "Type, set in real cuts".
- **Space:** a 4 px grid, `--space-0-5` (2) to `--space-16` (64). **Shape:** radii `xs` to `xl` and `full`; containers soft, marks crisp. **Sizes:** controls (28, 32 and 36), a thumb's target (44), the sidebar, the time and spend columns, the lane, and the rest a part needs.
- **Motion:** `--duration-fast` (hover), `-moderate`, `-slow`, `--duration-pulse`, `--duration-shimmer`; `--ease-standard`, `-out`, and `--ease-spring` (a `linear()` spring that overshoots and settles, for menus, dialogs, a disclosure's chevron and arriving rows). Under `prefers-reduced-motion` durations fall to zero and animations stop.
- **Breakpoints** can't be tokens, since a container query can't read a custom property, so they are a fixed scale, the same everywhere: a page narrower than 480 (a narrow phone), 600 (a phone), 760 (narrow), 1000 (medium: two columns no longer fit). The figures' strip has one of its own, 1100, the width it needs in a row; the frame reads the window once, at 900, to decide whether the sidebar is a column or a bar.

The only raw values outside `tokens.css` are those breakpoints and the pulse's drawing geometry in `Pulse.tsx`.

### Type roles

A view names a role, never a size: the role says what the text is, and the system sets it.

| Role | Set | For |
|---|---|---|
| `t-wordmark` | the serif, 20 Medium | the program's name in the sidebar, the one serif on screen |
| `t-title` | 20 Medium, close | a figure's value, the name heading the agent panel or a proposed project |
| `t-prose` | 16 on 24 | what agents wrote to be read: goals, status, reports, briefs |
| `t-chat` | 16 on 26 | the owner's own conversation with the lead |
| `t-lede` | 16 on 24, secondary, at a measure | a paragraph introducing what follows |
| `t-talk` | 14 on 21 | messages in a list, scanned many at a time |
| (none) | 14 on 20 | the interface: rows, names, controls |
| `t-small` | 12 on 16 | a quiet line in the text's own color |
| `t-meta` | 12 on 16, tertiary | who and when |
| `t-label` | 11 Semibold, tracked capitals | over a part, sparingly |
| `t-kind` | 11 Semibold, clay | the kind of a thing that is the owner's, over it |

And modifiers: `t-secondary`, `t-tertiary`, `t-hue`, `t-accent`, `t-danger`, `t-success` (color); `t-medium`, `t-strong` (weight); `t-num` (tabular figures); `t-mono`; `t-truncate`. Heads lead by weight within the interface's sizes: a view's name in its bar at 16 Semibold; a section's head at 14 Semibold over a strong rule the section's rows continue from; a part's head at 12 Semibold. Nothing in the app is set larger than 20 px. Paragraphs are left-aligned; the one centered thing is an event in a conversation (a goal the owner set).

### Layout

Every arrangement is made of a few primitives, so a view says what it wants (these, one under another, a step apart) instead of writing a flex rule of its own.

- **Page** (`page`, `wide`): a view's content column under its view bar. **ViewBar**: what the view is, a line of context, and its controls, sticky and opaque on the page, its inner column matching the page's (`page`, `wide`, `chat`); `fill` lets its controls take the rest of the bar.
- **Section**, **SectionHead**: a part of a page under its head, its name, an aside on what it shows, its controls at the end, over the strong rule. **PartHead**: a part within a section, its name in Semibold at 12 with its source beside it or `below`.
- **Stack**: things one under another, a step of the space scale apart. **Cluster**: things side by side on a baseline, or centered, wrapping where asked; `inline` makes it a span in a line of text. Children of a cluster take `u-grow` (the room left) or `u-none` (their own width).
- **Columns** (`even`, `main`, `detail`, `nav`): two columns that stack when the page is too narrow. `detail`, a list and the detail of what is chosen in it (the org chart), keeps them side by side longest, so choosing a row always shows its detail.
- **Split**: content and its act at the end, the act under it on a phone (a proposed project). **Actions**: a form's acts at its end, its status at the start.
- `measure` (a reading measure) and `measure--form`; `hang`, a line set under a row's name past the row's mark.

### Components

Each has one state vocabulary: hover, active (pressed), focus-visible (the ring), disabled, and selected or current where a choice is shown, with one indicator per state. Each takes `data-demo` (`hover`, `active`, `focus`) where it has such a state, so the library can hold the state still.

- **Button** (`secondary`, `primary`, `ghost`, `text`, `danger-quiet`, `danger`, `float`; sizes `sm` and `md`), **IconButton**, **LinkButton**; **Icon**, line drawings on a 16-unit grid.
- **Name** (an agent, a stream, a repository: Medium, never broken at its hyphens, a link where it goes somewhere; in its project's hue, or `owner` in clay, `quiet`, `mono`), **Sha** (a SHA in its author's hue), **Link** (underlined; `external` with its icon).
- **Badge** (neutral, `accent`, `success`, `danger`, `model`, `count`; a model is an outlined name, never a color, since hue belongs to projects).
- **Mark**, a small shape beside text (dot, square, ring, dash, diamond, the pulse's area; in the hue or a tone; `breathe` for work under way), **StatusDot** (an agent's state as a mark: working filled and breathing, starting a ring that breathes, idle a ring, stopped and retired a faint dash, failed a red diamond, carrying the state's name) and **Swatch** (a project's square). Every mark beside text centers on the text's x-height, through its baseline; see "An application, not a poster".
- **Card** (`accent`, ringed in clay; `chrome`, raised on the sidebar's layer; `sm`; `panel`, a column with **CardBody**, a sticky **CardBar** and a **CardScroll**; with `href` the whole card links, and a linked card is something ready for the owner, so its hover ring is clay).
- **List** (rows on hairlines; density `tight`, `dense`, `compact`, `normal`, `loose`, `roomy`; `inset` to a card's edge; `found` marks what a search found in place), **ListRow** (`owner`, a clay rule at its edge, for what passed between the owner and the program; `arrives`, settling into a live list), **ListDay** (a day as a head over its rows, with the strong rule), **ListFoot**, **Entry** (something that happened at a time: the time in a column so a log's times line up, the head beside it, a body under it).
- **Tabs** (a flat bar on the straight edge; `bar` sets them in a view bar), **Segmented** and **SegmentedLinks**, **NavList** (the current place a pressed wash on whatever layer it sits on), **ChoiceCards**, **MenuButton** with **MenuPanel** and **AccountLabel**, **Avatar**.
- **Field**, **TextInput** (`narrow`, `sm`; invalid draws its edge in red), **TextArea**, **Select**, **Search**; **Setting** and **SettingsGroup** (`apart`, the last resort under a rule of its own); **Dialog** and **DialogPanel**.
- **Composer** and **ComposerNote** (its own opaque box floating over the conversation; the same box holding a note while there is no lead to write to), **Callout**, **Empty**.
- **Meter** and **MeterBar** (spend in ink, a reserve lighter), **Key** (what a drawing's marks mean), **Figures** and **Figure** (a strip of labeled values at their natural widths, wrapping to three and then two a row).
- **RichText** and **InlineText**, **Expandable**, **Disclosure**, **CodeBlock**, **Time**; `.shimmer`, a light passing along text whose work is still running.
- **Conversation** (`page`, the owner's own, at chat size; `panel`, an agent's, in a card) with **TurnText** (the side whose conversation it is, as text on its ground), **TurnBubble** (the other side, in a bubble on the right, under who sent it), **TurnEvent** (a goal set, centered), **TurnTime** (where it resumed after a pause), **TurnStatus**, **TurnMore** and **TurnTool** (a tool call as one folded mono line).
- **Rail** and **RailItem** (a history as a line of nodes in their authors' hues, a merge a ring).
- **AgentRow** (an agent as one line: state, name, role, model where unusual, lane, spend in a fixed column; as a link the whole row, washing on hover and taking its hue's soft wash when chosen), **Doing** (what it is doing, hung under its row or standalone), **Lane** (its activity as a strip).
- **Sidebar**, **SidebarSection**, **SidebarNote**, **SidebarFoot**: the chrome, as a bar and a drawer narrower than a desk.

`components/Pulse.tsx` holds the **Pulse**, a chart drawn on the server, and the **AgentLane** it computes for a row; `lib/pulse.ts` folds the log into working spans, landings and the owner's exchanges with the lead.

### The library

`/library`, reached from the account menu ("Design library"), shows every component in every state it has, each specimen twice, side by side, under a light and a dark pane. A pane fixes its own `color-scheme`, so every token inside it resolves as it would on a page in that scheme, and it is a container, so a component in it answers to the pane's width as it would to a page's. It begins with the tokens themselves (the grounds, text and lines, clay and feedback, the project hues, the type roles, the space scale, radii and elevation). It is drawn from the system alone with made-up data, needs no program, and renders signed out, so it is the place to review a change to the system: the owner's, and any agent's working on the UI. A change to a component is checked there, in both schemes, before the views.

### What an agent is doing

`lib/doing.ts` answers it from two sources and takes the newer: the transcript (the last tool call, named by its description, or the last thing said; a call with no result yet is running) and the event log (the last thing done on the platform). A path in a tool call shows its last three parts. A working agent quiet for over ten minutes reads "quiet since" in clay. The server reads the transcripts as it renders a page, the daemon parsing each file again only when it has changed, so a live agent's line is as fresh as the page's last refresh.

### Rules

What tends to keep the system whole, and why:

- **A view composes; it doesn't style.** A view uses the system's components and primitives, and writes CSS of its own only for what is its alone (a chart's geometry, the chat's floating composer, the org chart's tree, Home's reordering in one column), in the `views` layer beside it, with a comment saying why it is the view's. A look a view needs that the system lacks becomes a component or a variant in `design/`, and then the library shows it.
- **Style attributes carry data only:** a hue, a meter's share, a span's extent, a token the library displays.
- **Every state a view can be in gets a decided rendering:** loading, empty, live, something ready for the owner, finished, failed, signed out. Until the log arrives no view claims the program is empty; it says it is reading the record. Counts never say zero out loud.
- **Everything the owner can see has an address,** a path the server renders.
- **Terms are the platform's own:** working, idle, stopped, retired, failed; project lead, worker; landed, pushed, merged.

## Chrome

- **The page and the sidebar:** every view is on the page, the base layer; the sidebar is a quieter layer beside it, told apart by tone alone. Changing views cross-fades the page (Astro's client router, with view transitions); a change within a view (another agent, tab or range) swaps in place.
- **Narrower than 900 px** the sidebar is a bar over the page: the program's name and the lead's state, and a menu button (a clay dot on it when something is ready for the owner) that opens the rest, the navigation, Ready for you, the spend and the account control, as a drawer from the left over a scrim. The drawer is a native popover, so it opens, closes on Escape or a tap outside, and goes with the page it was opened on, without a script. Its rows are 44 px, a thumb's target.
- **Brand and status:** the program's name in the serif, and under it the lead's state; "Reconnecting…" or "Not signed in" where they apply.
- **Navigation,** with icons drawn on the system's 16-unit grid: Home, Org chart (the live count), Repository, Messages (the count), Program lead (a clay count of the lead's messages the owner hasn't answered).
- **Ready for you,** cards raised on the sidebar's layer (`--color-surface-chrome`), each kind named in clay. **Foot:** the spend meter, then the account control.
- **Reconnecting:** while the live stream is down the status line says "Reconnecting…" in place of the lead's state.

## Per view

- **Home.**
  - **Figures,** under the bar: the program lead's state, live agents (by state), spent of the budget (with its bar), what landed on a deliverable's `main` in the last 24 hours (and in all, or "nothing on a deliverable yet"), and the work (model requests, agents started, tokens written), each a label, a value at 20 px Medium and a quiet line, at its natural width. They appear once a lead exists.
  - **Proposed projects,** each a raised card ringed in clay, its purpose at a reading measure and "Approve $N".
  - **Pulse:** a lane per stream, each label sitting on its lane's baseline, the lead's own and then each project in its hue: a step area of how many of its agents were working, over the last 6 hours, 24 hours or the whole run (24 hours by default on a run longer than a day, else the whole run), on a shared scale stated in the key; a mark on the lane for each landing on a deliverable's `main` (the program repository's `main` moves with every record the lead curates and would bury them); and above, a lane of the owner's messages to the lead (clay) and its reports (rings). Under the pointer, a line, the time, and how many of each stream were working at that moment; otherwise each label says how many are working now. Each label links to the stream's lead.
  - **Standing** (left): the lead's goal, with who set it and when; the lead's `STATUS.md`, its opening state and newest section in one clip; its last report to the owner, with "reply"; the owner's last message to it.
  - **Landed** (left): each repository's `main`, deliverables first, its four newest commits, SHA and author in the author's hue.
  - **Now** (right): each stream under its name, purpose and spend; each live agent with its doing line; those that finished named on one line ("Also finished: …"), so a long run reads as who is at work. With nothing live, titled **Agents**, every agent with what it did last.
  - **Decisions** (right): events as sentences about decisions, newest first, names in their hues.
  - Below about 1000 px of page the columns become one, Standing, Now, Landed, Decisions; below 1100 the figures wrap to three columns.
- **Org chart:** the bar says how many agents are live of how many there are. The tree under the owner, each row its state dot, name (in its hue), role for leads, model where it is an exception, its activity lane over the last day (or the run), and spend; lanes and spend line up down the tree whatever the depth, and each project's subtree hangs from a spine in its hue. The selected row takes its hue's soft wash and is scrolled into view when chosen from elsewhere. The panel beside it: a kicker with the role and project, the name, state and model, whom it reports to and leads, **Now** or **Last**, the spend meter, when and by whom it was started, and its session. Then **Transcript**, **Messages** (newest two hundred) and **Goal and brief**. The transcript reads as a conversation, as Claude's apps and ChatGPT set one: oldest at the top and the newest at the bottom, where the panel opens; the agent's own turns are text on the panel, unnamed, since they are all its own; what came in is the other side, in bubbles on the right under who sent it ("Brief from lead", a sender's name for a message the program delivered, "owner" for what was typed into its session, "Goal"); each tool call is one compact mono line, folded, a running one shimmering; and times are quiet, one centered where the conversation resumed after twenty minutes or more, and each turn's own on hover. The newest sixty show, with "Show N earlier" at the top. Until December 11 it ran newest first with "<name> said" and a time over every turn, which broke the most widely understood interface there is. Under 1000 px of page the tree and the panel stay side by side with shorter lanes and no role words, so selecting an agent always shows it; under 720 they stack, the panel first when an agent is chosen by its address.
- **Repository:** the repositories as tabs in the view bar, named in mono, and one line on what the chosen repository is. `main` as a rail of commits, newest first: a node per commit in its author's hue, a merge as a ring, the subject, then the SHA, the author, the time, and, where a push landed it, who landed it (left out when it was the author) and whom the platform told. Branches: open ones grouped as project branches (each stream's working record), proposals and others, each with `+ahead −behind`, its tip's subject and the message that reported it; merged ones folded into one line. The repository API now computes every branch's distance in one `for-each-ref` pass, which brought githost's 257 branches from 12.5 s to 0.13 s.
- **Messages:** newest first under day headings, a hundred at a time with "Show 100 older". The view bar holds the controls, each part of the address: search over the text (`?q=`, the page updating in place as the owner types, with the count found, and each match marked in place through the CSS Custom Highlight API, so the text is never rewritten to mark it), whose messages (everyone, or one agent, `/messages/<agent>`), and the direction (`?dir=`), each with its count. On a phone the controls take a row under the title and the bar scrolls away with the page. Each message: the time, sender, a direction arrow, recipients, all names in their hues; the text in the conversation role, clipped at eight lines. What passed between the owner and the program is marked by a clay rule at its edge.
- **Program lead:** as chat apps set a conversation, at 16 px on a 1.6 leading. The lead's messages are text on the page; the owner's are bubbles on the right; a goal the owner set is a centered line under "You set its goal". Its view bar is titled "Program lead", like every view's at the page's left edge, with the lead's state, name and state word beside the title and (where it is the exception) its model, and "Open in Remote Control" at its end. Until December 11 the bar held only the lead's name and state, in the conversation's centered column, where at a desk's width they floated in the middle of the bar, attached to nothing. Times are quiet, as in the transcript: one where the conversation resumed after a pause, each turn's own on hover; "Via X" stays under a message a tool sent for the owner. The composer is an opaque box floating over the end of the conversation, Message or New goal; with no program lead yet the same box holds a note instead. Scrolled up, a round button over the composer goes back to the latest turn.
- **Settings:** Appearance (three cards, each a miniature of this UI, page and sidebar, drawn with the real tokens under a fixed scheme), Program (the limits, editable, figures with separators) and Sign-in and sessions, as before.
- **Sign in:** a browser the daemon refuses sees how to sign in, in place of every view: run `pnpm ui` on the daemon's machine, which opens the UI signed in (`--print` for another browser), and that the sign-in lasts across restarts until the owner signs out. A browser whose token the daemon no longer holds is told so. Settings stays reachable.

## Verified

The revision that night: every view in both schemes at 1440 × 900 and 1100 × 860 against a snapshot of githost running (52,411 events, 47 agents), and Home against milestone 4 cut with two projects proposed, built and served by the replay; every row with a mark beside text cropped at 2x and measured. `pnpm typecheck` and `pnpm test` pass.

Before it: Each view in both schemes at 1440 × 900 and 1100 × 860 against githost, milestone 4 whole, milestone 4 with two projects proposed, milestone 4 with a report ready for the owner, and a program with nothing but its settings. Driven by pointer and keyboard: the pulse's hover reading and its ranges; the account menu opening on Enter and closing on Escape with focus back on its button; a message search narrowed to one agent by address; an agent chosen by address at 1100, its panel beside the tree. `pnpm typecheck` and `pnpm test` pass. No console errors.

## Cuts

- **No creating programs from the UI.** The owner API creates a program; Home offers starting the lead once one exists.
- **No live transcript streaming.** The panel refetches as events arrive.
- **No graph drawing for the org chart.** An indented tree with lanes carries structure and activity at any size.
- **No per-turn spend chart.** The pulse shows activity; spend by time would be a second chart for a question nobody has asked yet.
- **No tail of a transcript** from the API; the UI keeps the end of the whole.
- **No Markdown beyond what agents use.**

## Serving

The owner's port serves the API and the pages from one origin, the pages rendered by the daemon in its own process (see "A server-rendered app"). For design work, `AP_API=<owner url> AP_TOKEN=<token> astro dev` renders the pages from that daemon through its owner API, with `/api` proxied and signed in, so the page reloads as its CSS and components change.

**Reviewing on real data.** `node fixtures/review-ui.ts --from <program root>` starts a daemon on a copy of a program's record: its event log through a read-only SQLite backup, its repositories copied, its agents' transcripts linked from a home folder of the copy's own. Every agent is played by a script that returns at once, so the agents that were live resume and go idle, and with the scripted backend the only one, no Claude session can start. It prints the owner token; a headless browser signs in with it as a bearer header. The copy is deleted when it stops.

**Replay removed (December 11).** A replay server (`packages/daemon/src/replay.ts`, `pnpm replay`) served recorded event logs to the UI, and the UI grew a mode for them: a "Recorded" badge, "A recorded run" notes in the chat and Settings, read-only limits, a `?static` load, and a clock that stopped at the log's end. The owner never asked for it and had objected to it: a UI for a running program has no business showing recorded runs, and every view carried states for a case the owner never meets. All of it is gone; the UI is reviewed on a real daemon, as above.

## Conversation in the sans (December 11)

The owner, on seeing this UI beside githost's round-3 designs: "These are much better. They at least have a point of view. You overuse the serif text, perhaps, in like the chat conversations. … in a chat interface, it's just weird." A serif reads as a letter: right for what is written to be read (a goal, a status, a report, a brief), wrong for turns in a conversation, which every chat app sets in a sans. So the chat with the lead, its composer, Messages' bodies, a transcript's turns and the lead's last message on Home take a conversation role, `.t-talk`: Funnel Sans at 15 px (14 px in lists of many), at normal leading. The serif keeps the goal, the status, reports and briefs. Checked on githost's live log through the replay server, with screencast frames (E26).

## Color for reading in (December 11)

The owner, on the colors: "the warmish red, there's an interesting idea there, but it just isn't quite easy on the eyes"; "Don't make somebody read over a gradient"; "this isn't a marketing site … you can be more neutral … You can have a strong visual language and brand identity without turning the whole fucking app into a marketing site." Looking at the views with that in mind, the clay was in two places it had no job: tinting the canvas, the sidebar and the owner's bubbles a pinkish tan (chroma 0.013), and the accent itself at a chroma (0.15) that glowed against them, most of all as five clay slabs stacked under Ready for you and as the bright peach of the owner's name in dark. The dark theme was brown-black, with near-white text on it.

**How it was judged.** On githost's own log through the replay server (the whole run, and a cut at the moment five projects were proposed, so Ready for you and the approval cards were full), Home, the org chart with the lead's panel, Messages, a search in Messages, Repository, Settings and the chat, recorded and with a composer, in light and dark at 1440 × 900, captured as screencast frames (E26). Candidates were laid side by side on the same screens; contrast was computed for every text color on every ground.

**Tried:**

- **Warm grey** (chroma 0.003 to 0.004 at hue 75 to 80) with a whiter sheet (0.992) and a darker dark (0.2): neutral and calm, but the sheet was close to the "glaring white" the owner named in githost, and the dark close to black under bright text.
- **Pure grey** (chroma 0): indistinguishable from warm grey at a glance, and colder beside the serif and the clay; the trace of warmth costs nothing.
- **Bone** (chroma 0.006 at hue 92): warmth leaning yellow instead of pink. It read as aged paper, the same problem in another hue.
- **The same grounds a step softer:** the sheet at 0.978, the canvas at 0.935; the dark sheet at 0.245 on a 0.195 canvas. Chosen.
- **The clay, three ways, on the proposals cut:** as it was (0.6 / 0.15 at 42); softened (0.575 / 0.115 at 40, and 0.7 / 0.095 at 45 in dark); and a deeper terracotta (0.54 / 0.1 at 35). The terracotta read brown-red, losing the clay. The softened clay keeps the hue and stops glowing. Chosen.
- **Ready for you** as a clay fill, softened, and as cards in the sheet's color with the kind in clay: the fill, five deep, still read as a stack of warnings, worst in dark. The cards in the sheet's color are things the owner can take up, and the clay word says whose they are. Chosen.

**What was decided:**

- **Grounds are a warm grey,** every one at chroma 0.004 to 0.006 at hue 80: in light an off-white sheet (0.978) raised on a grey canvas (0.935); in dark a soft charcoal sheet (0.245) on a deeper one (0.195), text at 0.93, not white. Text and lines take the same near-neutral. The identity stays in the type, the project hues, the pulse, the sheet on its canvas, and clay where it marks the owner.
- **Clay is for the owner, at moderate chroma:** the owner's name and mark, the owner's messages to the lead along the pulse, the rule beside the owner's messages, the ring around a proposed project, a proposed project's badge, the kind on a Ready for you card, "quiet since". The pulse's "now" line, which isn't the owner's, moved to ink.
- **A search's marks** were the clay's soft fill, which the softer clay made too pale to scan for; they are now `--color-highlight`, a clay wash at a quarter strength with the text at full ink, also used for the selection.
- **The project hues spread evenly** over the arc they may use, 150 to 350 (the sequence is now 245, 150, 315, 210, 350, 280, 180, …). githost's collab and design had both been green (160 and 178); they are now 30 degrees apart.

**Gradients, all removed:**

- **A long message's fade** before "Show all" (`.expandable__clip[data-long]`, a mask): the clip is now a line clamp, which counts lines through paragraphs and lists, so the text ends on a whole line with an ellipsis.
- **The chat's foot** (`.chat__foot`, a gradient from the sheet to transparent over the conversation): now the sheet, opaque, above a hairline, as the view bar is at the top. (Later that day the strip went too: the composer is its own box floating over the conversation; see "The page you read in".)
- **The view bar and the agent panel's tabs,** translucent over blurred content: the title was read over a smear of the text under it. They are opaque now, the view bar the sheet's color, the panel's tabs the panel's.
- **Kept:** the shimmer on running work paints the text itself with a passing light between the secondary and primary text colors; no text sits over it, and every point of it reads at AA. The dialog's scrim still blurs the page behind it, which no one reads while the dialog is open.


## The page you read in (December 11)

The owner, on the reworked palette: "Good. It's looking more refined and polished. The chat view is a bit too low contrast, though. The designer seems to have it backwards. The sidebar is the higher layer, the lower contrast layer. That's the trend. And the main content is the higher contrast layer." Then, with screenshots of the Claude app on iPad in both schemes: the main pane is the most contrast to its text in both, the side pane the less. On the chat's composer, in substance: a shadowed box inside an opaque strip with a hairline above it breaks how every modern AI chat works; it should overlay the content. And on the serif: "I don't like the serif text for content. It's one thing, I know that serif texts are making a comeback, but not for like machine generated content like that."

**What was backwards.** The content sat on a raised, shadowed sheet over a canvas, and the sidebar sat on the canvas: the chrome was the base and the content the thing lifted off it. In dark it was worse than backwards: the sheet (0.245) was lighter than the canvas (0.195), so the conversation had less contrast with its text than the sidebar did. Apple's Liquid Glass, which this notebook cites, says the opposite of what the sheet did: navigation is its own layer, content is what it sits beside.

**What was looked at.** ChatGPT, in the browser in both schemes, read live: the page white in light and black in dark, text 13/13/13 and white, the composer its own box (white with a hairline in light, a lighter grey with no line in dark). Claude's apps on iPad, from the owner's screenshots: the page near white and near black, the sidebar a light grey and a lighter charcoal, the composer a rounded opaque box floating over the conversation with the turns continuing behind and below it, a round "latest" button just above it when scrolled up, and no band, line or fade anywhere behind it. Linear, from its redesign as this notebook already describes it, does what this UI did, the content raised on an inset panel; it is the one admired app on that side, and the owner's call is the other. Matched by eye; nothing taken from any of them.

**What changed:**

- **The page is the base layer.** The main pane fills the window beside the sidebar at `--color-bg`: near white in light (0.993), near black in dark (0.205), the most contrast with its text of anything on screen (text 0.2 in light, 17.8:1; 0.955 in dark, 15.7:1). No inset, radius or shadow: it isn't lifted off anything.
- **The sidebar is the quieter layer beside it,** a step toward the middle (0.958 in light, 0.252 in dark), told apart from the page by tone alone; its links stay in the secondary text color, so the eye goes to the page and finds the chrome when it looks for it. The current place is a pressed wash rather than a raised tab of the sheet, since there is no sheet; Ready for you cards are raised on the layer in `--color-surface-chrome`, lighter than it in both schemes.
- **Contrast up across the board:** text, secondary and tertiary all darker in light and lighter in dark; every text color is 5:1 or better on every ground, bubble and sidebar included, in both schemes (computed for every pair, and looked at).
- **The chat reads at 16 px** on a 1.6 leading, the size every chat app sets, with the composer's text the same. The owner's bubble is a clear step off the page (0.944 on 0.993; 0.292 on 0.205) with the text at full ink. Inline code is a wash (`--color-code`), so it reads the same on the page and in a bubble; as the sunken ground it was a black chip inside a dark bubble.
- **The composer floats.** The foot is now the last thing in the conversation's scroll, stuck to the bottom: at rest it sits after the last turn, so the end always clears it without measuring anything; scrolled up, the turns pass under its box. The foot has no ground, line or fade; only the box is opaque, so nothing is read through it, and text shows in the gap under it as it does in Claude's apps. The box's edge is a hairline a shade off the page and a wide, faint lift, felt more than seen; focus deepens the hairline instead of drawing a blue ring around a chat box. Where there is nothing to write to, the same box holds a note (`ComposerNote`) instead of a callout in a strip.
- **A way back to the latest turn:** scrolled up more than 240 px, a round raised button (`Button` variant `float`, 36 px) sits centered just over the composer.
- **The serif is off all content.** Goals, status, reports, briefs, a proposed project's purpose, the agent panel's goal and brief, a goal set in the chat, ledes: all Funnel Sans. What agents wrote to be read takes `t-prose`, 15.5 px on a 1.6 leading, a little larger and more open than the interface around it; a goal in the agent panel is 16.5 px. Weight stays regular in running text: a six-line goal at medium weight read as shouting. The italic serif is no longer loaded.
- **The wordmark keeps the serif.** The program's name at the top of the sidebar is the one serif on screen; it is a name, not content, and on the quieter sidebar it reads as a mark, the way an app's wordmark does, rather than as a leftover.

**Rejected:**

- **A floating, inset sidebar** (a rounded panel with margins, as macOS's newest sidebars float): it would make the sidebar a second raised object competing with the page, and both references the owner sent show a sidebar that is simply a different tone, full height.
- **Pure white and pure black,** as ChatGPT uses: a trace of warmth costs no contrast (0.993 and 0.205 are within a hair of the extremes) and keeps the identity the palette pass found.
- **A sidebar darker than the page in dark,** as ChatGPT and claude.ai on the web do: it makes the sidebar the deepest thing on screen, and with bright text on it, the highest contrast, which is the inversion the owner named.
- **Medium weight for goals:** in the sans at reading size it turned a paragraph into a heading.

**How it was judged.** githost's live log exported to JSONL at 59,297 events and served by the replay server; Home, the org chart (the lead's transcript and a worker's goal and brief), Messages, Repository, Settings and the chat, at rest and scrolled up, recorded and marked live in the browser so the composer shows (empty, and with text typed), at 1440 × 900 and 1100 × 860, light and dark, captured as screencast frames (E26). `pnpm typecheck` and `pnpm test` pass.

## Body weight (December 11, reverted)

The owner found body text "weirdly heavyweight", and the normal weight was set to an interpolated 360 in light and 330 in dark. That was the wrong cure: the heaviness was the face (Funnel Sans is dense at its Regular), and a weight between two designed cuts is no cut at all. It was reverted that evening, with the face itself replaced; see the next section.

## Type, set in real cuts (December 11)

The owner, plainly: the typography had looked bad because type hierarchy and typesetting were thrown out. A variable font belongs to a display face or a logo; an application's body text is set in a family's designed cuts, Regular, Medium, Semibold, Bold, as type has been for centuries. Body text was heavy, and the serif was wrong for machine-written content.

**What was wrong.** Three variable faces, and body text in interpolated weights. Ten sizes in half-pixel steps (10.5, 11.5, 12.5, 13.5, 14, 15, 15.5, 16, 16.5, 19 px), several too close to tell apart: prose at 15.5 beside talk at 15. A section's head the same size and weight as the view's name, so nothing on a screen said which of the two led. Every agent's name in Semibold, the heaviest weight spent on the most common thing on the page, so rows of names outweighed the heads over them.

**What was looked at.** IBM Carbon's productive type set, built for product UI: body 14 on 20, labels 12 on 16, heads 14 and 16 Semibold and 20 Regular, two weights. Apple's macOS type: body 13, and the headline is the body's size in bold, so a head leads by weight, not size. Claude's apps and ChatGPT: the interface at 14, a conversation at 16 on a leading of about 1.6. Linear: names in Medium, the interface small and even. Primer: body 14, a page title 20 Semibold. What they share: a handful of sizes a clear step apart, Regular for reading, a heavier cut for the few things that head others, and size held to the interface's range.

**Body faces compared,** each set in this UI with static cuts on githost's own data (a long message in the chat, Home's Standing and Now, the org chart's panel, Messages), side by side at full size in light and dark, then the finalists at 2x:

- **Funnel Sans,** at its static Regular: still the darkest and densest of all twelve. The heaviness the owner saw was the face.
- **Inter, Geist, Public Sans:** large and wide, medium-dark at Regular; Inter is also the default of the look this UI set out to avoid.
- **Atkinson Hyperlegible Next, Instrument Sans:** dark and tight in paragraphs.
- **Fira Sans:** humanist and readable, but darker than the finalists.
- **Hanken Grotesk, Figtree:** light, but small on the body and thin at 12 px.
- **Source Sans 3:** light and even, but small for its size: at 16 px it sets like 14.5, so it would need sizes off any sensible scale.
- **IBM Plex Sans,** the runner-up: crisp, with true tabular figures, the face Carbon's scale was made for. Beside the winner it is firmer in dark, and its engineered details (spurs, angled terminals) add texture to dense rows.
- **Red Hat Text, chosen.** Drawn as the text-size member of a family whose display member is separate, so its Regular is made for paragraphs: open, the lightest and most even color of the twelve in both schemes, without reading thin at 12 px. Its figures are proportional in running text and tabular where the UI asks (`tabular-nums`), with the comma and period staying narrow, so "$2,032.30" doesn't come apart as Schibsted Grotesk's did. Static cuts from 300 to 700; the UI loads 400, 500 and 600.

**Mono,** compared on branch names, SHAs and tool calls: JetBrains Mono (the previous one), IBM Plex Mono, Red Hat Mono, Source Code Pro, Geist Mono, Commit Mono, Fira Mono. At 13 px they differ little in a list. Red Hat Mono is chosen because it is drawn on Red Hat Text's skeleton, with the same x-height and color, so a SHA inside a sentence reads as a name in it rather than a different voice; JetBrains Mono's tall, narrow letters made inline code jump. It loads 400 and 500, at 0.92 em inline and 0.88 em in rich text's code.

**The wordmark keeps a serif.** Newsreader Medium, a static cut, at 20 px, compared with Newsreader Semibold, Red Hat Display Semibold and Bold, and Red Hat Text Semibold. Set in a sans, the program's name read as a heading, one more head in the sidebar; in the serif it reads as a name, a mark, set apart from everything the program writes. It is the only serif in the app, and nothing machine-written is set in it.

**The hierarchy:**

| Size | Leading | Role |
|---|---|---|
| 11 | 16 | small capitals over a part (Semibold, tracked 0.05 em), badges, a chart's axis |
| 12 | 16 | meta (who and when), hints, the quiet line under a row, a part's head in Semibold |
| 14 | 20 | the interface: rows, names, controls, a section's head in Semibold; messages in a list at 21 |
| 16 | 24 | reading: goals, status, reports, briefs; the chat at 26; a view's name in Semibold |
| 20 | 25 | a figure's value, the name heading the agent panel or a proposed project (Medium), the wordmark |

- **Weights for roles.** Regular for everything read and for the interface. Medium for names (agents, streams, a proposed project, the agent panel's head), controls, the current place in a list, and figures. Semibold for heads: a view's name, a section's, a part's, and small capitals. A commit's subject and a setting's name went to Regular: a list of subjects in Medium read as a column of heads, and in Settings the names outweighed the section they sit in. `font-synthesis: none`, so no weight the browser draws by smearing a lighter cut ever shows: a mono head falls to the mono's Medium.
- **A head leads by weight before size.** The view's name is one step up from the text; a section's head is the text's size in Semibold over a strong rule; a stream's name inside a section is Medium, a step below the section's head it sits under. Before, the stream's name and the section's head were the same.
- **Reading text gets reading leading and measure:** 24 on 16, at most 72 characters; the chat 26 on 16, as chat apps set a conversation. The interface's lines are 20 on 14, close enough that a row with a quiet line under it reads as one thing.
- **Goals the lead replaced** are at the list size in the secondary color, under the current goal at reading size, so the current one leads.

**How it was judged.** A real daemon on a copy of githost's record (`fixtures/review-ui.ts`), with `astro dev` in front of it while the CSS changed; candidates injected as stylesheets of static cuts and captured as screencast frames (E26), every view in light and dark at 1440 x 900, the faces compared in crops at full size and at 2x. `pnpm typecheck` and `pnpm test` pass.

## A server-rendered app (December 11)

The UI was one Astro page holding the whole app as a single `client:only` Preact island: hash routing in `App.tsx`, and a client copy of the program, folded from the whole event log the page streamed in, from which every view rendered in the browser. The charter asks for an Astro UI, and the owner saw an SPA in Astro's clothing. Astro is server-first: pages render to HTML on the server from the data, ship no JavaScript by default, and hydrate islands only where something is interactive. The daemon already holds the program's state, so the server that renders the pages is the daemon.

**What it is now:**

- **Each view is a page with a path** (the table under "The information architecture"), rendered on the server: the layout, the sidebar with the current place marked, the navigation, and every view's content are HTML from the server. The views are the same Preact components, rendered to strings; nothing of the program is sent to the browser but the page.
- **The daemon renders them, in its own process.** `astro build` with a small adapter in the repository (`packages/ui/adapter/`) produces `dist/server/entry.mjs`, exporting `render(request, locals)`, beside `dist/client/`, the static assets. The daemon imports the entry from its snapshot of the build and calls it for every page request, with `Astro.locals` holding an `OwnerSource` (in `shared`): the store's state, the log (held in memory, read from SQLite once and followed after, since every page reads it), the transcripts on this machine (parsed once per file change) and the repositories (read again only after a push changes one), and who is asking. No second server, no port of its own, no copy of the state: the page is rendered from the same state the daemon enforces limits against. The build bundles every dependency, so the snapshot in the program's folder runs as it is.
- **Islands only where something is interactive:** the composer (`LeadComposer`), approving a project (`Approve`), starting the lead (`StartLead`), the limits form (`LimitsForm`), the stop confirmation (`StopProgram`), the color mode (`Appearance`), and the account menu (`Account`). Their props are a name, a budget or the limits; none holds the program. They act through Astro actions (`src/actions/`), which run on the server and call the same operations the owner API runs, so a refusal comes back with the platform's reason.
- **The rest is a little script, not islands:** `scripts/behave.ts` opens a long message (the server renders the clip and its toggle; the script shows the toggle only where the text runs past its lines), keeps a conversation at its newest turn, reads the pulse under the pointer (the server puts each stream's per-bin counts in the page), searches the messages in place, and signs out. Every handler is delegated from the document, so it holds across page swaps and refreshes.
- **Navigation is Astro's client router** (`<ClientRouter />`): a link loads the next page from the server and swaps it in with a view transition, the main pane cross-fading and the sidebar still; back and forward work as in any site; a deep link or a reload is an ordinary page load.
- **Live updates are the server's pages again.** `pages/live.ts` streams the log's newest sequence number when the program changes, at most about once a second; `scripts/live.ts` answers by fetching the page it is on and morphing the window's page into it with idiomorph, as Turbo 8's page refreshes and Phoenix LiveView do. What the owner is reading, typing, scrolling or has opened stays put: an island keeps its state when its props are unchanged, and while it is in use (focused, holding an unsaved change, or with a dialog open); attributes the page's scripts own (`data-ui-*`, a disclosure's `open`) are left alone. The stream and the script run once per window, so a page change neither reconnects nor refetches anything but the page. A 30-second tick keeps "4m ago" true when nothing changes.
- **Pulse** is drawn on the server in its own units, 330 bins stretched to the plot's width (the window's width isn't known there): its areas in a nested SVG scaled to the plot, its lines kept a hairline wide, its marks and ticks placed by percentage, its range an address. The time axis is spaced for a desk; narrower, alternate labels drop.

**One seam to the host.** The platform is to be rebuilt as a service (`notebooks/architecture.md`), its UI on Astro's Cloudflare adapter rendering from a Program Durable Object, the owner signed in by a cookie on the Worker's own HTTPS origin. So everything the pages read and do goes through one server-side module, `src/server/program.ts`: `programOf(locals)` gives who is asking, the view of the program, the repositories, files and transcripts, the live stream's response, and the owner's acts. Pages, the `/live` endpoint and the actions import nothing else of the host's. On a Worker, that module and the adapter are what change. The browser's side has the same seams: `scripts/changes.ts` is the one place that knows how changes arrive (a server-sent stream today, a Durable Object's WebSocket there), behind `followChanges`, and the sign-in (`components/OwnerSignIn.astro`, `scripts/owner-token.ts`, `public/sw.js`) is the part a cookie would replace.

**How the owner is recognized on a page load.** The token used to live in `localStorage` and go out as a header from the page's own `fetch`. A server-rendered page is requested by the browser's ordinary navigation, which carries no such header. The obvious answer, a cookie, was weighed again and rejected for the reason it was first rejected: a browser sends a cookie for a host to every port on that host, so an agent's dev server on the same machine that the owner opens, or an agent's page that loads anything from that port, would receive the owner's token, and with it the owner's powers (an adversarial review found exactly this; see `notebooks/build.md`). No cookie attribute scopes a cookie to a port. What is scoped to an origin, port included, is a service worker and its storage. So `public/sw.js` reads the token from this origin's Cache Storage and adds it as `Authorization: Bearer` to every request the origin's pages make, navigations included. The daemon recognizes the owner exactly as before, by the header, and nothing about the token reaches another port.

- **Signing in** is unchanged for the owner: `pnpm ui` opens `<url>/#token=…`. The first load renders the sign-in page (no worker yet), hidden until settled; the head's script keeps the token, removes it from the address, registers the worker, and reloads, and the reload, sent through the worker, renders Home signed in. A login link the daemon prints redirects into the same fragment.
- **A hard reload** bypasses the worker; the page renders signed out, sees a kept token, and reloads normally, at most twice.
- **A refused token** (its file deleted, so the daemon made another) renders a sign-in page that says so, and the page forgets it.
- **Signing out** is now possible: Settings forgets the kept token, and the next page renders signed out. (The cookie it once was could not be cleared by the page.)
- **A change from another origin** is still refused: the daemon refuses a non-GET page or API request whose `Origin` isn't its own, and the token never leaves this origin.

**Rejected:**

- **A client store fed by the event stream, with islands for everything live** (the first plan): it keeps the SPA's model, ships the whole log to the browser, and makes every view an island.
- **A cookie,** for the reason above.
- **A second server beside the daemon** (Astro's Node adapter in standalone mode): another process and port, and a copy of the state, where the daemon can call the renderer directly.
- **Server islands (`server:defer`) for the live parts:** they defer a part of a cached page, which suits personalized fragments; nearly every part of these pages is live, and refreshing them would mean refetching each fragment by hand. One refetch of the page, morphed in, keeps the server the only renderer.
- **The client router's own navigation for live refreshes:** it swaps the body, losing scroll, open disclosures and what is typed.

**Changed visibly, on purpose:**

- The agent's transcript reads as a conversation (see "Per view").
- The program lead's view bar is titled and left-aligned like every view's, the lead's state beside its name.
- Narrower than 900 px the sidebar is a bar with a drawer, and every view reflows to the width it has: the figures wrap to three and then two to a row, a proposed project's act goes under its purpose, a setting's control under its name, the messages' controls under the title, a message's text under its head, and a tab row scrolls sideways rather than wrap. The view bar's own padding now follows the page's at narrow widths (a rule ordered before the bar's base rule had never applied).
- The sign-in page says what works: `pnpm ui`.

**How it was checked.** `fixtures/review-ui.ts` on a copy of githost's record (about 70,500 events, 75 agents), served by the daemon with the new build, driven with Playwright and captured as screencast frames (E26), every view in light and dark at 1440, 1024, 768 and 390, compared with the same views before the change. Driven: the five views through the sidebar with one `/live` request across every change, back and forward, an agent and its tabs, deep links and the old fragment addresses, the pulse under the pointer and its range, a search typed in place and narrowed to an agent, a message sent from the composer appearing without a reload with the conversation kept at its end, the drawer on a phone, nothing past the edge of the page at 390 on any view, and signing in as `pnpm ui` does in a browser with no header: Home signed in, deep links, reloads and island requests carrying the token through the worker, signing out, and a refused token. `fixtures/scripted/pages.test.ts` checks the pages the daemon renders for the owner and for a stranger, and the actions: only the owner's run, a refusal comes back with its reason, and a change made through one lands. `fixtures/live/ui-smoke.ts` passes in Chrome: the login link signs a browser in through the service worker and lands on Home.

## A design system (December 11)

The owner asked for a proper design system: not components and styles inlined and hacked at every use site. The UI had the start of one in `design/` (tokens, base, layout, about 25 components), but the views carried about 300 class names of their own and `styles/views.css` 626 lines, and the same patterns were made again in each view: rows on hairlines five ways (the standing's parts, the streams, the repositories on Home, the branches, the panel's messages, each its own `x + x` border rule), the agent panel and a proposed project each a hand-made card, the figures' meter a second meter, chat bubbles twice, a mark beside text written out wherever one was needed, and a flex rule with a gap for nearly every block. A view could only be changed by reading its CSS, and the system couldn't be reviewed anywhere but in the views.

**What was decided:**

- **The system is the single source.** Tokens hold every raw value; base holds the type roles; `layout.css` the page and the primitives every arrangement is made of; and each pattern a view used is a component in `design/`, its CSS in a file beside it, all gathered by `design/system.css`. The structure, the tokens, the roles, the primitives and the components are under "The system" above.
- **Layout primitives, not a rule per block.** About half of the old view rules were a flex or grid with a gap. They are `Stack`, `Cluster`, `Columns`, `Split` and `Actions` now, their gaps steps of the space scale, so a view says what it wants and the spacing stays on the grid. Classes for gaps were weighed against a style attribute carrying the gap; the rule that style attributes carry only data decided it.
- **Components take what they show, already decided.** `AgentRow` takes a state, a name, a hue and a spend as a string; `Doing` a verb and a time; `Lane` its spans as shares. The views (and `components/bits.tsx`) read the program and decide; the system draws. This keeps `design/` free of the program and the host, so it moves to a Worker with the UI and renders in the library from made-up data.
- **Breakpoints are a scale.** The views had seven (720, 760, 900, 940, 1000, 1100 and the window's 900), each chosen for its view. They are 480, 600, 760 and 1000 now, the figures keep 1100, and the frame keeps the window's 900. Components query their nearest container rather than `main` by name, so a component answers to the room it is given: a page's, a card's, a library pane's.
- **The sidebar is a component on the frame.** It sat in the views layer, overriding the button and the list it uses; it is in the components layer now, after them, and the frame (`.shell`, `.main`) is layout.
- **The library is the review surface** (see "The library" above): every component in every state, light and dark side by side, at `/library`, reached from the account menu. States a page can't hold still (hover, pressing, focus) are shown with `data-demo`, which each component's CSS reads alongside the real pseudo-class; this costs one attribute selector per state and buys a library where the states can be compared at a glance.

**What stays the views' own, and why (150 lines, from 626):**

- `Pulse.css` (46): a chart's geometry and its SVG's strokes and fills; its marks and key are the system's.
- `Org.css` (49): the tree's indentation and its spines in each project's hue, the head over the lanes, the panel held to the window, and the panel first when stacked and chosen by its address. Its rows, card, tabs and conversation are the system's.
- `Messages.css` (21): how the search and its two filters share the view bar at each width, and the bar scrolling away on a phone.
- `Chat.css` (18): the conversation's column and its own scroll, with the composer floating over its end and the way back to the latest turn.
- `Home.css` (13): Home's four parts reordered in one column, so the two questions still come first.
- `Repo.css` (6): the branch groups spaced apart.

**Changed visibly, on purpose.** The work was not to change the design, and every view was compared with the build before it, frame by frame, in light and dark at 390, 768, 1024 and 1440. Settings, the chat and Messages are the same to the pixel but for the clock. Where they differ, it is one of these:

- **A rule that never applied now does.** The figures, wrapped on a narrow page, were meant to set a value and the "of $10,000" after it with no gap between their lines; the base rule came after the narrow one and put a 6 px gap back. The same ordering defect the view bar had (see "A server-rendered app").
- **Ink is one thing.** A name in ink (the lead's own stream on Home, a lead's branch) was drawn in the hue's text color at chroma 0, a grey (0.45), while the same lead's name elsewhere was ink. Names in ink are the text color now; SHAs and counts keep the hue's grey, as marks do.
- **Names in mono are at the mono scale.** A repository's name on Home was set in mono at the full 14 px while every other mono name (branches, SHAs, the repository tabs) is at 0.92 em; it is too now.
- **A day over a log draws the head's rule.** Messages drew a strong rule under a day's heading; the decisions on Home drew none. Both draw it now, as every head over rows does.
- **Rows line up the same everywhere.** The org chart's rows set their columns 12 px apart and Home's agent rows 10; both are 10 now, so the lanes moved 2 px. A model badge sits in the name's line in both, where on Home it had a column of its own.
- **Small regularizations:** a meter's fill ends square, as the meter beside the reserve always did, where the figures' rounded; a key's line (the pulse's, a meter's) is set at the meta leading; the branch lists draw lines between rows, not after the last; "Show older" under the messages has a list foot's room (12 px, from 16); a disabled segment no longer takes the hover wash or the count's quieter color. The meter key's leading is the cause of the 1 px the agent panel's head moved.
- **New, where a state had no rendering:** an invalid input draws its edge in red (the limits form said so only in words), and an empty tab in the agent panel keeps the card's padding instead of sitting on its edge.

**Rejected:**

- **Utility classes for everything** (a class per property, as Tailwind does): it moves the inline styling the owner objected to from a stylesheet into the markup. The primitives are a handful, named for what they arrange, and the gap classes are their one parameter.
- **A component per view** (`HomeLanded`, `RepoBranch`) in `design/`: it would fill the system with things used once. A view composes from components; what is genuinely one view's stays beside it.
- **Every list density snapped to three.** The branches' rows at 10 px of room each became 8 or 12 px rows, and with 234 branches the list moved by a screen; `compact` keeps them as they were.
- **Storybook or a separate catalogue app:** another build and dependency for what one server-rendered page does, inside the app, with the app's own fonts, tokens and router.

**How it was checked.** Two daemons on copies of githost's record taken together (`fixtures/review-ui.ts`), one serving the build before this work and one serving the system, captured as screencast frames (E26), every view (Home, the org chart with the lead's transcript, a lead's goal and brief and the lead's messages, both repositories, Messages and a search, the chat, the three Settings sections) and the library, in light and dark at 390, 768, 1024 and 1440, each pair differenced with ImageMagick and the differing regions read side by side; geometry where a frame differed by scroll position was measured in the page and found equal. `pnpm typecheck`, `npx tsc --noEmit -p packages/ui`, `pnpm --filter @ap/ui build` and `pnpm test` pass; `fixtures/scripted/pages.test.ts` also checks that the library renders for anyone and shows nothing of the program.
