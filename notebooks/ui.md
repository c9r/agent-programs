# The UI

*December 9, 2026. Decisions extracted from the views as built and reviewed, in light and dark, against the running capstone (a snapshot of its event log with its live transcripts and repositories), the recorded runs of milestones 1 through 4 and the test262 program arm, mid-run cuts of milestones 3 and 4, milestone 4 replayed in time, a program with no lead, and a browser the daemon refuses. The design system is in `packages/ui/src/design/`, the views in `packages/ui/src/components/`, and their layout in `packages/ui/src/styles/views.css`.*

## Who it is for, and what they come to do

One person uses it: the program's owner. Using it on the running capstone, through the owner's tasks, set this order:

1. **"Is it getting where it should, and what is happening right now?"** Every visit starts here, so Home answers both on its first screen, in two columns, one per question.
2. **"What is this agent doing?"** Answered on Home, a line per agent, and at the head of the agent's panel in the org chart, with its transcript one tab away.
3. **"Why did this happen?"** The decisions feed on Home, and the agent's transcript, messages, goal and brief in its panel.
4. **"What landed?"** The newest commits on each repository's `main` on Home, and the repository view for the whole history and the branches.
5. **Talking to the program lead:** answering an escalation, steering. A view of its own, shaped like a chat.
6. **The owner's own things,** rarely: how this browser shows the UI, the limits the program runs under, how the owner is signed in. These are the owner's, not the program's, so they live where an owner looks for their own things in any serious app: in Settings, reached from the account control at the foot of the sidebar.

And on every view, the glance: the sidebar's status line, **Ready for you** (projects proposed and messages to the owner since the owner last spoke, or "Nothing right now", so silence is a statement). States the owner takes up when they choose, never a queue they owe, and the spend.

## The information architecture

The structure comes from those tasks, not from the screens that existed:

