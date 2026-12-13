// The little the server-rendered pages do in the browser, none of which needs
// the program's state: opening a long message, keeping a conversation at its
// newest turn, reading the pulse under the pointer, searching the messages in
// place, and signing out. Each handler is delegated from the document, so it
// holds across page swaps and live refreshes alike.
import { navigate } from "astro:transitions/client";
import { formatTime } from "../design/Time.tsx";
import { applyMode } from "../lib/theme.ts";
import { refresh } from "./live.ts";
import { signOut } from "./owner-token.ts";
import { nonEmpty } from "../design/filled.ts";

const each = <T extends Element>(selector: string, f: (el: T) => void) =>
  document.querySelectorAll<T>(selector).forEach(f);
/** The first segment of a path: the view it belongs to. */
const viewOf = (url: URL) => url.pathname.split("/")[1] ?? "";
/** The element an event happened on, if it happened on one. */
const targetOf = (e: Event) => (e.target instanceof Element ? e.target : null);

// ---- Long messages: a toggle only where the text runs past its lines ----

const clipped = new ResizeObserver((entries) => {
  for (const { target } of entries) measure(target.parentElement!);
});
function measure(box: Element): void {
  const clip = box.querySelector<HTMLElement>(":scope > .expandable__clip");
  if (!clip || box.hasAttribute("data-ui-open")) return;
  box.toggleAttribute(
    "data-ui-long",
    clip.scrollHeight > clip.clientHeight + 1,
  );
}
function expandables(): void {
  each(".expandable", (box) => {
    measure(box);
    const clip = box.querySelector(":scope > .expandable__clip");
    if (clip) clipped.observe(clip);
  });
}
document.addEventListener("click", (e) => {
  const toggle = targetOf(e)?.closest(".expandable__toggle");
  if (!toggle) return;
  const box = toggle.closest(".expandable")!;
  const open = box.toggleAttribute("data-ui-open");
  toggle.setAttribute("aria-expanded", String(open));
  if (!open) measure(box);
});

// ---- Conversations open at their newest turn, and stay there as turns arrive ----

const atEnd = new WeakMap<Element, boolean>();
const nearEnd = (el: Element, within = 48) =>
  el.scrollHeight - el.scrollTop - el.clientHeight <= within;
function toEnd(): void {
  each("[data-scroll-end]", (el) => {
    el.scrollTop = el.scrollHeight;
    atEnd.set(el, true);
  });
}
document.addEventListener(
  "scroll",
  (e) => {
    const el = e.target;
    if (!(el instanceof Element)) return;
    if (el.hasAttribute("data-scroll-end")) atEnd.set(el, nearEnd(el));
    // The way back to the latest turn shows once the owner has scrolled well up.
    if (el.classList.contains("chat__scroll"))
      el.toggleAttribute("data-ui-away", !nearEnd(el, 240));
  },
  true,
);
document.addEventListener("click", (e) => {
  if (!targetOf(e)?.closest(".chat__latest")) return;
  const el = document.querySelector(".chat__scroll");
  el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
});

// ---- The pulse: the moment under the pointer ----

const BINS = 330;
function readPulse(plot: HTMLElement, x: number | null): void {
  const pulse = plot.closest(".pulse");
  if (!pulse) return;
  const width = plot.clientWidth;
  const hover = plot.querySelector(".pulse__hover");
  const reading = pulse.querySelector(".pulse__reading");
  const labels = pulse.querySelectorAll<HTMLElement>(
    ".pulse__label[data-counts]",
  );
  if (x === null || !width) {
    plot.removeAttribute("data-ui-hover");
    pulse.removeAttribute("data-ui-reading");
    labels.forEach((l) => {
      const c = l.querySelector(".pulse__count");
      if (c) c.textContent = l.dataset.now === "0" ? "" : (l.dataset.now ?? "");
    });
    return;
  }
  const at = Math.max(0, Math.min(1, x / width));
  const from = Number(plot.dataset.from),
    to = Number(plot.dataset.to);
  hover?.setAttribute("x1", String(at * width));
  hover?.setAttribute("x2", String(at * width));
  plot.setAttribute("data-ui-hover", "");
  pulse.setAttribute("data-ui-reading", "");
  if (reading)
    reading.textContent = formatTime(
      new Date(from + at * (to - from)).toISOString(),
      { now: Date.now() },
      "clock",
    );
  const bin = Math.min(BINS - 1, Math.floor(at * BINS));
  labels.forEach((l) => {
    const n = l.dataset.counts?.split(",")[bin] ?? "0";
    const c = l.querySelector(".pulse__count");
    if (c) c.textContent = n === "0" ? "" : n;
  });
}
let pointer: { plot: HTMLElement; x: number } | null = null;
document.addEventListener("pointermove", (e) => {
  const plot = targetOf(e)?.closest<HTMLElement>(".pulse__plot");
  if (pointer && pointer.plot !== plot) {
    readPulse(pointer.plot, null);
    pointer = null;
  }
  if (!plot) return;
  pointer = { plot, x: e.clientX - plot.getBoundingClientRect().left };
  readPulse(plot, pointer.x);
});

