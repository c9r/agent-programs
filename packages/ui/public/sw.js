// The owner UI's service worker: it sends the owner token, kept in this
// origin's storage, as an Authorization header with every request this
// origin's pages make, page loads and form posts included, so the daemon can
// render each page for the owner. A cookie would do the same, but a browser
// sends a cookie to every port on the host, agents' dev servers included;
// a service worker and its storage belong to this origin alone.

const STORE = 'ap-owner';
const KEY = '/owner-token';
let token;

async function current() {
  if (token === undefined) {
    const found = await (await caches.open(STORE)).match(KEY);
    token = found ? await found.text() : null;
  }
  return token;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
// The page says when it has kept or forgotten a token.
self.addEventListener('message', () => { token = undefined; });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/_astro/') || e.request.headers.has('authorization')) return;
  e.respondWith((async () => {
    const t = await current();
    if (!t) return fetch(e.request);
    const headers = new Headers(e.request.headers);
    headers.set('authorization', `Bearer ${t}`);
    return fetch(new Request(e.request, { headers }));
  })());
});
