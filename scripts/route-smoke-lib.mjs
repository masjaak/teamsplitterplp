import { homedir, tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

export const CRITICAL_ROUTES = [
  "/",
  "/sign-in",
  "/sign-up",
  "/auth-callback",
  "/auth-callback?oauth=failed",
  "/app-launch",
  "/app-launch?source=pwa",
  "/complete-profile",
  "/home",
  "/jadwal",
  "/room",
  "/room?source=test",
  "/room/__route_smoke_invalid__",
  "/room/turney17agus",
  "/profile",
  "/history",
  "/map",
  "/distribution-map",
  "/admin",
  "/admin/recovery",
  "/admin/hermes",
  "/admin/analytics",
  "/admin/distribution",
  "/admin/community",
  "/admin/admins",
  "/admin/backup",
  "/admin/inbox",
  "/admin/tournaments",
  "/admin/tournaments/s5738f3prkp5yys9s5v5f8kntx8bjfa8",
  "/admin/tournaments/s5738f3prkp5yys9s5v5f8kntx8bjfa8?tab=matches",
  "/admin/tournaments/new",
  "/admin/tournaments/rooms",
  "/admin/tournaments/rooms?room=tn6uxn",
  "/admin/tournaments/legacy",
  "/admin/tournaments/legacy-tools",
  "/admin/team-management",
  "/admin/teams",
  "/admin/bracket-match",
  "/admin/bracket/tn6uxn",
  "/admin/database-member",
  "/admin/member-verification",
  "/admin/player-badges",
  "/admin/badges",
  "/admin/announcements",
  "/admin/review-approval",
  "/admin/community-settings",
  "/admin/landing-assets",
  "/merch",
  "/merch/jersey-plp",
  "/merch/__route_smoke_invalid__",
  "/tournament/__route_smoke_invalid__",
  "/admin/merch",
];

export const FATAL_COPY_MARKERS = [
  "Halaman ini lagi ada kendala",
  "Data gagal dimuat",
  "This page didn't load",
  "Missing Convex environment variable",
  "Missing Clerk environment variable",
  "Konfigurasi aplikasi belum lengkap",
  "Sesi login belum berhasil dimuat.",
];

export function redactDiagnostic(value) {
  return String(value)
    .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+/gi, "Bearer [REDACTED]")
    .replace(/(authorization|token|session|cookie)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]")
    .replace(/([?&](?:code|state)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED_JWT]");
}

export function withTimeout(promise, timeoutMs, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function waitForUrl(url, label, timeoutMs = 30000, childProcess) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (childProcess && (childProcess.exitCode !== null || childProcess.signalCode)) {
      throw new Error(
        `${label} process exited (code ${childProcess.exitCode ?? "none"}, signal ${childProcess.signalCode ?? "none"})`,
      );
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return response;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(200);
  }
  throw new Error(
    `${label} did not become ready: ${lastError instanceof Error ? lastError.message : lastError}`,
  );
}

export async function readRouteSmokeDocument(cdp) {
  const evaluation = await cdp.send("Runtime.evaluate", {
    expression: `JSON.stringify({
      url: location.href,
      text: document.body?.innerText ?? "",
      bodyWidth: document.body?.getBoundingClientRect().width ?? 0,
      bodyHeight: document.body?.getBoundingClientRect().height ?? 0,
      hydrated: document.documentElement?.dataset?.plpHydrated === "true" || document.body?.dataset?.plpHydrated === "true" || Boolean(document.querySelector('[data-plp-hydrated="true"]')),
      routeSmokeMode: document.querySelector('meta[name="plp-route-smoke-mode"]')?.getAttribute("content") ?? null,
      loadingScreens: [...document.querySelectorAll("[data-plp-loading-screen], [data-plp-splash]")]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((element) => (element.hasAttribute("data-plp-loading-screen") ? "loading screen: " : "boot splash: ") + (element.textContent ?? "").replace(/\\s+/g, " ").trim().slice(0, 120)),
      externalNetworkHints: [...document.querySelectorAll('link[rel="preconnect"], link[rel="dns-prefetch"]')].map((link) => link.href)
    })`,
    returnByValue: true,
  });
  return JSON.parse(evaluation.result?.value ?? "{}");
}

export function routeSmokeChildEnvironment() {
  const env = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: process.env.HOME ?? homedir(),
    TMPDIR: tmpdir(),
    NODE_ENV: "production",
    PLP_ROUTE_SMOKE_MODE: "offline-fixture",
  };
  if (process.env.LANG) env.LANG = process.env.LANG;
  return env;
}

