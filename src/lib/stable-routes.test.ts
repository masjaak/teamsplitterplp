import { describe, expect, it } from "vitest";
import { isAdminPath, isAuthPath } from "./auth-view";

// STABLE ROUTE CONTRACT — regression guard.
//
// Background: admin-dashboard work repeatedly risked the member-facing
// routes. This locks the rule that the auth helpers used by the root
// gate classify routes correctly, so a future edit that, say, makes
// isAdminPath() greedily match "/profile" (and thus bypass the Clerk
// gate / apply admin-only behaviour) fails CI here.
//
// See docs/STABLE_ROUTES.md for the human contract.

const MEMBER_ROUTES = [
  "/home",
  "/jadwal",
  "/room",
  "/room/season-8",
  "/map",
  "/history",
  "/profile",
  "/inbox",
  "/inbox/jh76abcDEF_1234567890",
  "/tournament/jh76abcDEF_1234567890",
] as const;

const ADMIN_ROUTES = [
  "/admin",
  "/admin/announcements",
  "/admin/badges",
  "/admin/community",
  "/admin/teams",
  "/admin/distribution",
  "/admin/database-member",
  "/admin/member-verification",
  "/admin/bracket/season2",
  "/admin/tournaments",
  "/admin/tournaments/new",
  "/admin/tournaments/rooms",
  "/admin/tournaments/legacy",
  "/admin/tournaments/legacy-tools",
  "/admin/tournaments/jh76abcDEF_1234567890",
] as const;

const PUBLIC_MERCH_ROUTES = ["/merch", "/merch/jersey-plp"] as const;

const AUTH_ROUTES = ["/sign-in", "/sign-up", "/sign-in/factor-one"] as const;

describe("stable route contract — member routes are NOT admin/auth", () => {
  for (const route of MEMBER_ROUTES) {
    it(`${route} must NOT be classified as an admin path`, () => {
      // If a member route were treated as admin, the Clerk gate would
      // wrongly let it bypass profile onboarding / apply admin rules.
      expect(isAdminPath(route)).toBe(false);
    });
    it(`${route} must NOT be classified as an auth page`, () => {
      // If a member route were treated as an auth page, a signed-in
      // member would get bounced to "/" in a loop.
      expect(isAuthPath(route)).toBe(false);
    });
  }
});

describe("stable route contract — admin routes ARE admin", () => {
  for (const route of ADMIN_ROUTES) {
    it(`${route} is an admin path (own AdminLoginGate, bypasses Clerk gate)`, () => {
      expect(isAdminPath(route)).toBe(true);
    });
    it(`${route} is NOT an auth page`, () => {
      expect(isAuthPath(route)).toBe(false);
    });
  }
});

describe("stable route contract — auth pages classified correctly", () => {
  for (const route of AUTH_ROUTES) {
    it(`${route} is an auth page`, () => {
      expect(isAuthPath(route)).toBe(true);
    });
    it(`${route} is NOT an admin path`, () => {
      expect(isAdminPath(route)).toBe(false);
    });
  }
});

describe("stable route contract — public merch routes are NOT admin/auth", () => {
  for (const route of PUBLIC_MERCH_ROUTES) {
    it(`${route} must NOT be classified as an admin path`, () => {
      expect(isAdminPath(route)).toBe(false);
    });
    it(`${route} must NOT be classified as an auth page`, () => {
      expect(isAuthPath(route)).toBe(false);
    });
  }
});

describe("stable route contract — deceptive prefixes don't leak", () => {
  it("/admins (plural) is NOT an admin path", () => {
    expect(isAdminPath("/admins")).toBe(false);
  });
  it("/profile-settings stays a member-ish route, not admin", () => {
    expect(isAdminPath("/profile-settings")).toBe(false);
  });
});
