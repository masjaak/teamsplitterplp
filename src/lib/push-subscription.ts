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
  const source = existingKey as BufferSource;
  const actual =
    source instanceof ArrayBuffer
      ? new Uint8Array(source)
      : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  if (actual.byteLength !== expected.byteLength) return false;
  for (let i = 0; i < expected.byteLength; i += 1) {
    if (actual[i] !== expected[i]) return false;
  }
  return true;
}

export const subscriptionUsesVapidKey = pushApplicationServerKeyMatches;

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
  expirationTime?: number;
  deviceLabel: string;
  userAgent: string;
  platform: string;
  environment: "production" | "staging" | "development";
  diagnostics: PushActivationDiagnostics;
  replacedEndpoint?: string;
};

export type PushSubscriptionSyncState =
  | "active"
  | "needsPermission"
  | "blocked"
  | "unsupported"
  | "syncFailed";

export type PushSubscriptionSyncResult = {
  state: PushSubscriptionSyncState;
  subscription: SubscribeResult | null;
  diagnostics: PushActivationDiagnostics | null;
  message?: string;
  skipped?: "cooldown" | "in_flight";
};

export type PushSupportStatus = "supported" | "unsupported";

export type PushActivationStage =
  | "unsupported_browser"
  | "permission_denied"
  | "missing_vapid_public_key"
  | "service_worker_not_ready"
  | "subscription_failed"
  | "timeout"
  | "unknown_error";

export type PushActivationDiagnostics = {
  stage: PushActivationStage | "success";
  hasVapidPublicKey: boolean;
  hasExistingSubscription: boolean;
  vapidMatched: boolean | null;
  endpointPresent: boolean;
  environment: "production" | "staging" | "development";
};

export class PushActivationError extends Error {
  stage: PushActivationStage;
  diagnostics: PushActivationDiagnostics;

  constructor(stage: PushActivationStage, message: string, diagnostics: PushActivationDiagnostics) {
    super(message);
    this.name = "PushActivationError";
    this.stage = stage;
    this.diagnostics = diagnostics;
  }
}

function createDiagnostics(
  overrides: Partial<PushActivationDiagnostics> = {},
): PushActivationDiagnostics {
  const hostname = typeof globalThis.location === "undefined" ? "" : globalThis.location.hostname;
  return {
    stage: "unknown_error",
    hasVapidPublicKey: false,
    hasExistingSubscription: false,
    vapidMatched: null,
    endpointPresent: false,
    environment: detectPushEnvironment(hostname),
    ...overrides,
  };
}

function pushActivationError(
  stage: PushActivationStage,
  message: string,
  diagnostics: PushActivationDiagnostics,
) {
  return new PushActivationError(stage, message, { ...diagnostics, stage });
}

export function getPushSupportStatus(): PushSupportStatus {
  if (typeof globalThis.window === "undefined") return "unsupported";
  if (!("serviceWorker" in navigator)) return "unsupported";
  if (!("PushManager" in window)) return "unsupported";
  if (!("Notification" in window)) return "unsupported";
  return "supported";
}

const AUTO_SYNC_COOLDOWN_MS = 30_000;
// A successfully registered device does not need a database heartbeat on every focus.
const AUTO_SYNC_SUCCESS_COOLDOWN_MS = 5 * 60_000;
let pushSyncPromise: Promise<PushSubscriptionSyncResult> | null = null;
let lastAutoSyncAt = 0;
let lastAutoSyncResult: PushSubscriptionSyncResult | null = null;
let lastAutoSyncKey: string | null = null;
let lastAutoSyncSaved = false;

function logPushSync(event: string, details: Record<string, unknown> = {}) {
  if (typeof import.meta !== "undefined" && import.meta.env && !import.meta.env.DEV) return;
  console.info(`[push] ${event}`, details);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(
        new PushActivationError(
          "timeout",
          "Push sync timeout.",
          createDiagnostics({
            stage: "timeout",
          }),
        ),
      );
    }, timeoutMs);
    promise.then(resolve, reject).finally(() => clearTimeout(timeout));
  });
}

function buildSubscribeResult(
  subscription: PushSubscription,
  diagnostics: PushActivationDiagnostics,
  replacedEndpoint?: string,
): SubscribeResult {
  return {
    endpoint: subscription.endpoint,
    p256dh: arrayBufferToBase64Url(subscription.getKey("p256dh")),
    auth: arrayBufferToBase64Url(subscription.getKey("auth")),
    expirationTime: subscription.expirationTime ?? undefined,
    deviceLabel: detectDeviceLabel(navigator.userAgent),
    userAgent: navigator.userAgent,
    platform: detectPushPlatform(navigator.userAgent),
    environment: detectPushEnvironment(globalThis.location.hostname),
    diagnostics,
    ...(replacedEndpoint ? { replacedEndpoint } : {}),
  };
}

