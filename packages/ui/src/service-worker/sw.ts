// The owner UI's service worker: it sends the owner token, kept in this
// origin's storage, as an Authorization header with every request this
// origin's pages make, page loads and form posts included, so the daemon can
// render each page for the owner. A cookie would do the same, but a browser
// sends a cookie to every port on the host, agents' dev servers included;
// a service worker and its storage belong to this origin alone.
//
// It is served as /sw.js with its types stripped (src/pages/sw.js.ts), so it
// uses only syntax that erases and imports nothing.

if (!(self instanceof ServiceWorkerGlobalScope)) {
  throw new TypeError("sw.ts runs only as a service worker");
}
// Checked above, and named with its own type so that its events are a
// service worker's, not a worker's in general.
const scope: ServiceWorkerGlobalScope = self;

const STORE = "ap-owner";
const KEY = "/owner-token";
let token: string | null | undefined;

async function current(): Promise<string | null> {
  if (token === undefined) {
    const found = await (await caches.open(STORE)).match(KEY);
    token = found ? await found.text() : null;
  }
  return token;
}

scope.addEventListener("install", () => {
  void scope.skipWaiting();
});
scope.addEventListener("activate", (e) => {
  e.waitUntil(scope.clients.claim());
});
// The page says when it has kept or forgotten a token.
scope.addEventListener("message", () => {
  token = undefined;
});

scope.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    url.origin !== scope.location.origin ||
    url.pathname.startsWith("/_astro/") ||
    e.request.headers.has("authorization")
  )
    return;
  e.respondWith(
    (async () => {
      const t = await current();
      if (t === null || t === "") return fetch(e.request);
      const headers = new Headers(e.request.headers);
      headers.set("authorization", `Bearer ${t}`);
      return fetch(new Request(e.request, { headers }));
    })(),
  );
});
