// Pak Login Pak — service worker.
//
// Strategy mix optimised for perceived load speed:
//
//   1. **Hashed assets** (`/assets/*-{hash}.{js,css,png,...}`) →
//      cache-first. Files have content-addressed names, so a hit is
//      always valid forever; no need to revalidate. Saves a network
//      RTT on every navigation.
//
//   2. **Brand icons + manifest** (precached) → cache-first.
//
//   3. **HTML navigations** (`Accept: text/html` or req.mode ===
//      "navigate") → network-first with cache fallback. Ensures the
//      installed PWA always tries to pick up the latest deployed
//      bundle reference, while still working offline.
//
//   4. **Everything else GET on same origin** → stale-while-revalidate.
//      Serve cached immediately if present, refresh in background.
//
// Bumping CACHE_VERSION below forces a SW update on next page load.

const CACHE_VERSION = "v5";
const CACHE_NAME = `plp-${CACHE_VERSION}`;
const PRECACHE_URLS = [
  "/",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/favicon-32.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-192.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/plp-logo.png",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // best-effort: don't fail the entire SW install if one URL is
      // missing on the deployed bundle (e.g. icon size dropped).
      Promise.all(
        PRECACHE_URLS.map((u) =>
          cache.add(u).catch(() => undefined),
        ),
      ),
    ),
  );
});

self.addEventListener("activate", (event) => {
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isHashedAsset(pathname) {
  // Vite emits hashed filenames like /assets/index-A1b2C3d4.js
  // — 8+ hex chars between `-` and the extension.
  return /\/assets\/[^/]+-[A-Za-z0-9_]{8,}\.[a-z0-9]+$/.test(pathname);
}

function isNavigationRequest(req) {
  return (
    req.mode === "navigate" ||
    (req.method === "GET" &&
      (req.headers.get("accept") || "").includes("text/html"))
  );
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req);
  if (cached) return cached;
  const fresh = await fetch(req);
  if (fresh && fresh.status === 200 && fresh.type === "basic") {
    cache.put(req, fresh.clone());
  }
  return fresh;
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.status === 200 && fresh.type === "basic") {
      cache.put(req, fresh.clone());
    }
    return fresh;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    if (req.mode === "navigate") {
      const indexCached = await cache.match("/");
      if (indexCached) return indexCached;
    }
    throw err;
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req);
  const fetchPromise = fetch(req)
    .then((fresh) => {
      if (fresh && fresh.status === 200 && fresh.type === "basic") {
        cache.put(req, fresh.clone());
      }
      return fresh;
    })
    .catch(() => undefined);
  // Return cached immediately if present; otherwise wait for network.
  return cached || (await fetchPromise) || (await fetch(req));
}

// ---------------------------------------------------------------------------
// Fetch handler
// ---------------------------------------------------------------------------

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Skip cross-origin (Convex, Clerk, fonts, etc).
  if (url.origin !== self.location.origin) return;
  // Skip Convex internals just in case.
  if (url.pathname.startsWith("/_convex")) return;

  if (isHashedAsset(url.pathname)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (isNavigationRequest(req)) {
    event.respondWith(networkFirst(req));
    return;
  }
  event.respondWith(staleWhileRevalidate(req));
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});