export function evaluateRouteHealth({
  route,
  text,
  hydrated,
  events,
  navigationCount,
  documentCount,
  finalUrl,
  serviceWorkerRegistered,
  serviceWorkerUnregisterCount,
  cacheDeleteCount,
  bodyWidth,
  bodyHeight,
  loadingScreens = [],
  timedOutWaiting = false,
  callbackTerminalState,
  requireLaunchDestination = false,
}) {
  const failures = [];
  const initialUrl = new URL(route, "http://127.0.0.1");
  const isRoomAlias = initialUrl.pathname === "/room";
  const isAppLaunch = route.startsWith("/app-launch");
  const isAuthLifecycle =
    route.startsWith("/auth-callback") ||
    route.startsWith("/sign-in") ||
    route.startsWith("/sign-up") ||
    route.startsWith("/complete-profile");
  const marker = FATAL_COPY_MARKERS.find((candidate) => text.includes(candidate));
  if (marker) failures.push(`rendered fatal copy: "${marker}"`);
  if (!text.trim()) failures.push("rendered a blank page");
  if (loadingScreens.length) {
    failures.push(
      `permanent loading overlay remained after settling: ${loadingScreens.join("; ")}`,
    );
  }
  if ((bodyWidth === 0 || bodyHeight === 0) && text.trim()) {
    failures.push("rendered a zero-size body");
  }
  if (!hydrated) failures.push("did not finish client hydration");
  if (isRoomAlias && navigationCount > 2) {
    failures.push(`exceeded Room alias navigation bound (${navigationCount} navigations)`);
  }
  if (isRoomAlias && documentCount > 1) {
    failures.push(`Room alias performed a hard reload (${documentCount} documents)`);
  }
  if (isRoomAlias && finalUrl) {
    const final = new URL(finalUrl);
    if (final.pathname !== "/jadwal") {
      failures.push(`ended at unexpected route ${final.pathname}`);
    }
    if (final.search !== initialUrl.search) {
      failures.push("did not preserve query string");
    }
  }
  if (isAppLaunch && navigationCount > 2) {
    failures.push(`exceeded launch navigation bound (${navigationCount} navigations)`);
  } else if (!isAppLaunch && navigationCount > 10) {
    failures.push(`possible redirect loop (${navigationCount} navigations)`);
  }
  if (isAppLaunch && documentCount > 1) {
    failures.push(`repeated document bootstrap (${documentCount} documents)`);
  }
  if (isAuthLifecycle && documentCount > 1) {
    failures.push(`repeated document bootstrap (${documentCount} documents)`);
  }
  if (route.startsWith("/auth-callback") && timedOutWaiting) {
    failures.push("callback remained in loading state beyond the bound");
  }
  if (route.startsWith("/auth-callback") && callbackTerminalState === "unknown") {
    failures.push("did not reach a redirect or visible terminal state");
  }
  if (isAppLaunch && finalUrl) {
    const final = new URL(finalUrl);
    const unchanged = final.pathname === route.split("?")[0];
    const expectedDestination =
      final.pathname === "/sign-in" && final.searchParams.get("redirectTo") === "/home";
    if ((!unchanged || requireLaunchDestination) && !expectedDestination) {
      failures.push(`ended at unexpected route ${final.pathname}${final.search}`);
    }
  }
  if (isAppLaunch && serviceWorkerRegistered === false) {
    failures.push("service worker is not registered");
  }
  if (isAppLaunch && serviceWorkerUnregisterCount > 0) {
    failures.push("service worker was unregistered");
  }
  if (isAppLaunch && cacheDeleteCount > 0) {
    failures.push("browser cache was deleted");
  }
  for (const event of events) failures.push(redactDiagnostic(event));
  return failures.map((failure) => `${route}: ${failure}`);
}

export function isFailedResourceEvent(params) {
  if (params.canceled || params.errorText === "net::ERR_ABORTED") return false;
  return true;
}

export function formatConsoleArguments(args = []) {
  return args
    .map((arg) => {
      if (typeof arg.value === "string") return arg.value;
      if (arg.value !== undefined) return JSON.stringify(arg.value);
      return arg.description ?? arg.type ?? "unknown console value";
    })
    .join(" ");
}
