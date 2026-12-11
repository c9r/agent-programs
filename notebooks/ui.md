# The UI

*December 10, 2026. Decisions extracted from the views as built and reviewed, in light and dark, at 1440 and 1100 px, against githost running (a snapshot of its event log, about 49,700 events and 47 agents, served with its live transcripts and repositories), milestone 4 whole, and cuts of milestone 4 with projects proposed, a report ready for the owner, and nothing but a created program. The design system is in `packages/ui/src/design/`, the views in `packages/ui/src/components/`, and their layout in `packages/ui/src/styles/views.css`.*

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
- **A full clay canvas:** right idea, too peach; the canvas settled between it and the paper.
- **Model pills on every row:** where 46 of 47 agents run on Opus, "Opus" said nothing 46 times. Only the exceptions are marked.
- **A hue bar along the top of the agent panel:** a bar on a rounded edge curls at its ends, the defect the owner called out in githost. The hue is carried by a swatch instead.

### What was decided

Four ideas carry the look, each for a reason the owner can check:

1. **Three voices in type.** The serif (Newsreader) is what agents and the owner *wrote*: goals, status, reports, messages, a transcript's turns, the composer. The grotesk (Funnel Sans) is what the platform *knows*: names, states, figures, times. Mono (JetBrains Mono) is what git and tools *name*: SHAs, branches, tool calls. The owner can tell at a glance whether they are reading an agent's words or the platform's record. It is also claude.ai's own move, Claude's words in a serif, here extended to every agent.
2. **Color says which part of the program.** Each project takes a hue, in OKLCH so every hue is equally light, and its agents' dots, names, lanes, branches and commits draw in it everywhere. The program lead and its own workers draw in ink. The one accent, clay, is kept for the owner: what is ready for them, their own messages, their mark. State moved out of color into shape and motion, since hue now names the project.
3. **Time is the picture.** The program's own activity, drawn from the event log: the pulse on Home, a lane per stream, and a lane in each row of the org chart. One look says whether the program is moving, where, and since when it isn't. This is data that was always in the log and that no view showed.
4. **Depth places the content.** The main column is a sheet laid on a clay-tinted canvas, inset and lifted; the chrome recedes into the canvas. Bars that stay put over scrolling content (the messages bar, the agent panel's tabs, the chat's head) are the sheet's own material, blurred.

Within those, the restraint the owner's working hours need: rows on hairlines rather than cards, cards only where something is contained (the agent panel, a proposed project), one indicator per state, a selection bar only on a straight edge.

## The information architecture

Unchanged in shape, derived from the tasks: **Home** (the overview), **Org chart** (the agents), **Repository** (what landed), **Messages** (everything said), **Program lead** (the conversation), each with an icon in the sidebar; **Settings** behind the account control. Every view and tab has an address: `#/org/<agent>/<transcript|messages|goal>`, `#/repo/<repository>`, `#/messages/<agent>`, `#/settings/<section>`.

Why the theme lives in Settings > Appearance: choosing System, Light or Dark is a per-device preference set once, so it is the owner's, not the program's, and it costs the always-visible chrome nothing.

## The system

### Structure

- `design/layers.css` declares the cascade: `reset, tokens, base, layout, components, views, utilities`. Every rule lives in one layer, so the layer order, not specificity, decides between a component and a view.
- `design/tokens.css` holds every raw value. `design/base.css` holds the reset, element defaults, the focus ring and the type roles. `design/layout.css` holds the frame. `design/components.css` holds the components, and the Preact components beside it render them. `styles/views.css` arranges components per view.
- `pages/index.astro` imports the three typefaces (OFL, from Fontsource, served with the UI) and the CSS in layer order, and its inline script applies the stored color mode before the first paint.

### Tokens

Colors are OKLCH, so lightness means the same at every hue, and every color that differs by scheme is a `light-dark()` pair; `color-scheme` picks one. It follows the device unless the owner chose Light or Dark in Settings (`lib/theme.ts`, `localStorage.theme`, `data-theme` on the root).

