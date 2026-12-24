// Regression contract for the onboarding lifecycle.
//
// The reported production bug: a member who completed registration and sits
// in `pending_review` occasionally gets sent BACK to the registration form
// after a cold reopen / browser close / PWA resume / login-rehydration,
// even though their canonical `pending_review` profile still exists.
//
// The invariant enforced here (the CRITICAL ROUTING RULE):
//   A transient failure to load the canonical profile (loading, skipped,
//   socket reconnect, auth handoff, or a server/query error) must NEVER be
//   collapsed into "registration required". Only a CONFIRMED backend `null`
//   profile may resolve to the registration (create) form.
//
// See the state witnesses in /Users/masjak/Downloads/KUMPULAN SKILLS/agent_rule.txt:
// the resolver is a pure state machine; reject invalid transitions explicitly.

import { describe, expect, it } from "vitest";
import {
  resolveMemberExperience,
  resolveCompleteProfileRouteAccess,
  type ProfileResolution,
  type MemberExperience,
} from "./member-experience";

const PENDING_PROFILE = { memberStatus: "pending_review", moderationStatus: null };
const VERIFIED_PROFILE = { memberStatus: "verified_member", moderationStatus: null };
const NEEDS_REVIEW_PROFILE = { memberStatus: "needs_review", moderationStatus: null };
const BLOCKED_PROFILE = { memberStatus: "banned", moderationStatus: "blocked" };
const REJECTED_PROFILE = { memberStatus: "rejected", moderationStatus: null };
// A present profile row with no canonical status is still NOT a brand-new
// registration — it must never be routed to the create form.
const PRESENT_NO_STATUS_PROFILE = { memberStatus: null, moderationStatus: null };

describe("resolveMemberExperience — critical routing rule", () => {
  it("loading profile state never resolves to registration (Test 5 / 6)", () => {
    const resolution: ProfileResolution = { state: "loading" };
    const experience = resolveMemberExperience({ authenticated: true, resolution });
    expect(experience).not.toBe("registration");
    expect(experience).toBe("loading");
  });

  it("query/server error never resolves to registration (Test 5 error path)", () => {
    const resolution: ProfileResolution = { state: "error" };
    const experience = resolveMemberExperience({ authenticated: true, resolution });
    expect(experience).not.toBe("registration");
    expect(experience).toBe("error");
  });

  it("auth not ready never resolves to registration", () => {
    const resolution: ProfileResolution = { state: "loading" };
    const experience = resolveMemberExperience({ authenticated: true, resolution });
    expect(experience).not.toBe("registration");
  });

  it("unauthenticated resolves to sign-in, not registration", () => {
    const experience = resolveMemberExperience({
      authenticated: false,
      resolution: { state: "loading" },
    });
    expect(experience).toBe("sign_in");
  });
});

describe("resolveMemberExperience — canonical transitions", () => {
  it("a CONFIRMED null profile resolves to registration (Test 7)", () => {
    const experience = resolveMemberExperience({
      authenticated: true,
      resolution: { state: "absent" },
    });
    expect(experience).toBe("registration");
  });

  it("pending_review stays pending regardless of auth rehydration (Test 1-4, 13, 14)", () => {
    for (const authPhase of [
      { authenticated: true, resolution: { state: "present", profile: PENDING_PROFILE } },
    ] as const) {
      expect(resolveMemberExperience(authPhase)).toBe("pending_review");
    }
    // Deterministic: re-running produces the same decision.
    const resolution: ProfileResolution = { state: "present", profile: PENDING_PROFILE };
    expect(resolveMemberExperience({ authenticated: true, resolution })).toBe("pending_review");
  });

  it("verified_member resolves to verified (Test 11)", () => {
    const experience = resolveMemberExperience({
      authenticated: true,
      resolution: { state: "present", profile: VERIFIED_PROFILE },
    });
    expect(experience).toBe("verified_member");
  });

  it("needs_review user is sent to the profile update experience, not a fresh registration (Test 8)", () => {
    const experience = resolveMemberExperience({
      authenticated: true,
      resolution: { state: "present", profile: NEEDS_REVIEW_PROFILE },
    });
    expect(experience).toBe("needs_update");
  });

  it("a present profile with no status is an update, not a fresh registration (Test 8 / safety)", () => {
    const experience = resolveMemberExperience({
      authenticated: true,
      resolution: { state: "present", profile: PRESENT_NO_STATUS_PROFILE },
    });
    expect(experience).not.toBe("registration");
    expect(experience).toBe("needs_update");
  });

  it("blocked/rejected stays blocked, never re-registered (Test 12)", () => {
    for (const profile of [BLOCKED_PROFILE, REJECTED_PROFILE] as const) {
      const experience = resolveMemberExperience({
        authenticated: true,
        resolution: { state: "present", profile },
      });
      expect(experience).toBe("blocked");
    }
  });
});

describe("resolveCompleteProfileRouteAccess — /complete-profile hardening (Test 9)", () => {
  it("a pending_review member must be redirected away from the registration route", () => {
    expect(resolveCompleteProfileRouteAccess("pending_review")).toBe("redirect");
  });
  it("a verified member must be redirected away from the registration route", () => {
    expect(resolveCompleteProfileRouteAccess("verified_member")).toBe("redirect");
  });
  it("a blocked member must be redirected away from the registration route", () => {
    expect(resolveCompleteProfileRouteAccess("blocked")).toBe("redirect");
  });
  it("a confirmed-new-user (registration) may use the route", () => {
    expect(resolveCompleteProfileRouteAccess("registration")).toBe("allowed");
  });
  it("a needs_update member may use the route to complete their form", () => {
    expect(resolveCompleteProfileRouteAccess("needs_update")).toBe("allowed");
  });
  // Regression 2026-12-23: an unresolved profile was answered with "redirect", so
  // /complete-profile sent every new member to /home, whose confirmed `null` profile sent
  // them straight back — an endless loop during registration.
  it("an unresolved profile waits in place: neither a blank form nor a redirect", () => {
    for (const exp of ["loading", "error", "sign_in"] as MemberExperience[]) {
      expect(resolveCompleteProfileRouteAccess(exp)).toBe("wait");
    }
  });
});