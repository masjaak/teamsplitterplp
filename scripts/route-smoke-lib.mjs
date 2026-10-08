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
  "/admin",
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
];

export function redactDiagnostic(value) {
  return String(value)
    .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+/gi, "Bearer [REDACTED]")
    .replace(/(authorization|token|session|cookie)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]")
    .replace(/([?&](?:code|state)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED_JWT]");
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
