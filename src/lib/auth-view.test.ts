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

// Auth callback state machine:
//   states: Clerk loading, signed out, Convex loading, Convex auth
//           unavailable, profile loading/null/object
//   event:  auth callback route rendered after Clerk success
//   guards: same-origin redirectTo already sanitized by captureRedirectTarget
//   side effects: route component performs hard navigation for redirect states
describe("getAuthCallbackDecision", () => {
  const signedInBase = {
    clerkLoaded: true,
    signedIn: true,
    convexLoading: false,
    convexAuthenticated: true,
    profileState: "object" as const,
    redirectTo: null,
  };

  it("keeps loading while Clerk is loading", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        clerkLoaded: false,
        signedIn: false,
        convexAuthenticated: false,
        profileState: "loading",
      }),
    ).toEqual({ state: "loading" });
  });

  it("sends signed-out users to sign-in with OAuth failure marker", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        signedIn: false,
        convexAuthenticated: false,
        profileState: "loading",
      }),
    ).toEqual({ state: "redirect", to: "/sign-in?oauth=failed" });
  });

  it("keeps loading while Convex auth is loading", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        convexLoading: true,
        convexAuthenticated: false,
        profileState: "loading",
      }),
    ).toEqual({ state: "loading" });
  });

  it("starts an automatic retry when Clerk is signed in but Convex is not authenticated", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        convexAuthenticated: false,
        convexAuthTimedOut: true,
        profileState: "loading",
      }),
    ).toEqual({ state: "convex-auth-retry" });
  });

  it("shows an error after the automatic Convex auth retry was already used", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        convexAuthenticated: false,
        convexAuthTimedOut: true,
        convexAuthRetryAvailable: false,
        profileState: "loading",
      }),
    ).toEqual({ state: "convex-auth-error" });
  });

  it("keeps waiting before the Convex auth timeout trips", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        convexAuthenticated: false,
        convexAuthTimedOut: false,
        profileState: "loading",
      }),
    ).toEqual({ state: "loading" });
  });

  it("keeps loading while the profile query is unresolved", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        profileState: "loading",
      }),
    ).toEqual({ state: "loading" });
  });

  it("sends signed-in users without a profile to onboarding", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        profileState: "null",
      }),
    ).toEqual({ state: "redirect", to: "/complete-profile" });
  });

  it("preserves a safe redirect target through onboarding", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        profileState: "null",
        redirectTo: "/room/abc",
      }),
    ).toEqual({
      state: "redirect",
      to: "/complete-profile?redirectTo=%2Froom%2Fabc",
    });
  });

  it("sends signed-in users with a profile to the member app route by default", () => {
    expect(getAuthCallbackDecision(signedInBase)).toEqual({ state: "redirect", to: "/home" });
  });

  it("does not send signed-in users with a profile to public landing even if carried as target", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        redirectTo: "/",
      }),
    ).toEqual({ state: "redirect", to: "/home" });
  });

  it("sends signed-in users with a profile to their safe redirect target", () => {
    expect(
      getAuthCallbackDecision({
        ...signedInBase,
        redirectTo: "/jadwal?tab=besok",
      }),
    ).toEqual({ state: "redirect", to: "/jadwal?tab=besok" });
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
