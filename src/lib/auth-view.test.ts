import { describe, expect, it } from "vitest";

import { isAuthPath, resolveAuthView } from "./auth-view";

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
