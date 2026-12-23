import { describe, expect, it } from "vitest";

import {
  buildAuthCallbackPath,
  buildOnboardingPath,
  DEFAULT_AUTHENTICATED_APP_ROUTE,
  captureRedirectTarget,
  getAuthCallbackDecision,
  getClerkAuthPathProps,
  getAuthRedirectUrls,
  isAuthCallbackPath,
  isAdminPath,
  isAppLaunchPath,
  isAuthPath,
  isPublicMarketingPath,
  needsMemberSession,
  isConvexFreeRoute,
  sanitizeAuthDestination,
  resolveAuthenticatedAppRedirect,
  resolveAuthView,
} from "./auth-view";

// State machine for the signed-out visitor's auth card:
//   states: "sign-up" | "sign-in"
//   event:  navigate(pathname)
//   rule:   PLP defaults to SIGN-UP first (bapak-bapak onboarding).
//           Only the explicit /sign-in path flips to the sign-in card.
describe("resolveAuthView", () => {
  it("defaults a fresh visitor at / to sign-up (not sign-in)", () => {
    expect(resolveAuthView("/")).toBe("sign-up");
  });

  it("keeps /sign-up on sign-up", () => {
    expect(resolveAuthView("/sign-up")).toBe("sign-up");
    expect(resolveAuthView("/sign-up/sso-callback")).toBe("sign-up");
  });

  it("shows sign-in only on the explicit /sign-in path", () => {
    expect(resolveAuthView("/sign-in")).toBe("sign-in");
    expect(resolveAuthView("/sign-in/factor-one")).toBe("sign-in");
  });

  it("defaults protected routes (signed-out) to sign-up", () => {
    expect(resolveAuthView("/home")).toBe("sign-up");
    expect(resolveAuthView("/jadwal")).toBe("sign-up");
    expect(resolveAuthView("/room/abc")).toBe("sign-up");
    expect(resolveAuthView("/profile")).toBe("sign-up");
  });
});

// Clerk auth-card path state machine:
//   states: "sign-up" | "sign-in"
//   event:  renderAuthCard(current pathname)
//   rule:   nested OAuth callback URLs select the correct card, but Clerk's
//           `path` prop must stay at the fixed auth base route.
describe("getClerkAuthPathProps", () => {
  it("keeps SignUp path fixed for the base sign-up page", () => {
    expect(getClerkAuthPathProps("/sign-up")).toEqual({
      authView: "sign-up",
      routing: "path",
      path: "/sign-up",
    });
  });

  it("keeps SignUp path fixed for Clerk's SSO callback page", () => {
    expect(getClerkAuthPathProps("/sign-up/sso-callback")).toEqual({
      authView: "sign-up",
      routing: "path",
      path: "/sign-up",
    });
  });

  it("does not reuse a duplicated SignUp callback path", () => {
    expect(getClerkAuthPathProps("/sign-up/sso-callback/sso-callback")).toEqual({
      authView: "sign-up",
      routing: "path",
      path: "/sign-up",
    });
  });

  it("keeps SignIn path fixed for Clerk's SSO callback page", () => {
    expect(getClerkAuthPathProps("/sign-in/sso-callback")).toEqual({
      authView: "sign-in",
      routing: "path",
      path: "/sign-in",
    });
  });
});

describe("isAuthPath", () => {
  it("is true for the dedicated auth pages", () => {
    expect(isAuthPath("/sign-up")).toBe(true);
    expect(isAuthPath("/sign-up/sso-callback")).toBe(true);
    expect(isAuthPath("/sign-in")).toBe(true);
    expect(isAuthPath("/sign-in/factor-one")).toBe(true);
  });

  it("is false for app/home/protected routes", () => {
    expect(isAuthPath("/")).toBe(false);
    expect(isAuthPath("/jadwal")).toBe(false);
    expect(isAuthPath("/complete-profile")).toBe(false);
  });
});

describe("isAuthCallbackPath", () => {
  it("is true for the dedicated post-auth callback path", () => {
    expect(isAuthCallbackPath("/auth-callback")).toBe(true);
    expect(isAuthCallbackPath("/auth-callback/extra")).toBe(true);
  });

  it("is false for sign-in/sign-up and app routes", () => {
    expect(isAuthCallbackPath("/sign-in")).toBe(false);
    expect(isAuthCallbackPath("/sign-up")).toBe(false);
    expect(isAuthCallbackPath("/")).toBe(false);
  });
});

