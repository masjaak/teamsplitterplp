import { describe, expect, it } from "vitest";

import {
  buildOnboardingPath,
  captureRedirectTarget,
  isAuthPath,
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
