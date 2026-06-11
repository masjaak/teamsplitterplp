// Pak Login Pak — service worker.
// Strategy: NETWORK-FIRST for HTML/JS/CSS so installed PWAs always
// pick up the latest deployed bundle. Falls back to cache only when
// offline.
//
// Bumping CACHE_VERSION below forces a SW update on next page load.
// The service worker itself is HTTP-cached for 0 seconds (set by the
// `Service-Worker: script` header default), so updating just this
// file is enough to push a refresh to all installed clients.

const CACHE_VERSION = "v3";
const CACHE_NAME = `plp-${CACHE_VERSION}`;
const PRECACHE_URLS = [
  "/",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/favicon-32.png",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/plp-logo.png",
];

self.addEventListener("install", (event) => {
  // Activate this SW immediately on install — don't wait for old
  // tabs to close. Installed PWA picks up new code on next open.
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)),
  );
});

self.addEventListener("activate", (event) => {
  // Clean up older cache versions to avoid disk bloat. We DON'T
  // claim() here so existing pages keep their old controller until
  // they navigate or refresh — avoids racey first-load reloads.
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("plp-") && k !== CACHE_NAME)
          .map((k) => caches.delete(k)),
      );
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;

  // Only handle GET. Mutations / POSTs go straight to network.
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Skip cross-origin requests (Convex, Clerk APIs, etc).
  if (url.origin !== self.location.origin) return;

  // Skip Convex websocket / streaming endpoints just in case.
  if (url.pathname.startsWith("/_convex")) return;

  // Network-first: fetch fresh, fall back to cache only on offline.
  event.respondWith(
    (async () => {
      try {
        const fresh = await fetch(req);
        // Cache successful navigations + static assets for offline.
        if (fresh && fresh.status === 200 && fresh.type === "basic") {
          const clone = fresh.clone();
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, clone);
        }
        return fresh;
      } catch (err) {
        // Offline — serve cached copy if any.
        const cached = await caches.match(req);
        if (cached) return cached;
        // For navigations, fall back to cached index.html.
        if (req.mode === "navigate") {
          const indexCached = await caches.match("/");
          if (indexCached) return indexCached;
        }
        throw err;
      }
    })(),
  );
});

// Allow the page to ping the SW to skip waiting (used by app-side
// "update available, reload?" UI if we add one later).
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});