// Redirect preservation: a signed-out visitor who lands on a protected
// page should return there after sign-up/sign-in + onboarding.
describe("captureRedirectTarget", () => {
  it("returns null for home / auth / onboarding (no capture needed)", () => {
    expect(captureRedirectTarget("/", "")).toBeNull();
    expect(captureRedirectTarget("/sign-up", "")).toBeNull();
    expect(captureRedirectTarget("/sign-in", "")).toBeNull();
    expect(captureRedirectTarget("/complete-profile", "")).toBeNull();
    expect(captureRedirectTarget("/auth-callback", "")).toBeNull();
  });

  it("captures a real protected page (with its query)", () => {
    expect(captureRedirectTarget("/home", "")).toBe("/home");
    expect(captureRedirectTarget("/jadwal", "")).toBe("/jadwal");
    expect(captureRedirectTarget("/profile", "")).toBe("/profile");
    expect(captureRedirectTarget("/jadwal", "?tab=besok")).toBe("/jadwal?tab=besok");
  });

  it("prefers an explicit ?redirectTo= (carried by auth-page links)", () => {
    expect(captureRedirectTarget("/sign-up", "?redirectTo=/jadwal")).toBe("/jadwal");
    expect(captureRedirectTarget("/", "?redirectTo=/history")).toBe("/history");
  });

  it("rejects unsafe redirect targets (open-redirect guard)", () => {
    expect(captureRedirectTarget("/sign-up", "?redirectTo=//evil.com")).toBeNull();
    expect(captureRedirectTarget("/jadwal", "?redirectTo=https://evil.com")).toBeNull();
  });

  it("rejects malformed encoded and lifecycle-loop targets", () => {
    expect(captureRedirectTarget("/sign-in", "?redirectTo=%E0%A4%A")).toBeNull();
    expect(captureRedirectTarget("/sign-in", "?redirectTo=%2Fauth-callback")).toBeNull();
    expect(
      captureRedirectTarget("/sign-in", "?redirectTo=%2Fapp-launch%3Fsource%3Dpwa"),
    ).toBeNull();
  });
});

describe("sanitizeAuthDestination", () => {
  it.each([
    ["/home", "/home"],
    ["/history?tab=mine#latest", "/history?tab=mine#latest"],
    ["https://evil.example", null],
    ["//evil.example", null],
    ["javascript:alert(1)", null],
    ["/auth-callback", null],
    ["/auth-callback/again", null],
    ["/sign-in", null],
    ["/sign-up", null],
    ["/app-launch", null],
    ["/complete-profile", null],
    ["/home\\evil", null],
  ])("sanitizes %s to %s", (requested, expected) => {
    expect(sanitizeAuthDestination(requested)).toBe(expected);
  });
});

describe("buildOnboardingPath", () => {
  it("is bare onboarding when there is nothing to return to", () => {
    expect(buildOnboardingPath(null)).toBe("/complete-profile");
  });

  it("carries the redirect target encoded", () => {
    expect(buildOnboardingPath("/jadwal")).toBe("/complete-profile?redirectTo=%2Fjadwal");
    expect(buildOnboardingPath("/jadwal?tab=besok")).toBe(
      "/complete-profile?redirectTo=%2Fjadwal%3Ftab%3Dbesok",
    );
  });
});

describe("buildAuthCallbackPath", () => {
  it("is bare callback when there is nothing to return to", () => {
    expect(buildAuthCallbackPath(null)).toBe("/auth-callback");
  });

  it("carries the redirect target encoded", () => {
    expect(buildAuthCallbackPath("/room/abc")).toBe("/auth-callback?redirectTo=%2Froom%2Fabc");
  });
});

describe("resolveAuthenticatedAppRedirect", () => {
  it("defaults authenticated success to the member app route, not public landing", () => {
    expect(DEFAULT_AUTHENTICATED_APP_ROUTE).toBe("/home");
    expect(resolveAuthenticatedAppRedirect(null)).toBe("/home");
    expect(resolveAuthenticatedAppRedirect("/")).toBe("/home");
  });

  it("preserves a real internal app target", () => {
    expect(resolveAuthenticatedAppRedirect("/jadwal?tab=besok")).toBe("/jadwal?tab=besok");
  });
});