// ---- Messages: search in place, whose messages by address ----

let typing: ReturnType<typeof setTimeout> | null = null;
function searchUrl(form: HTMLFormElement): string {
  // The search form's fields are all text: no file to leave out.
  const q = new URLSearchParams();
  for (const [name, value] of new FormData(form))
    if (typeof value === "string") q.append(name, value);
  if ((q.get("q")?.trim() ?? "") === "") q.delete("q");
  const text = q.toString();
  return form.getAttribute("action") + (text ? `?${text}` : "");
}
document.addEventListener("input", (e) => {
  const form = targetOf(e)?.closest<HTMLFormElement>(
    "form[data-messages-search]",
  );
  if (!form || targetOf(e)?.localName !== "input") return;
  if (typing) clearTimeout(typing);
  typing = setTimeout(() => {
    void refresh(new URL(searchUrl(form), location.href).href, true);
  }, 250);
});
document.addEventListener(
  "submit",
  (e) => {
    const form = targetOf(e)?.closest<HTMLFormElement>(
      "form[data-messages-search]",
    );
    if (!form) return;
    e.preventDefault();
    void refresh(new URL(searchUrl(form), location.href).href, true);
  },
  true,
);
document.addEventListener("change", (e) => {
  const select = targetOf(e)?.closest<HTMLSelectElement>(
    "select[data-messages-who]",
  );
  if (select) void navigate(select.value);
});
/**
 * Marks what the search found with the CSS Custom Highlight API, so the text
 * is never rewritten to mark it.
 */
function highlight(): void {
  // Not every browser has the API, whatever the DOM's types say.
  const registry =
    typeof CSS !== "undefined" && "highlights" in CSS
      ? CSS.highlights
      : undefined;
  if (!registry || typeof Highlight === "undefined") return;
  registry.delete("search");
  const list = document.querySelector<HTMLElement>(".list[data-q]");
  const q = list?.dataset.q;
  if (!list || !nonEmpty(q)) return;
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(list, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent?.toLowerCase() ?? "";
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
      const r = new Range();
      r.setStart(n, i);
      r.setEnd(n, i + q.length);
      ranges.push(r);
    }
  }
  registry.set("search", new Highlight(...ranges));
}

// ---- Signing out: forget the token here ----

document.addEventListener("click", (e) => {
  if (targetOf(e)?.closest("[data-sign-out]")) void signOut();
});

// ---- Page changes ----

// An address from when the UI routed by fragment (#/org/lead), or a sign-in
// (#token=…), followed from a page already open changes only the fragment,
// so no page loads. Loading it lets the page's head do what it does for one
// opened fresh: go to the path, or keep the token.
addEventListener("hashchange", () => {
  if (/^#\/|^#token=/.test(location.hash)) location.reload();
});

// A change of view cross-fades the page; a change within one (another agent,
// another tab, another range) swaps in place.
document.addEventListener("astro:before-swap", (e) => {
  if (
    viewOf(e.from) === viewOf(e.to) ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    e.viewTransition.skipTransition();
});
document.addEventListener("astro:after-swap", () => applyMode());
document.addEventListener("astro:page-load", () => {
  expandables();
  toEnd();
  highlight();
  // An agent chosen from elsewhere (a link in a message) is brought into view
  // in the tree, where the tree stands beside its panel; stacked, the panel
  // comes first and the page opens on it.
  const node = document.querySelector(
    '.org-tree .agent-row[aria-current="true"]',
  );
  const panel = document.querySelector(".org__panel");
  if (
    node &&
    panel &&
    panel.getBoundingClientRect().left > node.getBoundingClientRect().right
  )
    node.scrollIntoView({ block: "nearest" });
});
document.addEventListener("ui:refreshed", () => {
  expandables();
  each("[data-scroll-end]", (el) => {
    if (atEnd.get(el) ?? true) el.scrollTop = el.scrollHeight;
  });
  highlight();
  if (pointer?.plot.isConnected === true) readPulse(pointer.plot, pointer.x);
});
