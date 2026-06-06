import { describe, it, expect } from "vitest";
import { isAdminSessionValid } from "./admin_auth";

// ---------------------------------------------------------------------------
// Pure helper: admin session validity check
// ---------------------------------------------------------------------------
//
// Decoupled from `ctx.db` so the policy can be unit-tested without
// faking Convex runtime. The mutation guard `requireAdmin(ctx, token)`
// loads the session row by `token` index, then defers to this function
// for the validity decision.
//
// Inputs:
//   session : { expiresAt: number } | null   — row from adminSessions
//   nowMs   : number                          — current ms epoch
//
// Output: { valid: true } | { valid: false, reason: ... }

describe("isAdminSessionValid", () => {
  it("rejects null session (no row found by token)", () => {
    const out = isAdminSessionValid({ session: null, nowMs: 1_000_000 });
    expect(out.valid).toBe(false);
    if (!out.valid) expect(out.reason).toBe("missing");
  });

  it("rejects an expired session (expiresAt strictly less than now)", () => {
    const out = isAdminSessionValid({
      session: { expiresAt: 999_999 },
      nowMs: 1_000_000,
    });
    expect(out.valid).toBe(false);
    if (!out.valid) expect(out.reason).toBe("expired");
  });

  it("rejects a session that expires exactly now (boundary — treat as expired)", () => {
    const out = isAdminSessionValid({
      session: { expiresAt: 1_000_000 },
      nowMs: 1_000_000,
    });
    expect(out.valid).toBe(false);
    if (!out.valid) expect(out.reason).toBe("expired");
  });

  it("accepts a session that expires after now", () => {
    const out = isAdminSessionValid({
      session: { expiresAt: 1_000_001 },
      nowMs: 1_000_000,
    });
    expect(out.valid).toBe(true);
  });

  it("rejects a session with non-finite / NaN expiresAt (corrupt row)", () => {
    expect(
      isAdminSessionValid({
        session: { expiresAt: NaN },
        nowMs: 1_000_000,
      }).valid,
    ).toBe(false);
    expect(
      isAdminSessionValid({
        session: { expiresAt: Number.POSITIVE_INFINITY },
        nowMs: 1_000_000,
      }).valid,
    ).toBe(false);
  });

  it("rejects when nowMs is non-finite (defensive — caller bug)", () => {
    const out = isAdminSessionValid({
      session: { expiresAt: 1_000_001 },
      nowMs: NaN,
    });
    expect(out.valid).toBe(false);
  });
});