- **Surfaces:** `--color-bg-chrome` (the canvas, clay-tinted paper; warm near-black in dark), `--color-bg` (the sheet), `--color-surface` (a contained thing on the sheet), `--color-surface-overlay` (menus, dialogs, the composer), `--color-surface-sunken` (wells: inline code, a transcript's given turns), `--color-surface-owner` (the owner's chat bubbles), the washes `--color-surface-hover` and `-pressed`, and `--color-material` with `--blur-material` for bars over scrolling content.
- **Text:** `--color-text`, `-secondary`, `-tertiary` (at least 4.5:1 on the canvas in both schemes), `-disabled`.
- **Lines:** `--color-border` (hairlines), `-strong` (a section's head), `-hover`.
- **Inverse,** for the primary button.
- **The accent, clay:** `--color-accent`, `-text`, `-soft`, `-border`: what is ready for the owner, and the owner.
- **Feedback:** success, danger, focus.
- **Project hues:** an element sets `--hue` (an angle) and `--hue-c` (1, or 0 for ink) with the class `.hued`, and gets `--color-hue` (marks and lines), `--color-hue-text` (names on the sheet, 4.5:1 or better), `--color-hue-soft` (a selected row) and `--color-hue-wash` (the pulse's areas). `lib/hue.ts` gives projects their hues in the order they were proposed, from a sequence that spreads them apart and keeps clear of clay and of failure's red.
- **States:** `--color-state-idle`, `-ended`, `-failed`, `--color-owner`; working and starting draw in the agent's hue.
- **The pulse:** `--color-pulse-grid`, `--color-pulse-now`, the lane, label and axis sizes, and the strokes a drawing uses, unitless as SVG takes them.
- **Elevation:** `--shadow-sheet`, `-raised`, `-overlay`, `-dialog`, `-composer`, each a hairline and a shadow together, so a raised thing needs no border.
- **Type:** `--font-serif` (Newsreader, with its optical sizes), `--font-sans` (Funnel Sans), `--font-mono` (JetBrains Mono); sizes from `2xs` 10.5 to `3xl` 34 and `display` 52, `prose-sm` 15.5 for long lists; leadings, weights (`display` 450 for the serif's big sizes), tracking for labels, headings, display and figures.
- **Space:** a 4 px grid. **Shape:** radii `xs` to `xl`, `sheet`, `full`; containers soft, marks crisp. **Sizes:** controls, the sidebar, the sheet's inset, the time and spend columns, the lane, and the rest a view needs.
- **Motion:** `--duration-fast` (hover), `-moderate`, `-slow`, `--duration-pulse`; `--ease-standard`, `-out`, and `--ease-spring` (a `linear()` spring that overshoots and settles, for menus, dialogs, a disclosure's chevron and arriving rows). Under `prefers-reduced-motion` durations fall to zero and animations stop.

The only raw values outside `tokens.css` are the container-query breakpoints, which CSS can't take from a variable, the mask that fades a clipped message, and the pulse's drawing geometry in `Pulse.tsx`.

### Type roles

A view names a role, never a size: `t-prose` (the serif: what agents and the owner wrote), `t-prose--compact` (the same a size down, in lists of many), `t-lede`, `t-meta`, `t-label` (small capitals over a part, used sparingly), `t-secondary`, `t-small`, `t-num`, `t-mono`, `t-strong`, `t-danger`, `t-truncate`, `t-clamp-2`. Page titles and the program's name are the serif at display sizes; section heads are the grotesk, semibold, over a strong hairline the section's rows continue from. The goal on Home is the serif in italic, as the owner's own words. Paragraphs are left-aligned; the one centered thing is a goal the owner set, marked in the chat, as an event in a conversation is.

### Components

Each has one state vocabulary: hover, active (pressed), focus-visible (the ring), disabled, and selected where a choice is shown, with one indicator per state.

- **Button:** `secondary` (a raised surface, no border), `primary` (inverse), `ghost`, `text`, `danger-quiet`, `danger`; sizes `sm` and `md`. Pressing scales it a touch.
- **IconButton,** **Badge** (neutral, `outline`, `accent`, `success`, `danger`, `count`; a model is an outlined name, never a color, since hue belongs to projects).
- **StatusDot:** an agent's state as a mark in its project's hue. Working is filled and breathes a halo; starting is a ring with the same breath; idle, a session between turns spending nothing, is a ring; stopped and retired are a faint dash, off; failed is a red diamond. It carries the state's name as its accessible name and tooltip.
- **Card** (a raised surface, used for the agent panel and little else), **List**, **ListRow**, **ListFoot** (rows on hairlines, set straight on the sheet), **Tabs** (a flat bar on the straight edge), **NavList** (on the canvas the current place takes the sheet's color, as a tab of the sheet; `on="sheet"` makes it a pressed wash), **Segmented**, **ChoiceCards**, **MenuButton**, **Avatar** (the owner's mark, in clay), **Dialog**, **Setting**, **Field** and the inputs, a **search** field with its icon, **Composer** (the serif inside, since the owner is writing), **Callout**, **Empty**, **Meter** (spend in ink, a reserve lighter), **Disclosure**, **Expandable**, **RichText** and **InlineText**, **Time**, and `.arrives`: a row new to a live list fades and settles into place, keyed so only the new row moves.

Views share compositions in `components/bits.tsx`: **ProgramContext** (the state, and the model family most agents run on), **ModelBadge** (only where the model is the exception, unless `always`), **AgentLink** (a name in its project's hue, linking to the org chart; the owner's in clay), **AgentRow** and **DoingLine**. `components/Pulse.tsx` holds the **Pulse** and the **AgentLane**; `lib/pulse.ts` folds the log into working spans, landings and the owner's exchanges with the lead.

### What an agent is doing

`lib/doing.ts` answers it from two sources and takes the newer: the transcript (the last tool call, named by its description, or the last thing said; a call with no result yet is running) and the event log (the last thing done on the platform). A path in a tool call shows its last three parts. A working agent quiet for over ten minutes reads "quiet since" in clay. Transcripts are read once per agent and again every fifteen seconds while it is live.

### Rules

- Views compose components and arrange them in `views.css`; the only `style` attributes carry data (a hue, a meter's share, a span's extent).
- A new look is a new variant in `design/`, used everywhere.
- Every state a view can be in gets a decided rendering: loading, empty, live, something ready for the owner, finished, recorded, failed, signed out. Until the log arrives no view claims the program is empty; it says it is reading the record. Counts never say zero out loud.
- Everything the owner can see has an address.
- Terms are the platform's own: working, idle, stopped, retired, failed; project lead, worker; landed, pushed, merged.

## Chrome

- **The canvas and the sheet:** the sidebar sits on the canvas; every view is on the sheet beside it. Changing views cross-fades the sheet where the browser has view transitions.
- **Brand and status:** the program's name in the serif, and under it the lead's state; "Recorded", "Reconnecting…" or "Not signed in" where they apply.
- **Navigation,** with icons drawn on the system's 16-unit grid: Home, Org chart (the live count), Repository, Messages (the count), Program lead (a clay count of the lead's messages the owner hasn't answered).
- **Ready for you,** clay cards, three at most. **Foot:** the spend meter, then the account control.

## Per view

- **Home.**
  - **Masthead:** the program's name in the display serif, the lead's goal under it in italic, clamped to three lines, and a row of figures over hairlines: the program lead's state, live agents (by state), spent of the budget (with its bar), what landed on a deliverable's `main` in the last 24 hours (and in all), and the work (model requests, agents started, tokens written). The figures appear once a lead exists. They replace a line of text and a grid of four token counts.
  - **Proposed projects,** each a clay panel with its purpose in the serif and, live, "Approve $N".
  - **Pulse:** a lane per stream, the lead's own and then each project in its hue: a step area of how many of its agents were working, over the last 6 hours, 24 hours or the whole run (24 hours by default on a run longer than a day, else the whole run), on a shared scale stated in the key; a mark on the lane for each landing on a deliverable's `main` (the program repository's `main` moves with every record the lead curates and would bury them); and above, a lane of the owner's messages to the lead (clay) and its reports (rings). Under the pointer, a line, the time, and how many of each stream were working at that moment; otherwise each label says how many are working now. Each label links to the stream's lead.
  - **Standing** (left): the lead's `STATUS.md`, its opening state and newest section in one clip; its last report to the owner, with "reply"; the owner's last message to it.
  - **Landed** (left): each repository's `main`, deliverables first, its four newest commits, SHA and author in the author's hue.
  - **Now** (right): each stream under its name, purpose and spend; each live agent with its doing line; those that finished named on one line ("Also finished: …"), so a long run reads as who is at work. With nothing live, titled **Agents**, every agent with what it did last.
  - **Decisions** (right): events as sentences about decisions, newest first, names in their hues.
  - Below about 1000 px of sheet the columns become one, Standing, Now, Landed, Decisions; below 1100 the figures wrap to three columns.
- **Org chart:** the tree under the owner, each row its state dot, name (in its hue), role for leads, model where it is an exception, its activity lane over the last day (or the run), and spend; lanes and spend line up down the tree whatever the depth, and each project's subtree hangs from a spine in its hue. The selected row takes its hue's soft wash and is scrolled into view when chosen from elsewhere. The panel beside it: a kicker with the role and project, the name, state and model, whom it reports to and leads, **Now** or **Last**, the spend meter, when and by whom it was started, and its session. Then **Transcript** (newest first: what it said in the serif under "<name> said"; its brief and the turns handed to it in wells; each tool call one mono line, folded), **Messages** (newest two hundred, in the serif) and **Goal and brief**. Under 1000 px of sheet the tree and the panel stay side by side with shorter lanes and no role words, so selecting an agent always shows it; only under 720 do they stack.
- **Repository:** the repositories as tabs, named in mono. `main` as a rail of commits, newest first: a node per commit in its author's hue, a merge as a ring, the subject, then the SHA, the author, the time, and, where a push landed it, who landed it (left out when it was the author) and whom the platform told. Branches: open ones grouped as project branches (each stream's working record), proposals and others, each with `+ahead −behind`, its tip's subject and the message that reported it; merged ones folded into one line. The repository API now computes every branch's distance in one `for-each-ref` pass, which brought githost's 257 branches from 12.5 s to 0.13 s.
- **Messages:** newest first under day headings, a hundred at a time with "Show 100 older". A bar that stays at the top: search over the text (with the count found), whose messages (everyone, or one agent, which is also the address `#/messages/<agent>`), and the direction, each with its count. Each message: the time, sender, a direction arrow, recipients, all names in their hues; the text in the serif, clipped at eight lines. What passed between the owner and the program sits on a clay wash.
- **Program lead:** as in claude.ai. The lead's messages are prose on the page; the owner's are bubbles on the right in the serif; a goal the owner set is a centered italic line under "You set its goal". The head is a bar of the sheet's material. Live, the composer floats over the end with Message or New goal; in a recording a callout replaces it.
- **Settings:** Appearance (three cards, each a miniature of this UI, canvas, inset sheet and all, drawn with the real tokens under a fixed scheme), Program (the limits, editable live, values in a recording, figures with separators) and Sign-in and sessions, as before.
- **Sign in:** a browser the daemon refuses sees how to sign in, in place of every view; Settings stays reachable.

## Verified

Each view in both schemes at 1440 × 900 and 1100 × 860 against githost, milestone 4 whole, milestone 4 with two projects proposed, milestone 4 with a report ready for the owner, and a program with nothing but its settings. Driven by pointer and keyboard: the pulse's hover reading and its ranges; the account menu opening on Enter and closing on Escape with focus back on its button; a message search narrowed to one agent by address; an agent chosen by address at 1100, its panel beside the tree. `pnpm typecheck` and `pnpm test` pass. No console errors.

## Cuts

- **No highlighting of a search's matches** inside the messages; the count and the narrowed list carry it for now.
- **No creating programs from the UI.** The owner API creates a program; Home offers starting the lead once one exists.
- **No live transcript streaming.** The panel refetches as events arrive.
- **No graph drawing for the org chart.** An indented tree with lanes carries structure and activity at any size.
- **No per-turn spend chart.** The pulse shows activity; spend by time would be a second chart for a question nobody has asked yet.
- **No sign-out,** since the owner's cookie is httpOnly.
- **No tail of a transcript** from the API; the UI keeps the end of the whole.
- **No layout below about 1000 px of window.** The owner works at a desk.
- **No Markdown beyond what agents use.**

## Serving

The owner's port serves the built UI and the API from one origin. `?static` loads the event log once instead of streaming it, for screenshots and for reading a recorded run. `packages/daemon/src/replay.ts` serves a recorded run through the same API. For design work, `astro dev` proxies `/api` to `AP_API` (default `http://127.0.0.1:7703`), so the dev server can sit in front of a replay on any port.
