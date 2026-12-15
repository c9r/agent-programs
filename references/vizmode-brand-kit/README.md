# How VizMode's brand kit was made

A brief for another program's agents: how VizMode built a brand kit that holds every image the owner uploads somewhere, and what to learn from it. Learn from it; don't copy it. The paths are relative to the VizMode repository (github.com/vizmode/vizmode). Written 2026-12-14 by VizMode's lead session, from `brand/`, its git history and the builds that read it.

## In short

- One folder, `brand/`, holds the identity, and `brand/kit/` holds the files that get used. SVG masters come first, then PNGs rendered from them at standard sizes, then the favicon set, then one folder of files named for the exact place each is uploaded.
- `brand/kit/README.md` opens with a table: platform, the menu path to the upload slot, the file, and that platform's requirement, quoted with a link to its documentation. That table is how the owner finds what to upload where.
- The product never commits a second copy. The site's and the MCP server's builds copy the favicons, the social card and the MCP icons out of `brand/kit/` on every build. So `brand/` is the one place each file lives.
- The weak point: the PNGs were rendered by hand by an agent session, with no generator script in the repository. Build the generator first (see "What I'd do differently").

## Where it lives and how it's organized

```
brand/
  README.md          the guide: mark, geometry, small sizes, color, type, motion, voice, don'ts, rename notes
  index.html         the brand page: everything on one page, opened from the folder in a browser
  tokens.css         every color as a CSS variable, dark and light, with the interface's surface layers
  fonts/             InterDisplay-SemiBold.woff2, a 21 KB Latin subset for headlines
  mark/              the design's working files: lockup, stacked, symbol, wordmark (dark, light, mono),
                     the motion as SMIL (once and looping) and as a VizMode beat
  icons/             the design's working icons: pixel-drawn 16 and 32 px tiles, the 48 px+ tile, square,
                     maskable, app icons 1024
  applications/      mocks rendered from HTML: social card, landing hero, the player with the mark,
                     GitHub avatar; captures/ holds the screenshots the mocks use
  record/            comparisons from the owner's review, kept as evidence for each change to the mark
  kit/               THE READY FILES, with its own README
    README.md        "where to upload what", naming rules, and a table for every file
    svg/             masters: vizmode-{symbol,wordmark,lockup,lockup-stacked}-{dark,light,mono}.svg,
                     vizmode-icon-{dark,light}.svg, vizmode-icon-square-{dark,light}.svg,
                     vizmode-icon-maskable.svg, vizmode-favicon.svg
    png/icon/        rounded tile and full-bleed square, dark and light, at
                     16 32 48 64 128 180 192 256 512 1024
    png/symbol/      the symbol, transparent and on its ground, 512 1024 2048 wide; mono black and white
    png/lockup/      the lockup and the stacked lockup, the same variants
    png/social/      vizmode-social-card-1200x630.png
    favicon/         the drop-in set for a site's root, under the names browsers expect
    upload/          one file per upload slot, named for the slot
```

### Naming

