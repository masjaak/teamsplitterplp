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
//      "navigate") → network-only. HTML references hashed JS chunks;
//      serving a stale HTML document after deploy can point the browser
//      at deleted chunks, leaving users stuck on the SSR splash.
//
//   4. **Everything else GET on same origin** → stale-while-revalidate.
//      Serve cached immediately if present, refresh in background.
//
// Bumping CACHE_VERSION below forces a SW update on next page load.

const CACHE_VERSION = "v2026-11-27-asset-html-guard";
const CACHE_NAME = `plp-${CACHE_VERSION}`;
const DEFAULT_NOTIFICATION_ICON = "/icons/plp-icon-192-v3.png";
const DEFAULT_NOTIFICATION_BADGE = "/icons/plp-badge-96.png";
const PRECACHE_URLS = [
  "/manifest.webmanifest",
  "/favicon.svg",
  "/favicon-16x16-v3.png",
  "/favicon-32x32-v3.png",
  DEFAULT_NOTIFICATION_ICON,
  "/icons/plp-icon-512-v3.png",
  "/icons/plp-maskable-192-v3.png",
  "/icons/plp-maskable-512-v3.png",
  "/icons/plp-badge-72.png",
  DEFAULT_NOTIFICATION_BADGE,
  "/icons/plp-badge-128.png",
  "/apple-touch-icon-v3.png",
  "/plp-logo.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // best-effort: don't fail the entire SW install if one URL is
      // missing on the deployed bundle (e.g. icon size dropped).
      Promise.all(PRECACHE_URLS.map((u) => cache.add(u).catch(() => undefined))),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith("plp-") && k !== CACHE_NAME).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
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
    (req.method === "GET" && (req.headers.get("accept") || "").includes("text/html"))
  );
}

function isHtmlResponse(res) {
  return (res.headers.get("content-type") || "").includes("text/html");
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req);
  if (cached) return cached;
  const fresh = await fetch(req);
  // A hashed asset answered with HTML is the SPA shell for a removed chunk; caching it would break
  // the app permanently for this install.
  if (fresh && fresh.status === 200 && fresh.type === "basic" && !isHtmlResponse(fresh)) {
    cache.put(req, fresh.clone());
  }
  return fresh;
}

