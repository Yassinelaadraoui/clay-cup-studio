// Offline cache for Clay Cup Studio. Generated into dist/sw.js by scripts/build.mjs.
const VERSION = __VERSION__;
const ASSETS = __ASSETS__;
const CACHE = "clay-cup-studio-" + VERSION;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith("clay-cup-studio-") && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
// Cache first: the app has no server data, so the cached copy is always usable offline.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    caches
      .match(e.request, { ignoreSearch: true })
      .then(
        (hit) =>
          hit ||
          fetch(e.request).catch(() =>
            e.request.mode === "navigate" ? caches.match("index.html") : Response.error(),
          ),
      ),
  );
});