Every kit file starts `vizmode-`, then says what it is, its variant, and its size in pixels: `vizmode-icon-dark-512.png`, `vizmode-lockup-light-on-ground-1024.png`. Favicon files keep the names browsers and the web app manifest expect (`favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, ...).

- `dark` and `light` name the ground the file is made for. A dark lockup has light ink for a dark ground; a dark icon is a dark tile.
- `mono` is one color: SVGs in `currentColor`, PNGs in black and in white.
- `on-ground` files include their ground plus one disc of clear space on each side. The rest are transparent and cropped to the mark.
- `icon` is the rounded tile with transparent corners. `icon-square` is the tile run to the edges, for platforms that round or mask the corners themselves. `icon-maskable` keeps the whole symbol inside the central 80%.
- For a lockup, the number is its width. For an icon, it is both width and height.

### How the owner finds and uses it

The owner opens `brand/kit/README.md` on GitHub and reads its first table, "Where to upload what". Each row names a platform and the menu path to its upload slot, names the file in `upload/` that fits it, and quotes that platform's requirement with a link. The owner uploads the file, follows any extra step the row gives (such as GitHub's badge color), and is done. To use the mark in a design, they pick a master from `svg/` or a PNG from `png/`. `brand/index.html` shows the whole identity on one page.

## Every asset, its purpose, size, format and requirement

### Upload targets (`brand/kit/upload/`)

| File | Where it goes | Size, format | The platform's requirement it meets |
|---|---|---|---|
| `vizmode-oauth-google-120.png` | Google Auth Platform → Branding → App logo (the OAuth consent screen) | 120 × 120 PNG | Square, 120 × 120, JPG/PNG/BMP, at most 1 MB (Google Cloud help, "Manage OAuth App Branding"). The symbol sits in the central 80% so a round crop keeps it. |
| `vizmode-oauth-github-512.png` | GitHub → Developer settings → OAuth Apps → the app → Application logo | 512 × 512 PNG | PNG/JPG/GIF under 1 MB, at least 200 × 200, shown as a square in a round badge (GitHub Docs, "Creating a custom badge for your OAuth app"). Then set **Badge background color** to the brand's dark ground, `#191919`. |
| `vizmode-github-org-avatar-500.png` | The GitHub organization's profile picture | 500 × 500 PNG | PNG/JPG/GIF under 1 MB, under 3000 × 3000, about 500 × 500 recommended (GitHub Docs, "Profile reference", written for profiles; there is no separate figure for organizations). GitHub rounds the corners itself. |
| `vizmode-mcp-icon-{dark,light}.svg`, `-48.png`, `-96.png` | The MCP server's `icons` in its `serverInfo` | SVG (`sizes: ["any"]`), 48 and 96 PNG, each with `theme` | MCP specification 2025-11-25, `icons`: `src` (HTTPS or `data:`), `mimeType`, `sizes`, `theme`. Clients must support PNG and JPEG and should support SVG and WebP. The 2026-07-28 revision has clients check that an icon comes from the server's own origin, so the server's build serves these from its own origin under `/icons/` (`SERVER_ICONS` in `packages/core/src/tools.ts`). The dark tile is listed first, because it reads on either ground for a client that ignores `theme`. |

The kit README records two platforms that have no slot, so nobody goes looking for one later:
- **Cloudflare Workers:** no app icon. Cloudflare Access's App Launcher takes a logo URL, but VizMode doesn't use Access.
- **ElevenLabs:** documents no workspace logo.

### Social card (`brand/kit/png/social/`)

`vizmode-social-card-1200x630.png`, 1200 × 630, the size Open Graph and X's `summary_large_image` render at. The site sends it as `og:image` and `twitter:image`, with type, width, height and alt, on every page that has no card of its own (`packages/site/src/social.ts`). A story's page instead gets a card drawn per story by the server (`packages/mcp/src/card/`). That card has the same layout and uses the brand's own `lockup-dark.svg` unchanged, and a test holds it to that file (`packages/mcp/test/card.test.ts`). The static card was first built as HTML (`brand/applications/social-card.html`) and rendered in Chrome.

### Favicons and web app (`brand/kit/favicon/`)

| File | Size | Requirement |
|---|---|---|
| `favicon.ico` | 16, 32, 48 in one file | Browsers without SVG favicons. |
| `favicon.svg` | 16 px drawing | Modern browsers. It follows the browser's theme through `prefers-color-scheme` inside the SVG. |
| `favicon-16.png`, `favicon-32.png` | 16, 32 | Pixel-drawn tiles as PNG. |
| `apple-touch-icon.png` | 180 × 180, full bleed | iOS home screen; iOS rounds the corners. |
| `icon-192.png`, `icon-512.png` | 192, 512, full bleed | Web app manifest `icons`. |
| `icon-maskable-192.png`, `icon-maskable-512.png` | 192, 512 | Manifest `purpose: "maskable"`. The symbol stays inside the 80% safe zone. |
| `site.webmanifest` | | Names the four icons, with `theme_color` and `background_color` set to `#191919`. |

The `<head>` tags are in the kit README. The MCP server's origin serves the same favicon set at its root as well as the website. An MCP client such as Claude shows a connector's favicon, fetched from the server's origin once and kept, so it must be there before anyone adds the server (`packages/mcp/scripts/build.ts`).

### General-purpose PNGs (`brand/kit/png/`)

The icon tiles (rounded and square, dark and light) come at 16 to 1024. The symbol and the lockups come at 512, 1024 and 2048 wide, transparent and on their ground, plus mono in black and in white. These serve slots that have no dedicated file yet: a directory listing, a slide, a press kit, a store slot that appears later.

### Inline uses in the product

- The sign-in pages draw the lockup and the tile inline from the masters (`packages/auth/src/page/page-marks.ts`) and import `favicon.svg` and the headline font straight from `brand/` (`page-assets.ts`).
- Third-party marks on sign-in buttons, Google's "G" and GitHub's Invertocat, come from each company's own branding bundle under its rules. They are not redrawn.

## How the assets are generated

- **The masters are hand-written SVG.** The symbol's geometry is in whole units of a 65 × 24 box, and `brand/README.md` records it (part widths, gaps, the disc against the cap height in the lockup). The wordmark is Inter Display SemiBold at −0.012 em, outlined to paths, so no file needs the font.
- **The light variant is computed, not designed.** Each light file is the dark one passed through the product's own `onLight` color function (`packages/scene/src/color.ts`), the same function that makes the product's light theme. A color change therefore reaches both themes at once.
- **Small sizes are redrawn, not scaled.** Below 32 px the symbol is drawn again with every edge on a whole pixel and a clear pixel between parts (`brand/icons/tile-16.svg`, `tile-32.svg`). Everything 48 px and up renders from the vector tile.
- **Rendering:** icons and PNGs were rasterized from the SVG masters with resvg, the rasterizer the product itself uses, so the PNGs match what the product draws. None is scaled from another bitmap. The mocks (social card, hero, player) were built as HTML pages in `brand/applications/` and screenshotted in Chrome.
- **Into the product:** `packages/site/scripts/assets.ts` and `packages/mcp/scripts/build.ts` copy the favicon set, the social card and the MCP icons from `brand/kit/` into each build's generated `public/`, which git ignores. Nothing is committed twice.
- **When the mark changed:** it changed twice in owner review on the day it was proposed. The word went from 28 to 24.5 units, then to 23.5 so it reads as wide as the disc. The icons were also changed so the whole symbol sits inside the square. Each time, the session redrew the 16 and 32 px tiles by hand, edited every master, and re-rendered every PNG, mock and motion file. It kept a before-and-after comparison in `brand/record/`. That kept the kit in step, but only through a session's care.

The sequence, all on 2026-12-06: proposal (`11a3005b`), two review rounds (`076c1283`, `bc12e2a8`), then the kit (`6fcc82cf`). The MCP icons were wired into `serverInfo` the next day (`52077552`).

## What I'd do differently, and what tripped us up

1. **Commit the generator.** The kit has about 120 files, and no script in the repository can remake them. If the mark changes again, an agent has to remember every derivative. Write one script, `brand/render.ts` or similar, that takes the SVG masters and writes every PNG, ICO, upload file and the manifest. Make it the only way the kit's bitmaps are made. Add a test that checks each upload file's dimensions, format and byte size against the requirement table. Then a mark change is one edit plus one command.
2. **Keep one set of masters.** The design's working files (`brand/mark/`, `brand/icons/`) and the kit's masters (`brand/kit/svg/`) are two copies of the same drawings under different names. When they drift, nothing catches it. Make the kit's SVGs the only masters, generate them where you can, and keep exploration in `record/`.
3. **Keep the whole symbol inside an icon.** The first tiles let part of the symbol run in from the edge, so the parts could be bigger. At small sizes it read as a crop, and the owner sent it back. Keep a full-bleed square, a rounded tile and a maskable 80%-safe tile as separate files, because platforms crop differently: iOS rounds, Android masks, GitHub rounds and badges.
4. **Redraw the small sizes.** A favicon scaled down from the vector is blurry and reads as a smudge. Draw 16 and 32 px on the pixel grid, and put both drawings in the `.ico`.
5. **Name upload files for their destination, and cite each requirement.** This worked. The owner never has to work out which size goes where, and when a platform changes its rules, the cited link shows what to recheck. Write down the extra steps too. GitHub's OAuth badge needs a background color set separately, or the logo sits on GitHub's default.
6. **The MCP icons have two catches.** The specification's later revision has clients check that an icon comes from the server's own origin, so the icons can't live on a CDN or the marketing site. They're served from the MCP server's origin. Also, clients such as Claude show the origin's favicon and keep it once fetched, so it has to be right on the first deploy.
7. **Make the light theme a function.** Deriving light from dark with the product's own function kept a dozen files consistent through both review rounds. A separately drawn light set would have drifted.
8. **Check every color pair's contrast as you choose it.** A light-theme dim gray that passed on white failed on the site's warm gray page (4.2 : 1). It needed its own token, `--vm-dim-text`. Measure against every ground the interface actually uses.
9. **Gaps.** The kit has no app-store screenshots, no banners for X, LinkedIn or YouTube, and no per-directory listing images, because nothing needed them yet. Build them as rows in the requirement table when a real slot appears, each with its cited requirement, and render them from the masters.

## For githost

The order that worked for VizMode:

1. Mark and masters.
2. Small-size redraws.
3. The requirement table, with every upload slot githost actually has, each cited. Likely: GitHub organization and OAuth app, Google consent screen, MCP `serverInfo` icons if it has a server, favicon and manifest, and the social card.
4. A generator script that fills `kit/` from the masters, with a test of the upload sizes.
5. Builds that copy from `kit/`, never commit a second copy.
6. A kit README that opens with "where to upload what".
