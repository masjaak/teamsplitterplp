import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  getStandaloneRootLaunchTarget,
  resolveAppLaunchDecision,
  sanitizeLaunchDestination,
  shouldAttemptLaunchRedirect,
} from "./pwa-launch";
import { rootApplicationSource } from "./__tests__/root-source";

const manifest = JSON.parse(
  readFileSync(new URL("../../public/manifest.webmanifest", import.meta.url), "utf8"),
) as Record<string, unknown>;
const rootRouteSource = rootApplicationSource;
const appLaunchRouteSource = readFileSync(
  new URL("../routes/app-launch.tsx", import.meta.url),
  "utf8",
);
const serviceWorkerSource = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");

describe("PWA manifest contract", () => {
  it("uses the dedicated app-launch route as start_url for new installs", () => {
    expect(manifest.id).toBe("/app");
    expect(manifest.start_url).toBe("/app-launch?source=pwa");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
  });
});

describe("PWA standalone root redirect", () => {
  it("keeps a normal browser visit to root on the public landing", () => {
    expect(
      getStandaloneRootLaunchTarget({
        pathname: "/",
        isStandaloneDisplay: false,
        iosStandalone: false,
      }),
    ).toBeNull();
  });

  it.each([
    { isStandaloneDisplay: true, iosStandalone: false },
    { isStandaloneDisplay: false, iosStandalone: true },
  ])("recovers an existing installed app launched at root", (standaloneState) => {
    expect(getStandaloneRootLaunchTarget({ pathname: "/", ...standaloneState })).toBe(
      "/app-launch?source=pwa",
    );
  });

  it.each([
    "/home",
    "/history",
    "/profile",
    "/room/ABC123",
    "/sign-in",
    "/auth-callback",
    "/app-launch",
  ])("does not intercept the internal or auth deep link %s", (pathname) => {
    expect(
      getStandaloneRootLaunchTarget({
        pathname,
        isStandaloneDisplay: true,
        iosStandalone: false,
      }),
    ).toBeNull();
  });
});

describe("PWA standalone redirect", () => {
  it("waits for hydration before checking standalone mode", () => {
    expect(rootRouteSource).not.toContain('matchMedia("(display-mode: standalone)")');
    expect(rootRouteSource).not.toContain("window.navigator.standalone");
    expect(rootRouteSource).toContain("readStandaloneRootLaunchTarget");
    expect(rootRouteSource).toContain("if (!clientMounted) return;");
    expect(rootRouteSource).toContain("router.navigate({ href: target, replace: true })");
  });
});

describe("PWA app-launch route", () => {
  it("uses shared visible loading copy only after the route mounts", () => {
    expect(appLaunchRouteSource).toContain("Menyiapkan aplikasi PLP...");
    expect(appLaunchRouteSource).toContain(
      "Tunggu sebentar, Pak. Kami sedang membuka halaman yang tepat.",
    );
    expect(appLaunchRouteSource).toContain("Aplikasi masih disiapkan...");
    expect(appLaunchRouteSource).toContain("setClientMounted(true)");
    expect(appLaunchRouteSource).not.toContain("PublicLanding");
  });

  it("uses one guarded client-side replacement after hydration", () => {
    expect(appLaunchRouteSource).toContain("shouldAttemptLaunchRedirect");
    expect(appLaunchRouteSource).toContain("router.navigate({");
    expect(appLaunchRouteSource).toContain("href: launchState.to");
    expect(appLaunchRouteSource).toContain("replace: true");
    expect(appLaunchRouteSource).not.toContain("location.replace");
  });

  it("uses the Clerk-authenticated Supabase profile read for the migrated member runtime", () => {
    expect(appLaunchRouteSource).toContain("function SupabaseAppLaunch");
    expect(appLaunchRouteSource).toContain("readMemberProfile");
    expect(appLaunchRouteSource).toContain("memberRecordToStatusProfile");
    expect(rootRouteSource).toContain("isSupabaseMemberAppLaunchRoute");
    expect(rootRouteSource.indexOf("if (isSupabaseMemberAppLaunchRoute)")).toBeLessThan(
      rootRouteSource.indexOf("if (!convex)"),
    );
  });

  it("provides bounded terminal recovery without a forced reload", () => {
    expect(appLaunchRouteSource).toContain("Aplikasi belum berhasil dibuka.");
    expect(appLaunchRouteSource).toContain("Coba lagi atau buka halaman utama Pak Login Pak.");
    expect(appLaunchRouteSource).toContain("Coba Lagi");
    expect(appLaunchRouteSource).toContain("Buka Halaman Utama");
    expect(appLaunchRouteSource).not.toContain("location.reload");
  });

  it("never clears browser state or unregisters the service worker", () => {
    expect(appLaunchRouteSource).not.toContain("localStorage.clear");
    expect(appLaunchRouteSource).not.toContain("sessionStorage.clear");
    expect(appLaunchRouteSource).not.toContain("caches.delete");
    expect(appLaunchRouteSource).not.toContain("unregister()");
  });
});