// Clerk fallback redirect state machine:
//   states: "sign-in" | "sign-up"
//   event:  auth_complete
//   guards: optional same-origin redirect target
//   side effects: Clerk may navigate to the neutral app URL; the signed-in
//                 profile gate then decides /complete-profile vs app.
//
// OAuth providers need Clerk to own the callback flow. Do not force the
// callback redirect; keep only a fallback destination for completed auth.
describe("getAuthRedirectUrls", () => {
  it("sends sign-in success to the neutral callback when there is no return target", () => {
    expect(getAuthRedirectUrls(null).signIn).toEqual({
      fallbackRedirectUrl: "/auth-callback",
    });
  });

  it("sends sign-in success to callback with the captured protected route", () => {
    expect(getAuthRedirectUrls("/jadwal?tab=besok").signIn).toEqual({
      fallbackRedirectUrl: "/auth-callback?redirectTo=%2Fjadwal%3Ftab%3Dbesok",
    });
  });

  it("sends sign-up success to the neutral callback by default", () => {
    expect(getAuthRedirectUrls(null).signUp).toEqual({
      fallbackRedirectUrl: "/auth-callback",
    });
  });

  it("sends sign-up success to callback with the captured route", () => {
    expect(getAuthRedirectUrls("/jadwal").signUp).toEqual({
      fallbackRedirectUrl: "/auth-callback?redirectTo=%2Fjadwal",
    });
  });
});

// Auth callback transition table:
// waiting_for_mount -> waiting_for_clerk -> waiting_for_convex
// -> loading_profile_state -> onboarding_required | redirecting
// waiting_for_convex --timeout--> retry_available --retry+timeout--> terminal_error
// any mounted state --provider/navigation/profile failure--> terminal_error
// Side effects are isolated in the route: one guarded router replacement or one retry action.
describe("getAuthCallbackDecision", () => {
  const signedInBase = {
    clientMounted: true,
    clerkLoaded: true,
    signedIn: true,
    convexLoading: false,
    convexAuthenticated: true,
    syncTimedOut: false,
    retryCount: 0 as 0 | 1,
    providerFailed: false,
    navigationFailed: false,
    profileState: "object" as const,
    redirectTo: null,
  };

  it.each([
    ["first render", { clientMounted: false }, { state: "waiting_for_mount" }],
    [
      "Clerk unresolved",
      { clerkLoaded: false, signedIn: undefined },
      { state: "waiting_for_clerk" },
    ],
    [
      "Convex initializing",
      { convexLoading: true, convexAuthenticated: false },
      { state: "waiting_for_convex" },
    ],
    [
      "Convex unsynchronized before timeout",
      { convexAuthenticated: false },
      { state: "waiting_for_convex" },
    ],
    ["profile unresolved", { profileState: "loading" }, { state: "loading_profile_state" }],
  ] as const)("returns one explicit visible state for %s", (_name, input, expected) => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        ...input,
      }),
    ).toEqual(expected);
  });

  it("sends signed-out users to sign-in with OAuth failure marker", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        signedIn: false,
        convexAuthenticated: false,
        profileState: "loading",
      }),
    ).toEqual({ state: "redirecting", to: "/sign-in?oauth=failed" });
  });

  it("offers one explicit retry after the Convex synchronization timeout", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        convexAuthenticated: false,
        syncTimedOut: true,
        profileState: "loading",
      }),
    ).toEqual({ state: "retry_available" });
  });

  it("shows a terminal error after the one retry was used", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        convexAuthenticated: false,
        syncTimedOut: true,
        retryCount: 1,
        profileState: "loading",
      }),
    ).toEqual({ state: "terminal_error", reason: "sync_timeout" });
  });

  it("surfaces provider, profile, and navigation failures", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        providerFailed: true,
      }),
    ).toEqual({ state: "terminal_error", reason: "provider_failure" });
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        profileState: "error",
      }),
    ).toEqual({ state: "terminal_error", reason: "profile_failure" });
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        navigationFailed: true,
      }),
    ).toEqual({ state: "terminal_error", reason: "navigation_failure" });
  });

  it("sends signed-in users without a profile to onboarding", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        profileState: "null",
      }),
    ).toEqual({ state: "onboarding_required", to: "/complete-profile" });
  });

  it("preserves a safe redirect target through onboarding", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        profileState: "null",
        redirectTo: "/room/abc",
      }),
    ).toEqual({
      state: "onboarding_required",
      to: "/complete-profile?redirectTo=%2Froom%2Fabc",
    });
  });

  it("sends signed-in users with a profile to the member app route by default", () => {
    expect(getAuthCallbackDecision(signedInBase)).toEqual({ state: "redirecting", to: "/home" });
  });

  it("does not send signed-in users with a profile to public landing even if carried as target", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        redirectTo: "/",
      }),
    ).toEqual({ state: "redirecting", to: "/home" });
  });

  it("sends signed-in users with a profile to their safe redirect target", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        redirectTo: "/jadwal?tab=besok",
      }),
    ).toEqual({ state: "redirecting", to: "/jadwal?tab=besok" });
  });

  it("falls unsafe late-bound destinations back to home", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        redirectTo: "/auth-callback",
      }),
    ).toEqual({ state: "redirecting", to: "/home" });
  });

  it("returns no silent or invalid state for every boolean combination", () => {
    const states = new Set([
      "waiting_for_mount",
      "waiting_for_clerk",
      "waiting_for_convex",
      "loading_profile_state",
      "onboarding_required",
      "redirecting",
      "retry_available",
      "terminal_error",
    ]);
    for (let bits = 0; bits < 256; bits += 1) {
      const result = getAuthCallbackDecision({
        ...signedInBase,
        clientMounted: Boolean(bits & 1),
        clerkLoaded: Boolean(bits & 2),
        signedIn: bits & 4 ? true : bits & 8 ? false : undefined,
        convexLoading: Boolean(bits & 16),
        convexAuthenticated: Boolean(bits & 32),
        syncTimedOut: Boolean(bits & 64),
        retryCount: bits & 128 ? 1 : 0,
      });
      expect(states.has(result.state)).toBe(true);
    }
  });
});

