import { describe, expect, it } from "vitest";
import { CRITICAL_ROUTES, evaluateRouteHealth, redactDiagnostic } from "./route-smoke-lib.mjs";

describe("browser route smoke health rules", () => {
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
