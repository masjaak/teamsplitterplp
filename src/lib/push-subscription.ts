// Phase 5 — Native Web Push (frontend helpers).
//
// Pure utilities for opting in/out + serialising the browser's
// PushSubscription object into the shape Convex stores. Side effects
// (calling navigator.serviceWorker, requesting permission) are
// isolated in `requestPushPermission` + `subscribeToPush` so the
// pure functions stay testable.

/**
 * Convert a base64url-encoded VAPID public key into the Uint8Array
 * format that PushManager.subscribe() expects.
 *
 * Pure function — no side effects, no DOM access. Testable.
 *
 * Spec: VAPID public keys are 65 raw bytes (1 prefix + 64 EC point);
 * base64url-encoded that's 87 characters (without padding).
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  // Pad to multiple of 4 with '='.
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  // Convert URL-safe base64 to standard base64.
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  // Decode — atob is browser-only, but Node 16+ also has it globally,
  // so this works in both vitest (jsdom or node) and the browser.
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Convert an ArrayBuffer-derived key (e.g. PushSubscription.getKey())
 * to base64url string for storage in Convex.
 */
export function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function pushApplicationServerKeyMatches(
  subscription: PushSubscription,
  vapidPublicKey: string,
): boolean {
  const existingKey = subscription.options.applicationServerKey;
  if (!existingKey) return false;

  const expected = urlBase64ToUint8Array(vapidPublicKey);
  const actual = new Uint8Array(existingKey);
  if (actual.byteLength !== expected.byteLength) return false;
  for (let i = 0; i < expected.byteLength; i += 1) {
    if (actual[i] !== expected[i]) return false;
  }
  return true;
}

/**
 * Detect a friendly device label from the user agent so admin can
 * see "iPhone 15 Safari" rather than the raw endpoint URL.
 *
 * Best-effort heuristic — covers the major cases. Returns "Unknown"
 * when UA is empty or unparseable.
 */
export function detectDeviceLabel(ua: string): string {
  if (!ua) return "Unknown";
  const isIos = /iPhone|iPad|iPod/.test(ua);
  const isAndroid = /Android/.test(ua);
  const isMac = /Macintosh/.test(ua);
  const isWindows = /Windows/.test(ua);
  const isLinux = /Linux/.test(ua) && !isAndroid;
  const browser =
    /Chrome\//.test(ua) && !/Edg\/|OPR\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua) && !/Chrome/.test(ua)
          ? "Safari"
          : /Edg\//.test(ua)
            ? "Edge"
            : "Browser";
  const platform = isIos
    ? "iOS"
    : isAndroid
      ? "Android"
      : isMac
        ? "Mac"
        : isWindows
          ? "Windows"
          : isLinux
            ? "Linux"
            : "Device";
  return `${platform} ${browser}`;
}

export function detectPushPlatform(ua: string): string {
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Macintosh/.test(ua)) return "macos";
  if (/Windows/.test(ua)) return "windows";
  if (/Linux/.test(ua)) return "linux";
  return "unknown";
}

export function detectPushEnvironment(hostname: string): "production" | "staging" | "development" {
  const host = hostname.toLowerCase();
  if (host === "pakloginpak.web.id" || host === "www.pakloginpak.web.id") return "production";
  if (host.includes("staging") || host.includes("vercel.app")) return "staging";
  return "development";
}

// ---------------------------------------------------------------------------
// Side-effect-y wrappers — browser-only.
// ---------------------------------------------------------------------------

declare const window: {
  Notification: {
    permission: NotificationPermission;
    requestPermission: () => Promise<NotificationPermission>;
  };
};

export type SubscribeResult = {
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceLabel: string;
  userAgent: string;
  platform: string;
  environment: "production" | "staging" | "development";
};

export type PushSupportStatus = "supported" | "unsupported";

export function getPushSupportStatus(): PushSupportStatus {
  if (typeof globalThis.window === "undefined") return "unsupported";
  if (!("serviceWorker" in navigator)) return "unsupported";
  if (!("PushManager" in window)) return "unsupported";
  if (!("Notification" in window)) return "unsupported";
  return "supported";
}

/**
 * Subscribe the current device to web push. Idempotent — re-subscribing
 * on the same device returns the existing subscription details.
 *
 * Throws if:
 *   - service worker not registered
 *   - notifications not supported
 *   - permission denied by user
 */
export async function subscribeToPush(vapidPublicKey: string): Promise<SubscribeResult> {
  if (typeof globalThis.window === "undefined") {
    throw new Error("Push subscription only works in browser.");
  }
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service worker tidak didukung di browser ini.");
  }
  if (!("PushManager" in window)) {
    throw new Error("Push notification tidak didukung di browser ini.");
  }
  if (Notification.permission === "denied") {
    throw new Error("Notifikasi di-block. Buka Settings → Site Settings → Notifications.");
  }
  if (Notification.permission !== "granted") {
    const result = await Notification.requestPermission();
    if (result !== "granted") {
      throw new Error("Permission ditolak.");
    }
  }

  const reg = await navigator.serviceWorker.ready;
  // Already subscribed? Reuse it (idempotent).
  let sub = await reg.pushManager.getSubscription();
  if (sub && !pushApplicationServerKeyMatches(sub, vapidPublicKey)) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) {
    // Cast: TS5+ widened Uint8Array's buffer type to ArrayBufferLike,
    // but PushManager.subscribe still expects ArrayBuffer-backed.
    // The underlying bytes are valid; the cast is just a type bridge.
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    });
  }
  return {
    endpoint: sub.endpoint,
    p256dh: arrayBufferToBase64Url(sub.getKey("p256dh")),
    auth: arrayBufferToBase64Url(sub.getKey("auth")),
    deviceLabel: detectDeviceLabel(navigator.userAgent),
    userAgent: navigator.userAgent,
    platform: detectPushPlatform(navigator.userAgent),
    environment: detectPushEnvironment(globalThis.location.hostname),
  };
}

/**
 * Unsubscribe the current device. Returns the endpoint that was
 * unsubscribed (caller passes it to Convex to delete the row).
 */
export async function unsubscribeFromPush(): Promise<string | null> {
  if (typeof globalThis.window === "undefined") return null;
  if (!("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  return endpoint;
}

/** Returns the current browser permission state, "default" if no API. */
export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof globalThis.window === "undefined") return "default";
  if (getPushSupportStatus() === "unsupported") return "unsupported";
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission;
}
