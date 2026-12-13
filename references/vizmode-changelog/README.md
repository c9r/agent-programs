# VizMode's changelog, as a reference

VizMode's `/changelog` (https://vizmode.ai/changelog) is a timeline of what people and their AI can newly do or see, one capability per entry, with screenshots in both themes. It exists to show that the product is alive and moving: every day carries its number since work began, every entry its time, and the first page states the totals. This note records how it is built and written, for githost to take what fits. Its paths are in VizMode's repository (github.com/vizmode/vizmode). The design and its reasons are kept in full in `notebooks/changelog.md`.

Screenshots of the live page, taken 2026-12-13:
- `desktop-dark.png`: the head, the lede with its totals, and the first day in the rail at 1440 px.
- `desktop-light.png`: further down, with the day pinned in the rail while its entries scroll past.
- `phone-light.png`: the head and the first day's bar at 390 px.
- `phone-dark.png`: the day's bar pinned at the top while its entries scroll.

## The content collection

One Markdown file per entry, named `<yyyy-mm-dd>-<slug>.md`, in `packages/site/src/content/changelog/`. Its pictures sit in `img/` beside it, so that Astro's `image()` knows their sizes and serves them as WebP. The schema is in `packages/site/src/content.config.ts`:

- `title`: sentence case, no period.
- `date`: with its offset, `2026-12-12T09:55:51-08:00`. This is when the change reached production (see below).
- `shots`: one to three pictures. Each has:
  - `src`, the dark picture or the only one;
  - `light`, the light picture, required unless the picture is the same in both themes;
  - `alt`, required;
  - `caption`, optional;
  - `fixed`, which shows the picture as it is in both themes, for one half of a light and dark pair.
- `link`, optional: `{ href, label }`. The label is a plain verb phrase, such as "Open the gallery".

The body is two to four sentences of plain Markdown. One whole entry (`2026-12-12-seasons.md`):

```md
---
title: "Seasons, with the Earth lit where it is"
date: 2026-12-12T09:55:51-08:00
shots:
  - src: "./img/seasons.png"
    light: "./img/seasons-light.png"
    alt: "The Sun inside an orbit seen at an angle, with the Earth at four points of it, each with its axis leaning the same way and N and S at its poles: fully lit on the far side, dark on the near side, and half lit at either end."
---

A planet can show its axis and its poles, leaning the same way all the way round its sun. On an orbit seen at an angle it is lit as it would be from where it is: its day side faces you on the far side, its night side on the near side, and it is half lit at either end, where its axis leans toward the sun or away from it.
```

Everything the page says about the collection is derived from the entries at build time, in `packages/site/src/changelog.ts`: each change's Pacific day and time, each day's number, the pages, and the lede's totals. So the page never states a number of its own, and nothing goes stale.

## What gets an entry, and how it's written

**The rule: a person must notice it or use it.** An entry is a capability someone watching or making a story can see or use. These are left out, and the notebook names what was left out each time and why:
- internal work: tests, CI, refactors;
- how Claude writes and checks a scene (drafts, lint, readouts, tool annotations), since nobody watching a story notices it;
- things not live for people yet (billing while it's off);
- fixes, unless the fix is itself something people now can do.

When one deploy carries several changes, each visible change gets its own entry, and the rest are named as left out in the notebook.

**Voice and length:**
- **The title** says the capability in plain words: "A turning globe, and continents that move", "Counts drawn one by one".
- **The body** is two to four sentences of what you can now do or see, concretely, with the example the picture shows. It is written for the person, not the developer, and names no internals: no issue numbers, no component APIs, no "we".
- **The tone** is never promotional: no hero, no adjectives, no "exciting", no "New" badges, no version numbers.
- **A first draft too long for the column is cut.** One lost a sentence on chains and rings for being the longest on the page. Another was trimmed to five lines at 1440 px.

**Dated by production, not by merge.** An entry's time is when the deploy that carried it finished ("vizmode deploy: done" in the deploy's log), checked against the commit its CI gate named. Entries from one deploy share a time, and the page orders a tie by title.