// Admin auth bypass: /admin/* runs its own AdminLoginGate (server-side
// adminToken). The Clerk-based gate in __root.tsx must let admin paths
// pass through without forcing Clerk sign-in or member onboarding.
//
// Regression guard for the staging auth bug — both bugs at the same
// commit:
//   1. Signed-out admin couldn't reach AdminLoginGate (was shown the
//      Clerk SignIn/SignUp card instead of the admin auth page).
//   2. Signed-in admin without member profile got force-bounced to
//      /complete-profile, blocking access to admin tools.
describe("isAdminPath", () => {
  it("is true for /admin (the dashboard root)", () => {
    expect(isAdminPath("/admin")).toBe(true);
  });

  it("is true for every admin sub-route", () => {
    expect(isAdminPath("/admin/admins")).toBe(true);
    expect(isAdminPath("/admin/announcements")).toBe(true);
    expect(isAdminPath("/admin/badges")).toBe(true);
    expect(isAdminPath("/admin/community")).toBe(true);
    expect(isAdminPath("/admin/distribution")).toBe(true);
    expect(isAdminPath("/admin/teams")).toBe(true);
    expect(isAdminPath("/admin/bracket/pakloginpakseason2")).toBe(true);
  });

  it("tolerates a trailing slash (defensive)", () => {
    expect(isAdminPath("/admin/")).toBe(true);
  });

  it("is false for non-admin app routes", () => {
    expect(isAdminPath("/")).toBe(false);
    expect(isAdminPath("/jadwal")).toBe(false);
    expect(isAdminPath("/profile")).toBe(false);
    expect(isAdminPath("/room/season2")).toBe(false);
    expect(isAdminPath("/complete-profile")).toBe(false);
  });

  it("does NOT match deceptively-similar prefixes", () => {
    // `/admins` (plural without slash) is not an admin route — must
    // not match. Same for `/administer`, etc. Prevents a careless
    // future route name from accidentally piercing the gate.
    expect(isAdminPath("/admins")).toBe(false);
    expect(isAdminPath("/administer")).toBe(false);
    expect(isAdminPath("/admin-page")).toBe(false);
  });
});

