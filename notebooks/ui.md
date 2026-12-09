# The UI

*December 9, 2026. Decisions extracted from the views as built and reviewed, in light and dark, against the recorded runs of milestones 1 through 4, the test262 program arm, a snapshot of the running capstone, and mid-run cuts of milestones 3 and 4. The design system is in `packages/ui/src/design/`, the views in `packages/ui/src/components/`, and their layout in `packages/ui/src/styles/views.css`.*

## Who it is for, and what they come to do

One person uses it: the program's owner. In order of how often they come for it:

1. **A glance:** is the program healthy, what is it doing, does anything need me? This happens many times a day, so the answer lives in the chrome, on every view. The sidebar's status line says what the program lead is doing, **Needs you** lists projects awaiting approval and messages to the owner since the owner last spoke, and the foot shows the spend. When nothing needs the owner, it says "Nothing right now", so silence is a statement, not an absence.
2. **Talking to the program lead:** answering an escalation, steering. This gets a view of its own, shaped like a chat, because that is what it is.
3. **Oversight:** why did something happen, who decided it? The home view's **Decisions** list, and the org chart's per-agent goals, briefs, messages and transcripts.
4. **What landed:** the repository view, per repository.
5. **Once per device:** the theme. It is reachable from every view but costs the chrome one quiet row.

## The system

### Structure

- `design/layers.css` declares the cascade: `reset, tokens, base, layout, components, views, utilities`. Every rule lives in one layer, so specificity never decides between a component and a view; the layer order does.
- `design/tokens.css` holds every raw value. `design/base.css` holds the reset, element defaults, the one focus ring and the type roles. `design/layout.css` holds the frame. `design/components.css` holds the components, and the Preact components beside it render them. `styles/views.css` arranges components per view.
- `pages/index.astro` imports the CSS in layer order, and its inline script applies a stored theme before the first paint.

### Tokens

Every color that differs by scheme is a `light-dark()` pair. `color-scheme` picks one: it follows the system unless `:root[data-theme]` says `light` or `dark`.

