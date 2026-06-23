import { describe, expect, it } from "vitest";

import {
  buildOnboardingPath,
  captureRedirectTarget,
  getAuthRedirectUrls,
  isAdminPath,
  isAuthPath,
  isPublicMarketingPath,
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
    expect(resolveAuthView("/jadwal")).toBe("sign-up");
    expect(resolveAuthView("/room/abc")).toBe("sign-up");
    expect(resolveAuthView("/profile")).toBe("sign-up");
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

// Redirect preservation: a signed-out visitor who lands on a protected
// page should return there after sign-up/sign-in + onboarding.
describe("captureRedirectTarget", () => {
  it("returns null for home / auth / onboarding (no capture needed)", () => {
    expect(captureRedirectTarget("/", "")).toBeNull();
    expect(captureRedirectTarget("/sign-up", "")).toBeNull();
    expect(captureRedirectTarget("/sign-in", "")).toBeNull();
    expect(captureRedirectTarget("/complete-profile", "")).toBeNull();
  });

  it("captures a real protected page (with its query)", () => {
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

// Clerk redirect state machine:
//   states: "sign-in" | "sign-up"
//   event:  auth_complete
//   guards: optional same-origin redirect target
//   side effects: Clerk navigates to the neutral app URL; the signed-in
//                 profile gate then decides /complete-profile vs app.
//
// Force and fallback intentionally match. OAuth callback URLs can carry
// provider/search params; forcing a neutral app destination prevents
// Clerk from preserving an auth-page URL while still letting the app
// classify existing-profile vs missing-profile after the session loads.
describe("getAuthRedirectUrls", () => {
  it("sends sign-in success to home when there is no protected return target", () => {
    expect(getAuthRedirectUrls(null).signIn).toEqual({
      fallbackRedirectUrl: "/",
      forceRedirectUrl: "/",
    });
  });

  it("sends sign-in success back to the captured protected route", () => {
    expect(getAuthRedirectUrls("/jadwal?tab=besok").signIn).toEqual({
      fallbackRedirectUrl: "/jadwal?tab=besok",
      forceRedirectUrl: "/jadwal?tab=besok",
    });
  });

  it("sends sign-up success to home by default so the profile gate can classify it", () => {
    expect(getAuthRedirectUrls(null).signUp).toEqual({
      fallbackRedirectUrl: "/",
      forceRedirectUrl: "/",
    });
  });

  it("sends sign-up success back to the captured route before profile gating", () => {
    expect(getAuthRedirectUrls("/jadwal").signUp).toEqual({
      fallbackRedirectUrl: "/jadwal",
      forceRedirectUrl: "/jadwal",
    });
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

describe("isPublicMarketingPath", () => {
  it("treats the public landing + marketing/public-safe routes as public", () => {
    expect(isPublicMarketingPath("/")).toBe(true);
    expect(isPublicMarketingPath("/about")).toBe(true);
    expect(isPublicMarketingPath("/faq")).toBe(true);
    expect(isPublicMarketingPath("/map")).toBe(true);
    expect(isPublicMarketingPath("/turnamen")).toBe(true);
    expect(isPublicMarketingPath("/turnamen/season-1")).toBe(true);
  });

  it("does NOT treat app/admin/member routes as public", () => {
    expect(isPublicMarketingPath("/admin")).toBe(false);
    expect(isPublicMarketingPath("/members")).toBe(false);
    expect(isPublicMarketingPath("/profile")).toBe(false);
    expect(isPublicMarketingPath("/jadwal")).toBe(false);
    expect(isPublicMarketingPath("/history")).toBe(false);
    // deceptive prefixes must not pierce
    expect(isPublicMarketingPath("/aboutus-admin")).toBe(false);
    expect(isPublicMarketingPath("/mapadmin")).toBe(false);
  });
});
