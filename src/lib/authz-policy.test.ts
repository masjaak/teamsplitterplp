// TDD for the central identity-trust decision used by convex/authz.ts.
//
// Background: this project has NO server-side Clerk JWT in Convex yet
// (no auth.config.ts; client uses plain ConvexProvider). So today the
// server identity is always null and we fall back to the client-supplied
// clerkUserId, CLEARLY marked as legacy/unverified. The day Clerk↔Convex
// JWT is wired, getServerClerkUserId() starts returning a real subject
// and every call site that routes through this decision upgrades to
// server-verified identity automatically — including rejecting a client
// that tries to act as another user (mismatch).

import { describe, it, expect } from "vitest";
import { resolveIdentityDecision } from "./authz-policy";

describe("resolveIdentityDecision", () => {
  it("prefers server identity when present (server is the source of truth)", () => {
    expect(resolveIdentityDecision("user_server", undefined)).toEqual({
      ok: true,
      clerkUserId: "user_server",
      source: "server",
    });
  });

  it("accepts when server identity matches the client-supplied id", () => {
    expect(resolveIdentityDecision("user_1", "user_1")).toEqual({
      ok: true,
      clerkUserId: "user_1",
      source: "server",
    });
  });

  it("REJECTS when client tries to act as a different user than the server identity", () => {
    expect(resolveIdentityDecision("user_real", "user_attacker")).toEqual({
      ok: false,
      reason: "mismatch",
    });
  });

  it("falls back to the client id (legacy, unverified) when no server identity", () => {
    expect(resolveIdentityDecision(null, "user_client")).toEqual({
      ok: true,
      clerkUserId: "user_client",
      source: "legacy_client",
    });
  });

  it("rejects when neither server nor client identity is available", () => {
    expect(resolveIdentityDecision(null, undefined)).toEqual({ ok: false, reason: "missing" });
    expect(resolveIdentityDecision(null, "")).toEqual({ ok: false, reason: "missing" });
    expect(resolveIdentityDecision(null, "   ")).toEqual({ ok: false, reason: "missing" });
  });

  it("trims a client id and ignores a blank client id when server is present", () => {
    expect(resolveIdentityDecision("user_1", "  user_1  ")).toEqual({
      ok: true,
      clerkUserId: "user_1",
      source: "server",
    });
    expect(resolveIdentityDecision("user_1", "")).toEqual({
      ok: true,
      clerkUserId: "user_1",
      source: "server",
    });
  });
});