describe("isAppLaunchPath", () => {
  it("is true for the dedicated PWA boot route", () => {
    expect(isAppLaunchPath("/app-launch")).toBe(true);
    expect(isAppLaunchPath("/app-launch?source=pwa")).toBe(true);
  });

  it("is false for landing, auth, and internal app routes", () => {
    expect(isAppLaunchPath("/")).toBe(false);
    expect(isAppLaunchPath("/home")).toBe(false);
    expect(isAppLaunchPath("/sign-in")).toBe(false);
    expect(isAppLaunchPath("/profile")).toBe(false);
  });
});

describe("needsMemberSession", () => {
  // Regression 2026-12-23: both pages call useConvexAuth(), which throws under the plain provider.
  it("covers the merch pages that read the member session, and nothing else public", () => {
    expect(needsMemberSession("/merch/checkout")).toBe(true);
    expect(needsMemberSession("/merch/order-success/PLP-1")).toBe(true);
    for (const path of ["/merch", "/merch/kaos", "/about", "/", "/turnamen"])
      expect(needsMemberSession(path)).toBe(false);
  });
});

describe("isPublicMarketingPath", () => {
  it("treats the public landing + marketing/public-safe routes as public", () => {
    expect(isPublicMarketingPath("/")).toBe(true);
    expect(isPublicMarketingPath("/about")).toBe(true);
    expect(isPublicMarketingPath("/upcoming-event")).toBe(true);
    expect(isPublicMarketingPath("/faq")).toBe(true);
    expect(isPublicMarketingPath("/turnamen")).toBe(true);
    expect(isPublicMarketingPath("/turnamen/season-1")).toBe(true);
    expect(isPublicMarketingPath("/distribution-map")).toBe(true);
    expect(isPublicMarketingPath("/team/room123/team-a")).toBe(true);
    expect(isPublicMarketingPath("/merch")).toBe(true);
    expect(isPublicMarketingPath("/merch/jersey-plp")).toBe(true);
  });

  it("does NOT treat app/admin/member routes as public", () => {
    expect(isPublicMarketingPath("/admin")).toBe(false);
    expect(isPublicMarketingPath("/home")).toBe(false);
    expect(isPublicMarketingPath("/jadwal")).toBe(false);
    expect(isPublicMarketingPath("/map")).toBe(false);
    expect(isPublicMarketingPath("/history")).toBe(false);
    expect(isPublicMarketingPath("/members")).toBe(false);
    expect(isPublicMarketingPath("/profile")).toBe(false);
    // deceptive prefixes must not pierce
    expect(isPublicMarketingPath("/aboutus-admin")).toBe(false);
    expect(isPublicMarketingPath("/mapadmin")).toBe(false);
  });
});

describe("isConvexFreeRoute", () => {
  it("identifies static public and offline-shell routes without data reads", () => {
    expect(isConvexFreeRoute("/faq")).toBe(true);
    expect(isConvexFreeRoute("/upcoming-event")).toBe(true);
    expect(isConvexFreeRoute("/spa-shell")).toBe(true);
    // Served by sanitized Supabase public RPCs.
    expect(isConvexFreeRoute("/about")).toBe(true);
    expect(isConvexFreeRoute("/turnamen")).toBe(true);
    for (const path of ["/", "/distribution-map", "/merch", "/faq/nested", "/turnamen/x"]) {
      expect(isConvexFreeRoute(path)).toBe(false);
    }
  });
});

describe("signed-out protected routes", () => {
  it("send visitors to the real sign-up page, keeping where they wanted to go", async () => {
    const { getSignedOutAuthHref, captureRedirectTarget } = await import("./auth-view");
    expect(getSignedOutAuthHref("/home", "/home")).toBe("/sign-up?redirectTo=%2Fhome");
    expect(getSignedOutAuthHref("/complete-profile", null)).toBe("/sign-up");
    expect(getSignedOutAuthHref("/sign-up", null)).toBeNull();
    expect(getSignedOutAuthHref("/sign-in", null)).toBeNull();
    // The destination round-trips through the existing redirectTo contract.
    expect(captureRedirectTarget("/sign-up", "?redirectTo=%2Fhome")).toBe("/home");
  });
});
