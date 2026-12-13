// Keeps the page current while the program runs. The server renders every
// page; this follows the program's changes (see changes.ts), and
// then asks the server for the page again and morphs the one in the window
// into it, so what the owner is reading, typing, scrolling or has opened stays
// put. It runs once per window: Astro's client router keeps it, and the
// stream, across page changes.
import { Idiomorph } from "idiomorph";
import { followChanges } from "./changes.ts";

const root = document.documentElement;
let timer: ReturnType<typeof setTimeout> | null = null;
let busy = false;
let again = false;
let stale = false;

/** Attributes the page's own scripts own, which a refresh leaves alone. */
const ours = (name: string, el: Element) =>
  name.startsWith("data-ui-") ||
  (name === "open" &&
    (el.localName === "details" || el.localName === "dialog"));

/** An island's identity: what it was rendered from, not its render's id. */
const island = (el: Element) =>
  ["component-url", "component-export", "props", "client"]
    .map((a) => el.getAttribute(a))
    .join("\n");

/**
 * Morphs the page's frame into a newer render of it. An island whose props are
 * unchanged keeps its state; one whose props changed is replaced, and hydrates
 * again.
 */
export function morph(next: Document): void {
  const now = document.querySelector(".shell");
  const then = next.querySelector(".shell");
  if (!now || !then) return;
  const replaced: Array<[Element, Element]> = [];
  // Synchronous here: Idiomorph returns a promise only when it merges a
  // document head, and this morphs the shell alone.
  void Idiomorph.morph(now, then, {
    morphStyle: "outerHTML",
    ignoreActiveValue: true,
    restoreFocus: true,
    callbacks: {
      beforeNodeMorphed(old, fresh) {
        if (old instanceof Element && old.localName === "astro-island") {
          if (fresh instanceof Element && island(old) !== island(fresh))
            replaced.push([old, fresh]);
          return false;
        }
        return true;
      },
      beforeAttributeUpdated: (name, el) => !ours(name, el),
    },
  });
  // An island in use (focused, holding an unsaved change, or with a dialog
  // open) keeps its state until a later refresh finds it idle.
  const inUse = (el: Element) =>
    el.contains(document.activeElement) ||
    el.querySelector("[data-ui-dirty], dialog[open]") !== null;
  for (const [old, fresh] of replaced)
    if (!inUse(old)) old.replaceWith(document.importNode(fresh, true));
  root.dataset.seq = next.documentElement.dataset.seq ?? root.dataset.seq;
  if (next.title) document.title = next.title;
  document.dispatchEvent(new Event("ui:refreshed"));
}

/**
 * Renders `url` on the server and morphs this page into it: a live refresh, or
 * a change of the page's own query (a search) that keeps the page in place.
 */
export async function refresh(
  url = location.href,
  replace = false,
): Promise<void> {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  try {
    const r = await fetch(url, { headers: { accept: "text/html" } });
    const next = new DOMParser().parseFromString(await r.text(), "text/html");
    // The daemon no longer knows this browser: show the page as it now is.
    if (next.documentElement.dataset.access !== "owner") {
      location.reload();
      return;
    }
    if (replace) history.replaceState(history.state, "", url);
    else if (url !== location.href) return;
    morph(next);
  } catch {
    // The next change, or the next tick, tries again.
  } finally {
    busy = false;
    if (again) {
      again = false;
      schedule();
    }
  }
}

function schedule(): void {
  if (document.hidden) {
    stale = true;
    return;
  }
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void refresh();
  }, 600);
}

let up = true;
let following: { stop(): void } | null = null;
function connect(): void {
  if (following || root.dataset.access !== "owner") return;
  following = followChanges({
    changed: (seq) => {
      if (seq !== Number(root.dataset.seq)) schedule();
    },
    up: () => {
      up = true;
      delete root.dataset.uiReconnecting;
    },
    down: () => {
      up = false;
      root.dataset.uiReconnecting = "";
    },
    // Refused: see what the page now is (signed out, most likely).
    refused: () => {
      void refresh();
    },
  });
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && stale) {
    stale = false;
    schedule();
  }
});
// Times read "4m ago"; keep them true while nothing else changes.
setInterval(() => {
  if (!document.hidden && root.dataset.access === "owner") schedule();
}, 30_000);
// A swap brings a new <html>, without the marks this script set on it.
document.addEventListener("astro:after-swap", () => {
  if (!up) root.dataset.uiReconnecting = "";
  connect();
});
connect();