describe("app-launch destination validation", () => {
  it.each([
    [undefined, "/home"],
    ["/home", "/home"],
    ["/history?tab=mine", "/history?tab=mine"],
    ["https://evil.example", "/home"],
    ["//evil.example", "/home"],
    ["javascript:alert(1)", "/home"],
    ["/app-launch", "/home"],
    ["/app-launch?source=pwa", "/home"],
    ["/sign-in", "/home"],
    ["/sign-up", "/home"],
    ["/auth-callback", "/home"],
  ])("sanitizes %s to %s", (requested, expected) => {
    expect(sanitizeLaunchDestination(requested)).toBe(expected);
  });
});

describe("app-launch lifecycle state machine", () => {
  const verifiedProfile = { memberStatus: "verified_member" };
  const base = {
    clientMounted: true,
    clerkLoaded: true,
    signedIn: true,
    userLoaded: true,
    hasUser: true,
    profile: verifiedProfile,
    requestedDestination: undefined,
    timedOut: false,
    navigationFailed: false,
  };

  // Transition table: mount -> auth -> profile -> one redirect, with timeout/failure terminal.
  it.each([
    ["server/first client tree", { clientMounted: false }, { status: "waiting_for_mount" }],
    ["Clerk unresolved", { clerkLoaded: false }, { status: "waiting_for_auth" }],
    ["auth unresolved", { signedIn: undefined }, { status: "waiting_for_auth" }],
    [
      "signed-in user unresolved",
      { userLoaded: false, hasUser: false },
      { status: "waiting_for_auth" },
    ],
    ["profile unresolved", { profile: undefined }, { status: "resolving_destination" }],
    ["profile missing", { profile: null }, { status: "redirecting", to: "/complete-profile" }],
    ["verified member", {}, { status: "redirecting", to: "/home" }],
    [
      "verified member requested route",
      { requestedDestination: "/history?tab=mine" },
      { status: "redirecting", to: "/history?tab=mine" },
    ],
    [
      "profile needs update",
      { profile: { memberStatus: "pending_review" } },
      { status: "redirecting", to: "/profile" },
    ],
    [
      "profile needs review",
      { profile: { memberStatus: "needs_review" } },
      { status: "redirecting", to: "/complete-profile" },
    ],
    ["timeout", { timedOut: true }, { status: "terminal_error" }],
    ["navigation failure", { navigationFailed: true }, { status: "terminal_error" }],
    ["member profile read failure", { profileLoadFailed: true }, { status: "terminal_error" }],
  ] as const)("resolves %s", (_name, input, expected) => {
    expect(resolveAppLaunchDecision({ ...base, ...input })).toEqual(expected);
  });

  it("redirects signed-out users after mount with a safely encoded target", () => {
    expect(
      resolveAppLaunchDecision({
        ...base,
        signedIn: false,
        requestedDestination: "/history?tab=mine&filter=won",
      }),
    ).toEqual({
      status: "redirecting",
      to: "/sign-in?redirectTo=/history%3Ftab%3Dmine%26filter%3Dwon",
    });
  });

  it("falls invalid signed-out destinations back to the canonical home target", () => {
    expect(
      resolveAppLaunchDecision({
        ...base,
        signedIn: false,
        requestedDestination: "https://evil.example",
      }),
    ).toEqual({ status: "redirecting", to: "/sign-in?redirectTo=/home" });
  });

  it("produces one visible state or one controlled redirect for every auth boolean combination", () => {
    const statuses = new Set([
      "waiting_for_mount",
      "waiting_for_auth",
      "resolving_destination",
      "redirecting",
      "terminal_error",
    ]);
    for (let bits = 0; bits < 32; bits += 1) {
      const decision = resolveAppLaunchDecision({
        ...base,
        clientMounted: Boolean(bits & 1),
        clerkLoaded: Boolean(bits & 2),
        signedIn: Boolean(bits & 4),
        userLoaded: Boolean(bits & 8),
        hasUser: Boolean(bits & 16),
      });
      expect(statuses.has(decision.status)).toBe(true);
    }
  });
});

describe("app-launch redirect guard", () => {
  it("allows one attempt and blocks repeats or destination churn", () => {
    expect(shouldAttemptLaunchRedirect(null, "/home")).toBe(true);
    expect(shouldAttemptLaunchRedirect("/home", "/home")).toBe(false);
    expect(shouldAttemptLaunchRedirect("/home", "/profile")).toBe(false);
  });

  it("recovers in a fresh lifecycle", () => {
    expect(shouldAttemptLaunchRedirect(null, "/profile")).toBe(true);
  });
});

describe("PWA service worker integrity", () => {
  it("preserves the shared service worker push handlers", () => {
    expect(serviceWorkerSource).toContain('self.addEventListener("push"');
    expect(serviceWorkerSource).toContain('self.addEventListener("notificationclick"');
    expect(serviceWorkerSource).toContain('"/manifest.webmanifest"');
  });
});