- **Surfaces, by elevation:** `--color-bg` (the page, warm paper), `--color-bg-chrome` (the sidebar, a shade darker), `--color-surface` (cards), `--color-surface-overlay` (menus), `--color-surface-sunken` (wells, tracks, inline code, the transcript's given turns), `--color-surface-owner` (the owner's chat bubbles), `--color-surface-selected`, and the washes `--color-surface-hover` and `--color-surface-pressed`.
- **Text, by emphasis:** `--color-text`, `-secondary`, `-tertiary`, `-disabled`. Tertiary is the darkest grey that still reads as quiet, chosen to meet 4.5:1 on the sidebar in both schemes; the old muted grey was 3.4:1.
- **Lines:** `--color-border` (hairlines), `-strong` (controls), `-hover`.
- **Inverse:** `--color-inverse`, `-hover`, `--color-text-on-inverse`, for the primary button.
- **The one accent,** a rust, for what needs the owner and for spend: `--color-accent`, `-text` (on its soft fill), `-soft`, `-border`.
- **Feedback:** `--color-success` and `-soft` (landed, merged), `--color-danger`, `-soft` and `-border` (failed, refused), `--color-focus`.
- **Agent states:** `--color-state-working`, `-waiting`, `-idle`, `-ended`, `-failed`, and `--color-owner`.
- **Model families:** Opus purple, Haiku blue-grey, Fable amber, each a background and foreground pair.
- **Meter:** `--color-meter-track`, `-fill` (the accent), `-reserve`.
- **Elevation:** `--shadow-raised` (cards, the selected nav item), `--shadow-overlay` (menus), `--shadow-composer`.
- **Type:** the serif (Iowan Old Style, then Palatino and Georgia), the system sans and mono; sizes `xs` 11.5 to `3xl` 30; leadings `tight`, `snug`, `normal`, `prose`; weights `normal`, `medium`, `strong` (590, for names); `--mono-scale` shrinks inline mono to sit with the text around it.
- **Space:** a 4 px grid from `--space-0-5` (2 px) to `--space-16` (64 px).
- **Shape and size:** radii `xs` to `xl` and `full`; control heights 28 and 32; the badge, icon, dot, meter, tab, sidebar, page, chat and measure widths; the fixed columns lists align on (time, spend).
- **Rich text and emphasis:** inline code's scale and padding, the underline offset, the icon stroke, rich text's block and list spacing in ems, and three opacities (dimmed, faint, the pulse's low point).
- **Focus:** a 2 px ring in `--color-focus`, offset 2 px, on `:focus-visible` only.
- **Motion:** `--duration-fast` (120 ms) for hover and color, `--duration-moderate` (200 ms) for a menu opening, `--duration-pulse` for the working dot, two easings. Under `prefers-reduced-motion` durations fall to zero and animations stop; the working dot still reads, as a filled orange dot.

The only raw values outside `tokens.css` are the container-query breakpoints, which CSS can't take from a variable, and the mask that fades a clipped message, whose black is alpha, not a color.

### Type roles

A view names a role, never a size: `t-prose` (the program's own words: goals, the lead's replies), `t-lede` (a page's one-paragraph explanation), `t-meta` (who and when), `t-label` (small capitals over a part), `t-secondary`, `t-small`, `t-num` (tabular figures), `t-mono`, `t-strong`, `t-danger`, `t-truncate`, `t-clamp-2`. Headings are serif. Nothing is centered: every paragraph, empty state and callout is left-aligned. The chat is a centered column, as a chat is, with its text left-aligned inside it.

### Components

Each has one state vocabulary: hover, active (pressed), focus-visible (the ring), disabled, and selected where a choice is shown.

- **Button** (`Button`, `LinkButton`): `secondary` (default, bordered surface), `primary` (inverse; the one act a view exists for: Approve, Start, Send), `ghost` (chrome: the theme row, "Open in Remote Control"), `text` (inside running content: "Show all"); sizes `sm` and `md`; `block` and `row` (a full-width ghost row in navigation weight). Disabled buttons drop to the disabled text color and a flat fill and say not-allowed.
- **IconButton:** a square ghost button whose label is required, as its name and tooltip. Nothing in the UI ships an unlabeled icon.
- **Badge:** neutral, `outline` (the sidebar's "Recorded"), `accent` (awaiting approval, unanswered count), `success` (merged), `danger`, the three model families, and `count`.
- **StatusDot:** the five agent states, one mark each, plus the owner. Working pulses; waiting is a ring (a turn held open, costing nothing); idle is filled grey; stopped and retired are a faint ring; failed is red. It carries its state word as its accessible name and tooltip.
- **Card** and **CardBody:** a raised surface; bodies inside are divided by hairlines; `accent` for an approval. Cards clip without becoming scroll containers, so sticky parts inside still stick.
- **List**, **ListRow**, **ListFoot:** rows divided by hairlines, `dense` for logs; a day row heads each day's rows when a list spans days; the foot holds the list's one action.
- **Tabs:** links with `aria-current` when they are navigation (repositories), or a `tablist` the arrow keys, Home and End move through (an agent's record).
- **Segmented:** one choice among a few, in place: a radio group the arrow keys move through. Used for the message filter and the composer's mode. A segment with nothing behind it is disabled, not hidden.
- **ChoiceMenu:** a menu button with a short menu of choices, one checked. Enter, Space or an arrow opens it on the checked choice; the arrows, Home and End move; Enter or Space chooses; Escape and Tab close it, and focus returns to the button; a click outside closes it.
- **Field**, **TextArea**, **Select:** a label with a quieter hint on the same line, over a control that shows hover and focus in its border.
- **Composer:** the box the owner writes to the program lead in: Enter sends, Shift+Enter breaks the line, it grows with its text, and its border takes the focus color while anything in it has focus.
- **Callout:** a condition the owner should know, said where it applies: neutral (a recorded run), accent, danger (a refused approval or send).
- **Empty:** what isn't there yet, in a plain sentence where the content would be.
- **Meter:** spend against what was given, the spent part in the accent and, while an agent runs, what it handed to its reports as a lighter reserve. The legend appears only with the reserve, since one color needs no key.
- **Disclosure:** a native `details` with a turning chevron, for long text the owner opens when they want it (a brief, replaced goals, a tool call).
- **Expandable:** a long message cut to a few lines with a fade and "Show all"; short ones render whole with no toggle.
- **RichText** and **InlineText:** an agent's words with their paragraphs, `- ` and `1. ` lists, backticked code and `**bold**` kept, and SHAs in mono. A full SHA shows as git's seven characters, the whole of it in the tooltip. Nothing else is interpreted.
- **Time:** a moment as the owner reads it here, the full date and time as its tooltip. Live, recent times read "4m ago"; in a recorded run "now" means nothing, so times read as the clock time they happened, with the date where it isn't the run's last day. Logs use the clock to the second; lists that span days use the clock alone under day rows.

Views also share three compositions in `components/bits.tsx`: **ModelBadge**, **AgentLink** (a name, linking to the org chart; the owner and the platform don't link) and **AgentRow** (state, name, a word of role, model, spend, on one baseline, the spend in a fixed column so rows line up down a list).

### Rules

- Views compose components and arrange them with classes in `views.css`. A view never sets presentation inline; the only `style` attributes carry data as custom properties (a meter's share, a clip's line count).
- A new look is a new variant in `design/`, used everywhere, not a one-off in a view.
- Every state a view can be in gets a decided rendering: empty, live, waiting on the owner, finished, recorded, failed. Counts never say zero out loud; an absent count means none.
- Alignment is by baseline wherever text meets text; dots sit on the baseline so they line up with the x-height.
- Words are the platform's own: working, waiting, idle, stopped, retired, failed; project lead, worker; landed, pushed, merged.

## Chrome

- **Brand and status:** the program's name in the serif, and under it the program lead's state as a dot and words. In a recorded run an outlined "Recorded" badge sits at the end of that line, on its baseline, legible on the sidebar in both themes. When the stream drops on a live daemon, the line says "Reconnecting…".
- **Navigation:** Home, Org chart (with the count of live agents), Repository, Messages (with the count of messages), Program lead (with an accent count of the lead's messages the owner hasn't answered).
- **Needs you:** each approval and each unanswered message to the owner as an accent card: what it is, from whom and when, and its first line. Three at most, with "N earlier in the chat" past that.
- **Foot:** the spend meter, then a hairline, then the theme.
- **Theme:** chosen once per device, so it is a quiet labeled row at the very foot of the sidebar: a half-filled circle, "Theme", and the current choice ("System") at the end. It opens a menu upward of System, Light and Dark with their icons and a check on the current one. Light or Dark is stored in `localStorage.theme` and applied before the first paint; System removes it. It was a three-button group in the sidebar and then an unlabeled icon beside the program's name; both were wrong, one for its weight in the chrome and the other for saying nothing.

## Per view

- **Home:** the charter's purpose as the lede, read from `CHARTER.md` on the program repository's `main`. A project awaiting approval comes first, as an accent card with its purpose, who proposed it, its budget and a primary "Approve $N" (live only); it isn't repeated among the projects. Then the program lead: its state and model, the live sessions by state with the zeros left out ("3 live: 1 working, 2 waiting"), or when every session has ended, the time it ended; its goal in the serif under a label; the program's spend against its budget, with the reserve handed to projects and workers while it runs, and the spend by project, by workers outside projects, and by the lead. Then the **Projects**, as cards in a grid that keeps its column width (one project doesn't stretch across the page): name, spend against budget, purpose in two lines, the people as agent rows with model badges for leads and workers alike, and the last thing the project said, held to two lines so the cards in a row line up. Workers the lead started outside any project get their own list, with each one's state and goal: the test262 program arm ran eleven of them and no projects, and Home showed none of it. Then **Decisions**: events rewritten as sentences about decisions, newest first, the platform's bookkeeping left out, the last twelve with "Show all". Pushes to `main` and project branches read as "landed", to proposal branches as "pushed". Goal text and commit subjects keep their code in mono.
- **Org chart:** the tree the spawn records give, nested lists with a hairline guide per level. Each row is state dot, name, a word of role only for leads, model and spend, the spend in a fixed column. With nothing selected, the program lead is: the panel is never empty. The panel shows the agent's role, state, supervisor and reports; when and by whom it was started, and whether in a cloud session; its spend against what it was given; a link to its session; its current goal in the serif with who set it and when, and the goals it replaced in a disclosure; its brief in a disclosure; then Messages and Transcript as tabs that stay in view while the panel scrolls. Messages render as rich text, long ones clipped. The transcript, read from Claude Code's own record, shows the turns the agent was given on a sunken fill, its own words as rich text, and its tool calls folded, failed ones in red. A cloud agent's transcript is at claude.ai, and the panel says so with the link. Ended agents dim only while others run, so a finished program reads whole. Below about 1000 px of content the panel moves under the tree.
- **Repository:** the repositories as tabs, the program repository first, with a lede that says what each one is. `main`'s first-parent history, merges in the strong weight, each commit a push landed on marked "Landed by X · told Y and Z" in a quiet line with the landed mark. That is the prototype's "each merge shown with who was notified because of it", tied by the SHA the notification quotes (`notifiedOf` in `shared`). Branches show ahead and behind `main` or a "Merged" badge, and the message that first reported each tip ("reported to lead" when the author reported it). Pushes, newest first. Below about 940 px of content the columns stack.
- **Messages:** every message, oldest first. Each row is a direction mark (↑ reports and escalations, ↓ briefs and notifications, → across), then who to whom and when to the second, then the text as rich text at a readable measure, so a twenty-line report reads as the list it is; long ones are clipped to ten lines with "Show all". A segmented filter by direction carries each count; a direction with no messages is disabled.
- **Program lead:** the owner's brief (labeled), the owner's messages and the lead's messages to the owner as a chat: the owner's in bubbles on the right, the lead's as serif prose with its lists kept. A goal the owner set is a marked aside with the accent rule, "You set its goal". While the lead works, a line at the end says so. Live, the composer's mode is a segmented choice, Message or New goal, and its button says what will happen, "Send" or "Set goal"; the mode returns to Message after each send. In a recorded run there is no composer at all, only a callout that says the run is recorded and nothing here reaches an agent. With no lead yet, the callout says to start it from Home.

## Verified

Each view in both themes at 1440 × 900 and at 1100 px: finished runs (milestones 1 to 4 and the test262 program arm, 21 agents), mid-run cuts of milestones 3 and 4 with the daemon's `live` flag forced on to show the Approve button and composer, milestone 4 replayed in time through the stream, a snapshot of the running capstone (workers outside projects, nothing reaching the owner), and a program with no lead. The theme menu was driven by keyboard: it opens on the checked choice, moves, chooses, closes on Escape with focus back on its button, and a chosen theme survives a reload. No console errors in any view.

## Cuts

- **No creating programs from the UI.** The owner API creates a program; a first-run flow is product work beyond the proof of concept. Starting the program lead is in Home once a program exists.
- **No live transcript streaming.** The panel refetches as events arrive, which is enough to follow a run.
- **No graph drawing for the org chart.** An indented tree carries the same structure at any size, and reads at a glance.
- **No per-turn spend charts.** The log has the data (`usage.metered`); nothing the owner decides turns on it yet.
- **No layout below about 1000 px of window.** The sidebar doesn't collapse; the owner works at a desk.
- **No Markdown beyond what agents use.** RichText keeps paragraphs, lists, code and bold; headings, links and tables in an agent's text read as plain text.

## Serving

The owner's port serves the built UI and the API from one origin, so the session cookie set by the one-time login link covers both. `?static` loads the event log once instead of streaming it. That mode is for screenshots and for reading a recorded run. `packages/daemon/src/replay.ts` serves a recorded run through the same API, all at once or replayed in time.