- **The program's work** is the navigation: Home (the overview), Org chart (the agents), Repository (what landed), Messages (everything said), Program lead (the conversation).
- **The owner's own things** are not in the navigation and not scattered in the chrome. They sit behind one control, the account control at the foot of the sidebar, as in claude.ai: who is signed in, and a menu with Settings and the owner's other way in to the lead, its Remote Control session.
- **Settings** is a route, `#/settings/<section>`, with three sections derived from what the owner controls or needs to know: **Appearance** (this browser's color mode), **Program** (the limits the daemon enforces, editable when the owner is signed in to a live daemon, read-only in a recording), and **Sign-in and sessions** (how the owner is signed in, how long it lasts, and where the lead's and the cloud agents' sessions are).
- **Every view and tab has an address,** so anything the owner sees can be linked and reloaded: `#/org/<agent>/<transcript|messages|goal>`, `#/repo/<repository>`, `#/settings/<section>`.

Why the theme lives in Settings > Appearance: choosing System, Light or Dark is a per-device preference the owner sets once, so it is the owner's, not the program's, and it costs the always-visible chrome nothing. It went through a button group in the sidebar, an unlabeled icon beside the program's name, a row at the sidebar's foot, and then no control at all. Each was a decision about where a widget goes. The first three put a once-a-device setting in front of the owner on every view. The last left no way to change it.

## The system

### Structure

- `design/layers.css` declares the cascade: `reset, tokens, base, layout, components, views, utilities`. Every rule lives in one layer, so specificity never decides between a component and a view; the layer order does.
- `design/tokens.css` holds every raw value. `design/base.css` holds the reset, element defaults, the one focus ring and the type roles. `design/layout.css` holds the frame. `design/components.css` holds the components, and the Preact components beside it render them. `styles/views.css` arranges components per view.
- `pages/index.astro` imports the CSS in layer order, and its inline script applies the stored color mode before the first paint.

### Tokens

Every color that differs by scheme is a `light-dark()` pair, and `color-scheme` picks one. It follows the device, unless the owner chose Light or Dark in Settings: `lib/theme.ts` stores the choice in `localStorage.theme`, sets `data-theme` on the root, and other tabs follow through the storage event; `:root[data-theme]` sets `color-scheme` in the tokens layer.

- **Surfaces, by elevation:** `--color-bg` (the page, warm paper), `--color-bg-chrome` (the sidebar, a shade darker), `--color-surface` (cards), `--color-surface-overlay` (menus and dialogs, and a secondary button under the pointer), `--color-surface-sunken` (wells, tracks, inline code, the transcript's given turns), `--color-surface-owner` (the owner's chat bubbles), `--color-surface-selected`, and the washes `--color-surface-hover` and `--color-surface-pressed`.
- **Text, by emphasis:** `--color-text`, `-secondary`, `-tertiary`, `-disabled`. Tertiary is the darkest grey that still reads as quiet, chosen to meet 4.5:1 on the sidebar in both schemes; the old muted grey was 3.4:1.
- **Lines:** `--color-border` (hairlines), `-strong` (controls), `-hover`.
- **Inverse:** `--color-inverse`, `-hover`, `--color-text-on-inverse`, for the primary button.
- **The one accent,** a rust, for what needs the owner and for spend: `--color-accent`, `-text` (on its soft fill), `-soft`, `-border`.
- **Feedback:** `--color-success` and `-soft` (landed, merged), `--color-danger`, `-soft` and `-border` (failed, refused), `--color-focus`.
- **Agent states:** `--color-state-working` and its `-halo`, `-waiting`, `-idle`, `-ended`, `-failed`, and `--color-owner`. Working is a saturated orange, the most alive color on the page; it was a pale peach that read as inactive.
- **Model families:** Opus purple, Haiku blue-grey, Fable amber, each a background and foreground pair.
- **Meter:** `--color-meter-track`, `-fill` (the accent), `-reserve`.
- **Elevation:** `--shadow-raised` (cards, the selected nav item), `--shadow-overlay` (menus), `--shadow-dialog` over `--color-scrim`, `--shadow-composer`.
- **Type:** the serif (Iowan Old Style, then Palatino and Georgia), the system sans and mono; sizes `xs` 11.5 to `3xl` 30; leadings `tight`, `snug`, `normal`, `prose`; weights `normal`, `medium`, `strong` (590, for names); `--mono-scale` shrinks inline mono to sit with the text around it.
- **Space:** a 4 px grid from `--space-0-5` (2 px) to `--space-16` (64 px).
- **Shape and size:** radii `xs` to `xl` and `full`; control heights 28 and 32; the badge, icon, dot and its halo, meter, tab, avatar, menu, dialog, sidebar, page, chat, settings and measure widths; the fixed columns lists align on (time, spend); the appearance miniature's proportions.
- **Rich text and emphasis:** inline code's scale and padding, the underline offset, the icon stroke, rich text's block and list spacing in ems, and two opacities (dimmed, faint).
- **Focus:** a 2 px ring in `--color-focus`, offset 2 px, on `:focus-visible` only.
- **Motion:** `--duration-fast` (120 ms) for hover and color, `--duration-moderate` (200 ms) for larger transitions, `--duration-pulse` for the working dot's halo, two easings. Under `prefers-reduced-motion` durations fall to zero and animations stop; the working dot still reads, as a solid saturated dot.

The only raw values outside `tokens.css` are the container-query breakpoints, which CSS can't take from a variable, and the mask that fades a clipped message, whose black is alpha, not a color.

### Type roles

A view names a role, never a size: `t-prose` (the program's own text: goals, the lead's replies), `t-lede` (a page's one-paragraph explanation), `t-meta` (who and when), `t-label` (small capitals over a part), `t-secondary`, `t-small`, `t-num` (tabular figures), `t-mono`, `t-strong`, `t-danger`, `t-truncate`, `t-clamp-2`. Headings are serif. Nothing is centered: every paragraph, empty state and callout is left-aligned. The chat is a centered column, as a chat is, with its text left-aligned inside it.

### Components

Each has one state vocabulary: hover, active (pressed), focus-visible (the ring), disabled, and selected where a choice is shown.

- **Button** (`Button`, `LinkButton`): `secondary` (default, bordered surface), `primary` (inverse; the one act a view exists for: Approve, Start, Send, Save changes), `ghost` (chrome and quiet actions: "Open in Remote Control", Revert), `text` (inside running content: "Show all"), `danger-quiet` (the way to an irreversible act: "Stop all 5 live agents…") and `danger` (the act itself, inside its confirmation); sizes `sm` and `md`; `block`. Disabled buttons drop to the disabled text color and say not-allowed.
- **IconButton:** a square ghost button whose label is required, as its name and tooltip. Nothing in the UI ships an unlabeled icon.
- **Badge:** neutral, `outline` (the sidebar's "Recorded"), `accent` (a proposed project, the count of new messages), `success` (merged), `danger`, the three model families, and `count`.
- **StatusDot:** the agent states, one mark each, plus the owner. Working is a solid saturated dot with a halo breathing out of it; starting is a ring in the same color; idle, between turns and costing nothing, is filled grey; stopped and retired are a faint ring; failed is red. It carries the state's name as its accessible name and tooltip.
- **Card** and **CardBody:** a raised surface; bodies inside are divided by hairlines; `accent` for an approval. Cards clip without becoming scroll containers, so sticky parts inside still stick.
- **List**, **ListRow**, **ListFoot:** rows divided by hairlines, `dense` for logs; a day row heads each day's rows when a list spans days; the foot holds the list's one action.
- **Tabs:** links with `aria-current` when they are places with an address (repositories, an agent's record), or a `tablist` the arrow keys, Home and End move through when they aren't.
- **NavList:** the places in the app or a view, as links, the current one marked: the sidebar's navigation and Settings' sections, one component.
- **Segmented:** one choice among a few, in place: a radio group the arrow keys move through. Used for the message filter and the composer's mode. A segment with nothing behind it is disabled, not hidden.
- **ChoiceCards:** one choice among a few, each shown as what it gives: a radio group of cards with a preview over each label, the arrow keys moving the choice. Used for the color mode.
- **MenuButton:** a button that opens a short menu of places, in the menu button pattern. Enter, Space or an arrow opens it on its first item; the arrows, Home and End move; Enter follows an item; Escape and Tab close it, Escape returning focus to the button; a click outside or a change of address closes it. A head (who is signed in) can sit above its items without being one.
- **Avatar:** whose a control is. The owner has no name here, so the mark is a person, not initials the UI would invent.
- **Dialog:** a native modal dialog for a decision that stops everything else: focus stays inside, Escape cancels, the page behind is inert, and it opens focused on its safe choice.
- **Setting:** a labeled control in a settings section: name and meaning on the left, the control or value on the right.
- **Field**, **TextArea**, **TextInput**, **Select:** a label with a quieter hint on the same line, over a control that shows hover and focus in its border; `narrow` for a number of a few digits.
- **Composer:** the box the owner writes to the program lead in: Enter sends, Shift+Enter breaks the line, it grows with its text, and its border takes the focus color while anything in it has focus.
- **Callout:** a condition the owner should know, said where it applies: neutral (a recorded run), accent, danger (a refused approval or send).
- **Empty:** what isn't there yet, in a plain sentence where the content would be.
- **Meter:** spend against what was given, the spent part in the accent and, while an agent runs, what it handed to its reports as a lighter reserve. The legend appears only with the reserve, since one color needs no key.
- **Disclosure:** a native `details` with a turning chevron, for long text the owner opens when they want it (a brief, replaced goals, a tool call).
- **Expandable:** a long message cut to a few lines with a fade and "Show all"; short ones render whole with no toggle.
- **RichText** and **InlineText:** an agent's text with its paragraphs, `- ` and `1. ` lists, backticked code and `**bold**` kept, and SHAs in mono. A full SHA shows as git's seven characters, the whole of it in the tooltip. Nothing else is interpreted.
- **Time:** a moment as the owner reads it here, the full date and time as its tooltip. Live, recent times read "4m ago"; in a recorded run "now" means nothing, so times read as the clock time they happened, with the date where it isn't the run's last day. Logs use the clock to the second; lists that span days use the clock alone under day rows.

Views also share compositions in `components/bits.tsx`: **ModelBadge**, **AgentLink** (a name, linking to the org chart; the owner and the platform don't link), **AgentRow** (state, name, its role for leads, model, spend, on one baseline, the spend in a fixed column so rows line up down a list) and **DoingLine** (below).

### What an agent is doing

`lib/doing.ts` answers it from two sources and takes the newer. The transcript (`/api/transcript/<agent>`, Claude Code's own record of a local session) gives the last tool call, named by its description where it has one ("Running `Bash` Spool push to disk and time phases"), or the last thing the agent said, and when; a tool call with no result yet is running, and the program's `wait` reads as "Waiting for a message or an event". The event log gives the last thing it did on the platform: told someone something, pushed, started an agent, set a goal. A cloud agent, whose transcript lives at claude.ai, still gets an honest line from the log, and the line's tooltip says which source it came from, or that a local agent's transcript isn't on this machine. A working agent whose newest activity is over ten minutes old reads "quiet since" in the accent. Transcripts are read once per agent and again every fifteen seconds while it is live, shared across views. A recorded run replayed in time cuts transcripts and repository history at the replay's position, so nothing runs ahead of the log.

### Rules

- Views compose components and arrange them with classes in `views.css`. A view never sets presentation inline; the only `style` attributes carry data as custom properties (a meter's share, a clip's line count).
- A new look is a new variant in `design/`, used everywhere, not a one-off in a view.
- Every state a view can be in gets a decided rendering: empty, live, something ready for the owner, finished, recorded, failed, signed out. Counts never say zero out loud; an absent count means none.
- Everything the owner can see has an address.
- Alignment is by baseline wherever text meets text; dots sit on the baseline so they line up with the x-height.
- Terms are the platform's own: working, waiting, idle, stopped, retired, failed; project lead, worker; landed, pushed, merged.

## Chrome

- **Brand and status:** the program's name in the serif, and under it the program lead's state as a dot and a label. In a recorded run an outlined "Recorded" badge sits at the end of that line, on its baseline. When the stream drops on a live daemon, the line says "Reconnecting…"; when the daemon refuses the browser, "Not signed in".
- **Navigation:** Home, Org chart (with the count of live agents), Repository, Messages (with the count of messages), Program lead (with an accent count of the lead's messages the owner hasn't answered).
- **Ready for you:** each proposed project and each message to the owner since the owner last spoke as an accent card: what it is, from whom and when, and its first line. Three at most, with "N earlier in the chat" past that.
- **Foot:** the spend meter, then, under a full-width hairline that sets the owner's things apart from the program's, the **account control**: the person mark, "Owner", and how this browser reads the program ("Signed in on this browser", "Reading a recorded run", "Not signed in"), with a chevron that says it opens. Its menu heads with "Owner of <program>" and the same state, then Settings and, while the owner is signed in to a live lead, "Lead in Remote Control", opening the lead's claude.ai session. There is no "Sign out", because nothing can do it: see Sign-in below.

## Per view

- **Home** is the overview, in two columns for the owner's two questions, with proposed projects above both. Under the program's name, one line: the lead's state, the live sessions by state with the zeros left out (or when every session ended), and the spend.
  - **Standing** (left): where the program stands, from those who know. The goal, clamped to three lines. The **status the lead keeps** in `STATUS.md` on the program repository's `main`, its newest section, when the lead keeps one (the capstone's does, and so does milestone 2's). **Its last report to you**, the lead's latest message to the owner, with a link to reply. **Your last message**, the owner's latest message to the lead, which in the capstone carries the owner's battery results. Each is clipped with "Show all".
  - **Landed** (left, under Standing): each repository's `main`, deliverables first, its three newest commits with who made them and when, and the count; the name links to the repository view.
  - **Now** (right): every agent as an agent row with its doing line, the lead and its own workers first, then each project under its name, purpose and spend. With nothing live it is titled **Agents** and the lines say what each did last. This replaces the project cards and the worker roster, which showed goals, not activity.
  - **Decisions** (right, under Now): events rewritten as sentences about decisions, newest first, the last ten with "Show all".
  - Below about 1000 px of content the columns become one, in the order Standing, Now, Landed, Decisions, so both questions still come first.
- **Org chart:** the tree the spawn records give, each row state dot, name, the role for leads, model and spend. With nothing selected, the program lead is. The panel leads with what the agent is doing: its name, role, state, supervisor and reports, then **Now** (or **Last**), its doing line, then its spend, when and by whom it was started, and its session link. Then three tabs, each with an address: **Transcript**, newest first, tool calls named by their description and folded, a running one marked, the newest forty with "Show all"; **Messages**, newest first; **Goal and brief**, the goal with who set it, the goals it replaced, and the brief. A local agent opens on its transcript and a cloud agent, whose transcript isn't here, on its messages. `#/org/core/transcript` opened the Messages tab before; the tab now comes from the address.
- **Repository:** the repositories as tabs, the program repository first, with a lede that says what each one is. `main`'s first-parent history, each commit a push landed on marked "Landed by X · told Y and Z". Branches show ahead and behind `main` or a "Merged" badge, and the message that first reported each tip. The **Pushes** list is cut: every push it showed was already in the history (pushes to `main`) or in a branch's row (pushes to a branch), so it added nothing.
- **Messages:** every message, oldest first, each with its direction mark, who to whom and when to the second, and the text as rich text at a readable measure, long ones clipped. A segmented filter by direction carries each count.
- **Program lead:** the brief, the owner's messages and the lead's messages to the owner as a chat, goals the owner set as marked asides. Live, the composer's mode is Message or New goal, its button "Send" or "Set goal". In a recorded run a callout replaces the composer.
- **Settings**, a section list beside the section:
  - **Appearance:** Color mode as three cards, System, Light and Dark, each over a miniature of this UI drawn with the real tokens under a fixed color scheme, System's split on a diagonal. The hint names what the device asks for now. The choice applies at once and persists for this browser.
  - **Program:** the limits the daemon enforces, each beside what it means and where the program stands against it: the budget (and the spend so far), the deepest level (and the deepest live agent), live local and cloud sessions (and how many are live), and the default model. Signed in to a live daemon they are editable, checked before sending (a budget below what's spent, a session limit below one), saved with `PATCH /api/settings`, with Revert. In a recording they are values, under a callout that says so. When agents are live, "Stop all N live agents…" opens a confirmation focused on "Keep running"; it uses `POST /api/stop`.
  - **Sign-in and sessions:** only what's true. Signed in: with the one-time link the daemon printed; until the browser closes or the daemon restarts, since each start makes a new owner token held only in its memory; another browser needs a new link, which means restarting the daemon and signing this one out; there's no sign-out, because the httpOnly cookie can't be cleared by the page. Recorded: the replay server asks no one to sign in. Then where the program lead's Remote Control session is, and each cloud agent's session.
- **Sign in:** a browser the daemon refuses, never signed in or signed out by a restart, sees in place of every view how to sign in: the link the daemon prints on its `owner UI:` line, once per link, and why a restart signs every browser out. It used to see an empty program, or "Reconnecting…" forever. Settings stays reachable, for the color mode.

## Verified

Each view in both schemes at 1440 × 900 and at 1100 px, against the states listed at the top. The account menu, the color mode cards and the stop confirmation were driven by keyboard: the menu opens on its first item and closes on Escape with focus back on its button; the arrow keys move the color mode and it survives a reload; the dialog opens on "Keep running" and closes on Escape. `#/org/core/transcript` and `#/org/core/messages` each open their tab. No console errors beyond the expected 404 for a missing `STATUS.md` or `CHARTER.md` and the 401 a refused browser gets.

## Cuts

- **No creating programs from the UI.** The owner API creates a program; a first-run flow is product work beyond the proof of concept. Starting the program lead is in Home once a program exists.
- **No live transcript streaming.** The panel refetches as events arrive, which is enough to follow a run.
- **No graph drawing for the org chart.** An indented tree carries the same structure at any size, and reads at a glance.
- **No per-turn spend charts.** The log has the data (`usage.metered`); nothing the owner decides turns on it yet.
- **No sign-out.** The owner's cookie is httpOnly, so the page can't clear it; it would need an endpoint in the owner API that clears it. The cookie ends with the browser session or a daemon restart.
- **No tail of a transcript.** The transcript endpoint returns the whole transcript, a few hundred kilobytes for a long session, and the UI keeps only the end. A tail parameter would cut that; the API is unchanged here.
- **No layout below about 1000 px of window.** The sidebar doesn't collapse; the owner works at a desk.
- **No Markdown beyond what agents use.** RichText keeps paragraphs, lists, code and bold; headings, links and tables in an agent's text read as plain text.

## Serving

The owner's port serves the built UI and the API from one origin, so the session cookie set by the one-time login link covers both. `?static` loads the event log once instead of streaming it. That mode is for screenshots and for reading a recorded run. `packages/daemon/src/replay.ts` serves a recorded run through the same API, all at once or replayed in time.
