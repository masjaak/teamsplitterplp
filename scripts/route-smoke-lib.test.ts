import { Server as HttpServer } from "node:http";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CRITICAL_ROUTES,
  evaluateRouteHealth,
  redactDiagnostic,
  waitForUrl,
  withTimeout,
} from "./route-smoke-lib.mjs";
import {
  buildSeatbeltProfile,
  buildRouteSmokeBuildProfile,
  createLoopbackProbeServer,
  isPlaywrightManagedBrowserPath,
  isApprovedSmokeRequest,
} from "./route-smoke-isolation.mjs";

describe("browser route smoke health rules", () => {
  it("allows the offline build only local TCP and denies UDP", () => {
    const profile = buildRouteSmokeBuildProfile();

    expect(profile).toContain('(remote tcp "localhost:*")');
    expect(profile).toContain('(local ip "localhost:*")');
    expect(profile).not.toContain('(remote udp "localhost:*")');
  });

  it("covers canonical and alias Player Badges routes", () => {
    expect(CRITICAL_ROUTES).toContain("/admin/player-badges");
    expect(CRITICAL_ROUTES).toContain("/admin/badges");
  });

  it("covers the canonical Database Member route", () => {
    expect(CRITICAL_ROUTES).toContain("/admin/database-member");
  });

  it("covers the canonical Announcements route", () => {
    expect(CRITICAL_ROUTES).toContain("/admin/announcements");
  });

  it("covers the signed-out Clerk routes", () => {
    expect(CRITICAL_ROUTES).toContain("/sign-in");
    expect(CRITICAL_ROUTES).toContain("/sign-up");
  });

  it("covers direct and PWA app-launch entry points", () => {
    expect(CRITICAL_ROUTES).toContain("/app-launch");
    expect(CRITICAL_ROUTES).toContain("/app-launch?source=pwa");
  });

  it("covers callback, failure, onboarding, and member destinations", () => {
    for (const route of [
      "/auth-callback",
      "/auth-callback?oauth=failed",
      "/complete-profile",
      "/home",
      "/profile",
    ]) {
      expect(CRITICAL_ROUTES).toContain(route);
    }
  });

  it("covers public and admin merch routes", () => {
    for (const route of [
      "/merch",
      "/merch/jersey-plp",
      "/merch/__route_smoke_invalid__",
      "/admin/merch",
    ]) {
      expect(CRITICAL_ROUTES).toContain(route);
    }
  });

  it("covers tournament runtime admin and member routes", () => {
    expect(CRITICAL_ROUTES).toContain("/admin/tournaments/s5738f3prkp5yys9s5v5f8kntx8bjfa8");
    expect(CRITICAL_ROUTES).toContain(
      "/admin/tournaments/s5738f3prkp5yys9s5v5f8kntx8bjfa8?tab=matches",
    );
    expect(CRITICAL_ROUTES).toContain("/room/turney17agus");
  });

  it("covers the canonical Room list, alias, query preservation, and invalid detail", () => {
    for (const route of [
      "/jadwal",
      "/room",
      "/room?source=test",
      "/room/__route_smoke_invalid__",
    ]) {
      expect(CRITICAL_ROUTES).toContain(route);
    }
  });

  it("accepts the Room alias only when it uses one document and preserves the query", () => {
    expect(
      evaluateRouteHealth({
        route: "/room?source=test",
        text: "Jadwal Turney",
        hydrated: true,
        events: [],
        navigationCount: 2,
        documentCount: 1,
        finalUrl: "http://127.0.0.1/jadwal?source=test",
      }),
    ).toEqual([]);
  });

  it("rejects a looping, hard-reloading, or query-dropping Room alias", () => {
    expect(
      evaluateRouteHealth({
        route: "/room?source=test",
        text: "Jadwal Turney",
        hydrated: true,
        events: [],
        navigationCount: 3,
        documentCount: 2,
        finalUrl: "http://127.0.0.1/room",
      }),
    ).toEqual([
      "/room?source=test: exceeded Room alias navigation bound (3 navigations)",
      "/room?source=test: Room alias performed a hard reload (2 documents)",
      "/room?source=test: ended at unexpected route /room",
      "/room?source=test: did not preserve query string",
    ]);
  });

  it("rejects generic fatal error copy and reports its route", () => {
    expect(
      evaluateRouteHealth({
        route: "/profile",
        text: "Halaman ini lagi ada kendala",
        hydrated: true,
        events: [],
        navigationCount: 1,
      }),
    ).toEqual(['/profile: rendered fatal copy: "Halaman ini lagi ada kendala"']);
  });

  it("rejects uncaught console errors", () => {
    expect(
      evaluateRouteHealth({
        route: "/home",
        text: "Home",
        hydrated: true,
        events: ["console.error: query exploded"],
        navigationCount: 1,
      }),
    ).toEqual(["/home: console.error: query exploded"]);
  });

  it("rejects a loading overlay that remains after the route settles", () => {
    expect(
      evaluateRouteHealth({
        route: "/home",
        text: "Loading profil lu Pak...",
        hydrated: true,
        events: [],
        navigationCount: 1,
        loadingScreens: ["Loading profil lu Pak..."],
      }),
    ).toEqual([
      "/home: permanent loading overlay remained after settling: Loading profil lu Pak...",
    ]);
  });

  it("allows only the exact loopback preview origin for browser network requests", () => {
    expect(isApprovedSmokeRequest("http://127.0.0.1:4173/assets/app.js", 4173)).toBe(true);
    expect(isApprovedSmokeRequest("ws://127.0.0.1:4173/socket", 4173)).toBe(true);
    expect(isApprovedSmokeRequest("http://127.0.0.1:4174/", 4173)).toBe(false);
    expect(isApprovedSmokeRequest("http://localhost:4173/", 4173)).toBe(false);
    expect(isApprovedSmokeRequest("https://mellow-ermine-742.convex.cloud/", 4173)).toBe(false);
    expect(isApprovedSmokeRequest("https://clerk.pakloginpak.web.id/", 4173)).toBe(false);
    expect(isApprovedSmokeRequest("file:///etc/passwd", 4173)).toBe(false);
    expect(isApprovedSmokeRequest("not a URL", 4173)).toBe(false);
  });

  it("uses an HTTP server for the local endpoint preflight", () => {
    expect(createLoopbackProbeServer()).toBeInstanceOf(HttpServer);
  });

  it("accepts browser executables only from the Playwright cache", () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "plp-route-smoke-browser-test-"));
    const cacheRoot = join(tempRoot, "ms-playwright");
    const cachedBrowser = join(cacheRoot, "chromium-1234", "chrome");
    const outsideBrowser = join(tempRoot, "Google Chrome");
    mkdirSync(dirname(cachedBrowser), { recursive: true });
    writeFileSync(cachedBrowser, "browser fixture");
    writeFileSync(outsideBrowser, "browser fixture");

    try {
      expect(isPlaywrightManagedBrowserPath(cachedBrowser, cacheRoot)).toBe(true);
      expect(isPlaywrightManagedBrowserPath(outsideBrowser, cacheRoot)).toBe(false);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("fails promptly when a browser protocol command never replies", async () => {
    await expect(
      withTimeout(new Promise(() => undefined), 5, "DevTools did not respond"),
    ).rejects.toThrow("DevTools did not respond");
  });

  it("waits for the local route-smoke endpoint to become ready", async () => {
    const response = new Response(null, { status: 204 });
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(waitForUrl("http://127.0.0.1:4173/", "local smoke test", 1000)).resolves.toBe(
        response,
      );
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("builds a Seatbelt policy limited to the preview and DevTools loopback ports", () => {
    const userDataDirectory = join(tmpdir(), "plp-route-smoke-profile-unit");
    const canonicalTempDirectory = realpathSync(tmpdir());
    const canonicalUserDataDirectory = join(canonicalTempDirectory, basename(userDataDirectory));
    const profile = buildSeatbeltProfile(4173, 9222, userDataDirectory);

    expect(profile).toContain(
      `(deny network-outbound (require-not (require-any (remote ip "localhost:4173") (remote ip "localhost:9222") (literal "${canonicalUserDataDirectory}/SingletonSocket")))`,
    );
    expect(profile).toContain(`(prefix "${join(canonicalTempDirectory, "com.google.Chrome.")}")`);
    expect(profile).toContain(
      '(deny network-bind (require-not (require-any (local ip "localhost:4173") (local ip "localhost:9222")',
    );
    expect(profile).toContain(
      '(deny network-inbound (require-not (require-any (local ip "localhost:4173") (local ip "localhost:9222")',
    );
    expect(profile).not.toContain("(allow network-outbound)");
  });

  it("rejects invalid or duplicate loopback port grants", () => {
    const userDataDirectory = join(tmpdir(), "plp-route-smoke-profile-unit");
    expect(() => buildSeatbeltProfile(4173, 4173, userDataDirectory)).toThrow(/distinct/);
    expect(() => buildSeatbeltProfile(0, 9222, userDataDirectory)).toThrow(/valid TCP ports/);
    expect(() => buildSeatbeltProfile(4173, 65536, userDataDirectory)).toThrow(/valid TCP ports/);
    expect(() => buildSeatbeltProfile(4173, 9222, join(tmpdir(), "unrestricted"))).toThrow(
      /dedicated route-smoke profile directory/,
    );
  });

  it("treats an external browser preconnect hint as a smoke failure", () => {
    expect(
      evaluateRouteHealth({
        route: "/",
        text: "Pak Login Pak",
        hydrated: true,
        events: ["blocked external browser preconnect hint: https://clerk.example"],
        navigationCount: 1,
      }),
    ).toEqual(["/: blocked external browser preconnect hint: https://clerk.example"]);
  });

  it("accepts legitimate empty states", () => {
    expect(
      evaluateRouteHealth({
        route: "/history",
        text: "Belum ada riwayat pertandingan.",
        hydrated: true,
        events: [],
        navigationCount: 1,
      }),
    ).toEqual([]);
  });

  it("rejects extra app-launch redirects and repeated document bootstraps", () => {
    expect(
      evaluateRouteHealth({
        route: "/app-launch",
        text: "Masuk PakLoginPak",
        hydrated: true,
        events: [],
        navigationCount: 3,
        documentCount: 2,
        finalUrl: "http://127.0.0.1/sign-in?redirectTo=/home",
        serviceWorkerRegistered: true,
        serviceWorkerUnregisterCount: 0,
        cacheDeleteCount: 0,
      }),
    ).toEqual([
      "/app-launch: exceeded launch navigation bound (3 navigations)",
      "/app-launch: repeated document bootstrap (2 documents)",
    ]);
  });

  it("rejects hard reloads and unbounded loading in auth lifecycles", () => {
    expect(
      evaluateRouteHealth({
        route: "/auth-callback",
        text: "Menghubungkan akun ke aplikasi PLP...",
        hydrated: true,
        events: [],
        navigationCount: 2,
        documentCount: 2,
        timedOutWaiting: true,
        bodyWidth: 390,
        bodyHeight: 844,
      }),
    ).toEqual([
      "/auth-callback: repeated document bootstrap (2 documents)",
      "/auth-callback: callback remained in loading state beyond the bound",
    ]);
  });

  it("rejects a zero-size body even when text exists", () => {
    expect(
      evaluateRouteHealth({
        route: "/complete-profile",
        text: "Loading...",
        hydrated: true,
        events: [],
        navigationCount: 1,
        documentCount: 1,
        bodyWidth: 0,
        bodyHeight: 0,
      }),
    ).toEqual(["/complete-profile: rendered a zero-size body"]);
  });

  it("rejects an unknown callback terminal state", () => {
    expect(
      evaluateRouteHealth({
        route: "/auth-callback",
        text: "Unexpected callback screen",
        hydrated: true,
        events: [],
        navigationCount: 1,
        documentCount: 1,
        callbackTerminalState: "unknown",
      }),
    ).toEqual(["/auth-callback: did not reach a redirect or visible terminal state"]);
  });

  it("rejects the wrong launch destination or destructive PWA recovery", () => {
    expect(
      evaluateRouteHealth({
        route: "/app-launch?source=pwa",
        text: "Home",
        hydrated: true,
        events: [],
        navigationCount: 2,
        documentCount: 1,
        finalUrl: "http://127.0.0.1/home",
        serviceWorkerRegistered: false,
        serviceWorkerUnregisterCount: 1,
        cacheDeleteCount: 1,
      }),
    ).toEqual([
      "/app-launch?source=pwa: ended at unexpected route /home",
      "/app-launch?source=pwa: service worker is not registered",
      "/app-launch?source=pwa: service worker was unregistered",
      "/app-launch?source=pwa: browser cache was deleted",
    ]);
  });

  it("accepts a visible unresolved launch when local Clerk cannot resolve auth", () => {
    expect(
      evaluateRouteHealth({
        route: "/app-launch",
        text: "Menyiapkan aplikasi PLP...",
        hydrated: true,
        events: [],
        navigationCount: 1,
        documentCount: 1,
        finalUrl: "http://127.0.0.1/app-launch",
        serviceWorkerRegistered: true,
        serviceWorkerUnregisterCount: 0,
        cacheDeleteCount: 0,
      }),
    ).toEqual([]);
  });

  it("requires the final sign-in route for production launch smoke", () => {
    expect(
      evaluateRouteHealth({
        route: "/app-launch",
        text: "Menyiapkan aplikasi PLP...",
        hydrated: true,
        events: [],
        navigationCount: 1,
        documentCount: 1,
        finalUrl: "https://pakloginpak.web.id/app-launch",
        serviceWorkerRegistered: true,
        serviceWorkerUnregisterCount: 0,
        cacheDeleteCount: 0,
        requireLaunchDestination: true,
      }),
    ).toEqual(["/app-launch: ended at unexpected route /app-launch"]);
  });

  it("accepts the safely encoded canonical sign-in destination", () => {
    expect(
      evaluateRouteHealth({
        route: "/app-launch",
        text: "Masuk PakLoginPak",
        hydrated: true,
        events: [],
        navigationCount: 2,
        documentCount: 1,
        finalUrl: "https://pakloginpak.web.id/sign-in?redirectTo=%2Fhome",
        serviceWorkerRegistered: true,
        serviceWorkerUnregisterCount: 0,
        cacheDeleteCount: 0,
        requireLaunchDestination: true,
      }),
    ).toEqual([]);
  });

  it("redacts credentials from diagnostics", () => {
    expect(redactDiagnostic("authorization: Bearer secret-value token=abc123")).not.toContain(
      "secret-value",
    );
    expect(redactDiagnostic("authorization: Bearer secret-value token=abc123")).not.toContain(
      "abc123",
    );
    expect(redactDiagnostic("/auth-callback?code=oauth-secret&state=state-secret")).not.toContain(
      "oauth-secret",
    );
  });
});