async function getReadyServiceWorkerRegistration(diagnostics: PushActivationDiagnostics) {
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    throw pushActivationError(
      "service_worker_not_ready",
      "Service worker belum siap. Coba refresh lalu aktifkan ulang.",
      diagnostics,
    );
  }
}

async function getOrCreatePushSubscription(input: {
  vapidPublicKey: string;
  requestPermission: boolean;
}): Promise<SubscribeResult> {
  let diagnostics = createDiagnostics({
    hasVapidPublicKey: input.vapidPublicKey.trim().length > 0,
  });

  if (typeof globalThis.window === "undefined") {
    throw pushActivationError(
      "unsupported_browser",
      "Push subscription hanya bisa aktif di browser.",
      diagnostics,
    );
  }
  if (!input.vapidPublicKey.trim()) {
    throw pushActivationError(
      "missing_vapid_public_key",
      "Konfigurasi push belum aktif di server production.",
      diagnostics,
    );
  }
  if (!("serviceWorker" in navigator)) {
    throw pushActivationError(
      "unsupported_browser",
      "Service worker tidak didukung di browser ini.",
      diagnostics,
    );
  }
  if (!("PushManager" in window)) {
    throw pushActivationError(
      "unsupported_browser",
      "Push notification tidak didukung di browser ini.",
      diagnostics,
    );
  }
  if (Notification.permission === "denied") {
    throw pushActivationError(
      "permission_denied",
      "Notifikasi diblokir di browser. Aktifkan permission notifikasi untuk pakloginpak.web.id dulu.",
      diagnostics,
    );
  }
  if (Notification.permission !== "granted") {
    if (!input.requestPermission) {
      throw pushActivationError(
        "permission_denied",
        "Aktifkan notifikasi dulu supaya PLP bisa membuat subscription push.",
        diagnostics,
      );
    }
    const result = await Notification.requestPermission();
    if (result !== "granted") {
      throw pushActivationError(
        "permission_denied",
        "Notifikasi diblokir di browser. Aktifkan permission notifikasi untuk pakloginpak.web.id dulu.",
        diagnostics,
      );
    }
  }

  const reg = await getReadyServiceWorkerRegistration(diagnostics);
  let sub = await reg.pushManager.getSubscription();
  let replacedEndpoint: string | undefined;
  diagnostics = {
    ...diagnostics,
    hasExistingSubscription: Boolean(sub),
    endpointPresent: Boolean(sub?.endpoint),
  };

  if (sub) {
    const vapidMatched = subscriptionUsesVapidKey(sub, input.vapidPublicKey);
    diagnostics = { ...diagnostics, vapidMatched };
    if (!vapidMatched) {
      replacedEndpoint = sub.endpoint;
      await sub.unsubscribe();
      sub = null;
      diagnostics = {
        ...diagnostics,
        hasExistingSubscription: false,
        endpointPresent: false,
      };
    }
  }

  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(input.vapidPublicKey) as BufferSource,
      });
    } catch {
      throw pushActivationError(
        "subscription_failed",
        "Browser gagal membuat subscription push. Coba reset notifikasi lalu aktifkan ulang.",
        diagnostics,
      );
    }
  }

  diagnostics = {
    ...diagnostics,
    stage: "success",
    endpointPresent: Boolean(sub.endpoint),
  };
  return buildSubscribeResult(sub, diagnostics, replacedEndpoint);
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
  return getOrCreatePushSubscription({ vapidPublicKey, requestPermission: true });
}