**The pictures are the work's own output, at the column's size:**
- **Scenes** are drawn by VizMode's CLI at 1600 px wide, once in each theme (`vizmode frame --width 1600`, with and without `--light`). A story is made for the purpose in a scratch home, so the picture shows exactly the capability.
- **Site pages** are 1024×640 CSS px regions at 2x, stored 1600 wide, captured with Playwright in each `colorScheme`.
- **Both themes are required** for anything VizMode draws. The exceptions: a picture that is the same in every theme (a link's unfurl card), and a pair whose subject is the themes themselves, shown side by side as it is.
- **A picture must read at the column's width.** Several drawings were redrawn wider, or cropped as an enlarged region, until their labels read at 760 px.
- **The picture shows what production draws.** A defect seen while making a picture is filed as an issue, never fixed in the changelog's branch.

## The page

The page is `packages/site/src/pages/changelog/[...page].astro`, prerendered with Astro's `paginate(entries, { pageSize: 10 })` as `/changelog`, `/changelog/2` and so on. Its styles are the site's tokens, so both themes come from one set of rules.

**The head:**
- The `h1` is "Changelog".
- On page 1, the lede has the totals: "New in VizMode, newest first: 56 changes in the 8 days since work began on December 5, 2026. Times are Pacific." The zone is said once, not on every entry.
- Later pages say "Page 2 of 3: December 6–7."

**The timeline, wide (1101 px and up):**
- **Two columns:** a 184 px rail for the day and an entries column of at most 760 px, with a 64 px gap. A 1 px line runs down the middle of the gap. The empty space to the right at 1440 px is deliberate: wider screenshots made entries taller without making them clearer.
- **Each day** is a `<section>` with a two-column grid. Its head sits in the rail with `position: sticky; top: 24px`, and holds:
  - the weekday, small and dim;
  - the date, in 24 px display type;
  - "Day N", counted from the first commit's day;
  - a 9 px dot on the line, ringed in the page color so the line seems to pass behind it.
- **The head pins** while that day's entries scroll past, and the next day's section pushes it out. This is CSS only, with no scroll script.
- **Entries have no dots of their own.** The pinned dot would pass over them, and each entry's time marks it.
- From 761 to 1100 px it's the same layout, with a 148 px rail and a 48 px gap.

**An entry, top to bottom:**
1. **Time**, such as "9:55 AM": dim, with tabular numbers, linking to the entry's anchor.
2. **Title**: an `h3` in display type, with `text-wrap: balance`.
3. **Body**: 17 px, line height 1.55, at most about 36em wide.
4. **Optional link.**
5. **Screenshots**, 24 px below the text.

Entries are 72 px apart, and a day ends with 112 px of space.

**Screenshots:**
- **One picture** fills the column at its own aspect ratio, with `width` and `height` set so nothing shifts as it loads.
- **The frame** has a 12 px radius and the site's surface shadow, a hairline in both themes. That hairline separates a screenshot of a page from the page around it.
- **Two or three pictures** sit side by side, but only for scene frames: a site page cropped to half the column is unreadable.
- **No zoom and no lightbox.** The entry's link goes to the real thing.

**Themed pictures** work as the site's posters do, following the system setting:

```html
<picture>
  <source srcset="x-light.webp" media="(prefers-color-scheme: light)" />
  <img src="x.webp" width="…" height="…" alt="…" loading="lazy" decoding="async" />
</picture>
```

The first entry on a page loads eagerly, and the rest lazily.

**On a phone (760 px and below):**
- **One column,** with no line and no dots.
- **Each day** heads its entries as a full-width bar on one line: "Saturday, December 12" on the left in 15 px semibold, "Day 8" on the right in 13 px dim. The bar has the page's ground and a hairline under it, and is sticky at `top: 0`, so the current day always shows.
- **Smaller type:** titles are 21 px, and bodies 15 px.
- **Tighter spacing:** entries are 56 px apart, and pictures stack 20 px apart.

**The end of the timeline.** The last page ends with the start of the project. It isn't an entry but a constant in `changelog.ts` holding the first commit's time. It shows that time, then "Work on VizMode began" in display type, then one dim line: "The first commit: a brief, a plan, and the foundations." The line ends in an 11 px dot.

**Paging:**
- **Ten entries a page,** newest first, even within a day.
- **A day may split across pages.** It then shows its date on both, and nothing more.
- **The pager** is three parts at any length: "← Newer" (`rel="prev"`), "Page 2 of 3", and "Older →" (`rel="next"`). A missing direction leaves its cell empty, so nothing shifts.

**Navigation.** "Changelog" is in the header between Gallery and GitHub, on wide screens only (a phone's header keeps Gallery, GitHub and the account), and in the footer. The page exists to show the project is alive, which it can't do from the footer alone.

## How the history was backfilled

The page was designed before it was built, in three static HTML mockups (newest page, a middle page, last page). They were made at 1440, 1024 and 390 px, in both themes, from 25 sample entries whose dates come from the project's history. Every state was staged in them:
- a day with one change, and one with five;
- a day pinned, and a day handed over to the next;
- a day split across pages;
- one, two and three pictures;
- a picture that is the same in both themes.

Then the backfill wrote 34 entries in one commit, from the first scene to pictures, each with screenshots in both themes (`4227d7c4`). Since then, entries have been added as each deploy reaches production, usually the same day. Each round is recorded as a dated section of `notebooks/changelog.md`: what got an entry, what was left out and why, and how each picture was made. Each round also photographs the built `/changelog` at 1440 and 390 px, in both themes, to judge the entries as a reader sees them.

## What we'd do differently

- **Date by deploy from the start.** The backfill dated entries by their merge to main, and later entries by the deploy that put them in production. The page mixes the two for its first days.
- **Give each entry a page of its own, and add a feed.** An entry's anchor is only good on its current page: new entries push it to later pages, so it can't be linked for long. A page per entry, and RSS, were cut for later, and both are worth having early.
- **Keep the mockups.** They lived on a design branch and weren't kept on main once the page was built. The notebook carries their decisions, but not the pictures of each state.
- **Cut what doesn't earn its place.** These were all cut, and nobody missed them:
  - a per-day count, "Day 3 · 5 changes";
  - "Continued from page 1" links, which repeated the pager;
  - tags on entries, which were a row of chips the titles already said;
  - a dot on every entry;
  - times in the reader's own zone, which would need a script that shifts the page after load.

## Files

- `packages/site/src/content.config.ts`: the collection and its schema.
- `packages/site/src/content/changelog/`: the entries and their `img/`.
- `packages/site/src/pages/changelog/[...page].astro`: the page.
- `packages/site/src/changelog.ts`: days, times, day numbers, paging and the start constant, all derived from the entries.
- `packages/site/src/poster.ts` and `PosterImage.tsx`: the light and dark `<picture>` pattern.
- `notebooks/changelog.md`: the design with its reasons and cuts, and every round of entries with what was left out and how the pictures were made.