async function navigationNetworkOnly(req) {
  try {
    return await fetch(req);
  } catch {
    return new Response(
      '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="font-family:system-ui;padding:24px"><h1>Offline</h1><p>Koneksi lagi putus. Refresh lagi pas internet sudah balik.</p></body>',
      {
        status: 503,
        headers: { "content-type": "text/html; charset=utf-8" },
      },
    );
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
    event.respondWith(navigationNetworkOnly(req));
    return;
  }
  event.respondWith(staleWhileRevalidate(req));
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

// ---------------------------------------------------------------------------
// Phase 5 — Native Web Push handler
// ---------------------------------------------------------------------------
//
// Browser delivers `push` event when the push service forwards a
// notification. We parse the JSON payload sent by the Convex action
// and render a system notification with PLP branding.
//
// Payload shape:
// {
//   title, body, link?, url?, targetUrl?, icon?, badge?, image?, tag?,
//   platform?, allowIosIcon?, renotify?, requireInteraction?, vibrate?,
//   actions?, data?: { url?, targetUrl?, platform? }
// }

const DEFAULT_NOTIFICATION_PAYLOAD = {
  title: "Pak, Ada Info Baru Buat Mabar",
  body: "Ada update baru dari PLP.",
  icon: DEFAULT_NOTIFICATION_ICON,
  badge: DEFAULT_NOTIFICATION_BADGE,
  tag: "plp-announcement",
  renotify: true,
  requireInteraction: true,
  vibrate: [200, 100, 200, 100, 300],
  data: {
    url: "/",
  },
};

const NOTIFICATION_ACTION_TARGETS = {
  open_schedule: "/member/schedule",
  open_home: "/",
};

function normalizeLegacyAppPath(pathname) {
  if (pathname === "/member/home") return "/";
  if (pathname === "/member/schedule") return "/jadwal";
  return pathname;
}

function resolveClientUrl(target) {
  try {
    const url = new URL(target || "/", self.location.origin);
    if (url.origin !== self.location.origin) return new URL("/", self.location.origin);
    url.pathname = normalizeLegacyAppPath(url.pathname);
    return url;
  } catch {
    return new URL("/", self.location.origin);
  }
}

function resolveNotificationInboxUrl(data) {
  if (!Object.prototype.hasOwnProperty.call(data, "notificationId")) return null;
  const notificationId = data.notificationId;
  if (typeof notificationId === "string" && /^[A-Za-z0-9_-]{10,80}$/.test(notificationId)) {
    return new URL(`/inbox/${notificationId}`, self.location.origin);
  }
  return new URL("/inbox", self.location.origin);
}

function toAbsoluteUrl(value) {
  if (!value || typeof value !== "string") return undefined;
  try {
    return new URL(value, self.location.origin).toString();
  } catch {
    return undefined;
  }
}

function normalizeNotificationPayload(input) {
  const payload =
    input && typeof input === "object"
      ? {
          ...DEFAULT_NOTIFICATION_PAYLOAD,
          ...input,
          data: {
            ...DEFAULT_NOTIFICATION_PAYLOAD.data,
            ...(input.data && typeof input.data === "object" ? input.data : {}),
          },
        }
      : DEFAULT_NOTIFICATION_PAYLOAD;
  const targetUrl =
    payload.data.targetUrl ??
    payload.data.url ??
    payload.targetUrl ??
    payload.url ??
    payload.link ??
    "/";

  payload.data = {
    ...payload.data,
    url: targetUrl,
    targetUrl,
  };

  payload.title =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title
      : DEFAULT_NOTIFICATION_PAYLOAD.title;
  payload.body =
    typeof payload.body === "string" && payload.body.trim()
      ? payload.body
      : DEFAULT_NOTIFICATION_PAYLOAD.body;
  payload.icon =
    typeof payload.icon === "string" && payload.icon.trim()
      ? payload.icon
      : DEFAULT_NOTIFICATION_ICON;
  payload.badge =
    typeof payload.badge === "string" && payload.badge.trim()
      ? payload.badge
      : DEFAULT_NOTIFICATION_BADGE;
  if (typeof payload.image !== "string" || !payload.image.trim()) {
    delete payload.image;
  }
  payload.tag =
    typeof payload.tag === "string" && payload.tag.trim()
      ? payload.tag
      : DEFAULT_NOTIFICATION_PAYLOAD.tag;

  if (!Array.isArray(payload.actions)) {
    payload.actions = [];
  } else {
    payload.actions = payload.actions
      .filter(
        (action) => action && typeof action.action === "string" && typeof action.title === "string",
      )
      .slice(0, 2);
  }

  if (!Array.isArray(payload.vibrate)) {
    payload.vibrate = DEFAULT_NOTIFICATION_PAYLOAD.vibrate;
  }

  return payload;
}

function isIosLike(userAgent, platform) {
  return /iphone|ipad|ipod|ios/.test(`${userAgent || ""} ${platform || ""}`.toLowerCase());
}

function isIosNotificationPayload(payload) {
  const runtimeUserAgent =
    typeof self.navigator?.userAgent === "string" ? self.navigator.userAgent : "";
  const runtimePlatform =
    typeof self.navigator?.platform === "string" ? self.navigator.platform : "";
  return (
    payload?.platform === "ios" ||
    payload?.data?.platform === "ios" ||
    isIosLike(runtimeUserAgent, runtimePlatform)
  );
}

function buildNotificationOptions(payload) {
  const options = {
    body: payload.body,
    tag: payload.tag,
    data: payload.data,
  };

  if (isIosNotificationPayload(payload)) {
    if (payload.icon && payload.allowIosIcon === true) {
      options.icon = payload.icon;
    }
    return options;
  }

  options.icon = toAbsoluteUrl(payload.icon) || toAbsoluteUrl(DEFAULT_NOTIFICATION_ICON);
  options.badge = toAbsoluteUrl(payload.badge) || toAbsoluteUrl(DEFAULT_NOTIFICATION_BADGE);
  options.renotify = Boolean(payload.renotify);
  options.requireInteraction = Boolean(payload.requireInteraction);
  options.vibrate = payload.vibrate;
  if (payload.actions.length > 0) options.actions = payload.actions;
  const image = toAbsoluteUrl(payload.image);
  if (image?.startsWith("https://")) options.image = image;
  return options;
}

async function setWorkerBadge(count) {
  try {
    if ("setAppBadge" in self.registration) {
      await self.registration.setAppBadge(count);
    }
  } catch {
    // Badging support is platform-specific.
  }
}

async function clearWorkerBadge() {
  try {
    if ("clearAppBadge" in self.registration) {
      await self.registration.clearAppBadge();
    }
  } catch {
    // Badging support is platform-specific.
  }
}

self.addEventListener("push", (event) => {
  let rawPayload = null;
  try {
    if (event.data) {
      rawPayload = event.data.json();
    }
  } catch {
    // Best-effort — if payload isn't JSON, fall back to default copy.
  }
  const payload = normalizeNotificationPayload(rawPayload);
  const options = buildNotificationOptions(payload);

  event.waitUntil(
    Promise.all([self.registration.showNotification(payload.title, options), setWorkerBadge(1)]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const payloadTarget = data.url ?? data.targetUrl ?? "/";
  let target = payloadTarget;
  const inboxUrl = resolveNotificationInboxUrl(data);
  if (!inboxUrl && event.action === "open_home") {
    target = NOTIFICATION_ACTION_TARGETS.open_home;
  } else if (!inboxUrl && event.action === "open_schedule") {
    target = NOTIFICATION_ACTION_TARGETS.open_schedule;
  } else if (
    !inboxUrl &&
    (event.action === "open_announcement" ||
      event.action === "open_room" ||
      event.action === "open_match")
  ) {
    target = payloadTarget;
  }

  event.waitUntil(
    (async () => {
      await clearWorkerBadge();
      const targetUrl = inboxUrl ?? resolveClientUrl(target);
      const allClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of allClients) {
        const url = new URL(client.url);
        if (url.href === targetUrl.href) {
          await client.focus();
          return;
        }
      }
      for (const client of allClients) {
        const url = new URL(client.url);
        if (url.origin === self.location.origin) {
          await client.focus();
          client.navigate?.(targetUrl.href);
          return;
        }
      }
      await self.clients.openWindow(targetUrl.href);
    })(),
  );
});