export async function repairPushSubscriptionIfPossible(
  vapidPublicKey: string,
  options: { requestPermission?: boolean } = {},
): Promise<PushSubscriptionSyncResult> {
  if (getPushSupportStatus() === "unsupported") {
    logPushSync("push_sync_failed", { stage: "unsupported" });
    return {
      state: "unsupported",
      subscription: null,
      diagnostics: createDiagnostics({ stage: "unsupported_browser" }),
      message: "Browser ini belum mendukung native push notification.",
    };
  }

  if (Notification.permission === "denied") {
    logPushSync("push_sync_permission_denied");
    return {
      state: "blocked",
      subscription: null,
      diagnostics: createDiagnostics({ stage: "permission_denied" }),
      message:
        "Permission notifikasi untuk pakloginpak.web.id sedang diblokir. Aktifkan dulu dari setting browser/app.",
    };
  }

  if (Notification.permission !== "granted" && !options.requestPermission) {
    logPushSync("push_sync_permission_default");
    return {
      state: "needsPermission",
      subscription: null,
      diagnostics: createDiagnostics(),
      message: "Aktifkan notifikasi dulu supaya PLP bisa membuat subscription push.",
    };
  }

  try {
    logPushSync("push_sync_subscribe_start");
    const subscription = await getOrCreatePushSubscription({
      vapidPublicKey,
      requestPermission: Boolean(options.requestPermission),
    });
    return {
      state: "active",
      subscription,
      diagnostics: subscription.diagnostics,
    };
  } catch (error) {
    if (error instanceof PushActivationError) {
      if (error.stage === "permission_denied") {
        const permission = getNotificationPermission();
        return {
          state: permission === "denied" ? "blocked" : "needsPermission",
          subscription: null,
          diagnostics: error.diagnostics,
          message: error.message,
        };
      }
      if (error.stage === "unsupported_browser") {
        return {
          state: "unsupported",
          subscription: null,
          diagnostics: error.diagnostics,
          message: error.message,
        };
      }
    }
    return {
      state: "syncFailed",
      subscription: null,
      diagnostics: error instanceof PushActivationError ? error.diagnostics : null,
      message:
        error instanceof Error
          ? error.message
          : "App belum berhasil menyambungkan notifikasi di device ini.",
    };
  }
}

export async function runManagedPushSubscriptionSync(input: {
  vapidPublicKey: string;
  trigger: "auto" | "manual";
  requestPermission?: boolean;
  timeoutMs: number;
  saveSubscription?: (subscription: SubscribeResult) => Promise<void>;
  now?: () => number;
  coordinatorKey?: string;
}): Promise<PushSubscriptionSyncResult> {
  const now = input.now ?? (() => Date.now());

  if (pushSyncPromise) {
    logPushSync("push_sync_skip_in_flight");
    return pushSyncPromise.then((result) => ({ ...result, skipped: "in_flight" as const }));
  }

  if (
    input.trigger === "auto" &&
    lastAutoSyncKey === (input.coordinatorKey ?? null) &&
    now() - lastAutoSyncAt <
      (lastAutoSyncSaved ? AUTO_SYNC_SUCCESS_COOLDOWN_MS : AUTO_SYNC_COOLDOWN_MS)
  ) {
    logPushSync("push_sync_skip_cooldown");
    return {
      ...(lastAutoSyncResult ?? {
        state: "needsPermission",
        subscription: null,
        diagnostics: null,
      }),
      skipped: "cooldown",
    };
  }

  if (input.trigger === "auto") {
    lastAutoSyncAt = now();
    lastAutoSyncKey = input.coordinatorKey ?? null;
    lastAutoSyncSaved = false;
  }

  logPushSync("push_sync_start", { trigger: input.trigger });
  pushSyncPromise = withTimeout(
    (async () => {
      const result = await repairPushSubscriptionIfPossible(input.vapidPublicKey, {
        requestPermission: input.requestPermission,
      });
      if (result.state !== "active" || !result.subscription || !input.saveSubscription) {
        if (result.state === "active") logPushSync("push_sync_success", { saved: false });
        return result;
      }

      logPushSync("push_sync_save_start", {
        endpointPresent: Boolean(result.subscription.endpoint),
      });
      await input.saveSubscription(result.subscription);
      logPushSync("push_sync_success", {
        endpointPresent: Boolean(result.subscription.endpoint),
      });
      return result;
    })(),
    input.timeoutMs,
  ).catch((error) => {
    if (error instanceof PushActivationError && error.stage === "timeout") {
      logPushSync("push_sync_timeout");
      return {
        state: "syncFailed",
        subscription: null,
        diagnostics: error.diagnostics,
        message: "Notifikasi belum sync. Coba tekan Sync Notifikasi atau Reset Notifikasi.",
      };
    }
    logPushSync("push_sync_failed", {
      errorMessage: error instanceof Error ? error.message : "unknown",
    });
    return {
      state: "syncFailed",
      subscription: null,
      diagnostics: error instanceof PushActivationError ? error.diagnostics : null,
      message:
        error instanceof PushActivationError
          ? error.message
          : "App belum berhasil menyambungkan notifikasi di device ini.",
    };
  });

  try {
    const result = await pushSyncPromise;
    if (input.trigger === "auto") {
      lastAutoSyncResult = result;
      lastAutoSyncSaved = Boolean(
        input.saveSubscription && result.state === "active" && result.subscription,
      );
    }
    return result;
  } finally {
    pushSyncPromise = null;
  }
}

export function resetPushSyncCoordinatorForTests() {
  pushSyncPromise = null;
  lastAutoSyncAt = 0;
  lastAutoSyncResult = null;
  lastAutoSyncKey = null;
  lastAutoSyncSaved = false;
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
