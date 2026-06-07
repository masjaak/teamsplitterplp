import { ConvexError, v } from "convex/values";
import { action, mutation, query } from "./_generated/server";
import { api } from "./_generated/api";
import {
  evaluatePinAttemptRateLimit,
  PIN_RATE_LIMIT_WINDOW_MS,
} from "./pin_rate_limit";

// Convex action runtime exposes Web Crypto and process.env, but the
// `convex/tsconfig.json` doesn't pull in node/dom typings — declare
// the narrow surface we use here so typecheck stays happy without
// pulling in the entire DOM lib.
declare const crypto: { getRandomValues(buf: Uint8Array): Uint8Array };
declare const process: { env: Record<string, string | undefined> };

// ---------------------------------------------------------------------------
// Admin auth — public-facing actions for the /admin PinGate.
// ---------------------------------------------------------------------------
//
// `verifyAdminPin` is an Action (NOT a mutation) so it can read
// `process.env.ADMIN_PIN` — Convex queries / mutations don't have
// access to env vars; only actions do. The action does a constant-time
// PIN compare, then calls an internal mutation to insert the
// adminSessions row, and returns the session token to the client.
//
// `revokeAdminSession` is a regular mutation — callable when admin
// logs out OR when the client detects an expired token and wants to
// clean up.
//
// Defensive constants:
//   SESSION_TTL_MS = 12h. Long enough to cover a tournament night;
//                    short enough that a leaked token expires fast.
//   TOKEN_BYTES    = 32 (256 bits). Crypto-strong, opaque, easy to
//                    transmit as a hex string.
// ---------------------------------------------------------------------------

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h
const TOKEN_BYTES = 32;

/**
 * Constant-time string comparison. Standard library on Edge runtimes
 * (Convex actions run in V8 isolates) doesn't ship `timingSafeEqual`,
 * so we implement it manually. Both inputs MUST be strings of the
 * same length to be considered equal.
 */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Generate a cryptographically random hex token. `crypto.getRandomValues`
 * is available in Convex action runtimes (Web Crypto).
 */
function randomToken(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The /admin PinGate calls this with the user's PIN attempt. We
 * compare against the server-only `ADMIN_PIN` env var, NEVER bundled
 * to the browser. On match, we create a session row and return its
 * token + expiry so the client can stash both in sessionStorage.
 */
export const verifyAdminPin = action({
  args: {
    pin: v.string(),
    label: v.optional(v.string()),
  },
  handler: async (ctx, { pin, label }): Promise<{
    token: string;
    expiresAt: number;
  }> => {
    const expected = process.env.ADMIN_PIN;
    if (!expected || expected.length === 0) {
      throw new ConvexError(
        "ADMIN_PIN belum di-set di Convex env. Hubungi maintainer.",
      );
    }

    // Step 1 — rate limit BEFORE comparing PIN. Pulls recent attempts
    // and asks the pure helper if we should accept this attempt.
    const recent = (await ctx.runQuery(api.auth._listRecentPinAttempts, {})) as Array<{
      success: boolean;
      attemptedAt: number;
    }>;
    const decision = evaluatePinAttemptRateLimit(recent, Date.now());
    if (!decision.allowed) {
      const minutes = Math.max(1, Math.ceil(decision.retryAfterMs / 60_000));
      throw new ConvexError(
        `Terlalu banyak percobaan PIN. Coba lagi dalam ~${minutes} menit.`,
      );
    }

    const ok = constantTimeEqual(pin, expected);
    // Step 2 — log the attempt regardless of outcome. Used for the
    // next call's rate-limit decision and for ad-hoc audits.
    await ctx.runMutation(api.auth._logPinAttempt, { success: ok });

    if (!ok) {
      // Generic message — never confirm "PIN benar" or "PIN salah" with
      // different wording, so attackers can't probe length / structure.
      throw new ConvexError("PIN salah.");
    }
    const token = randomToken(TOKEN_BYTES);
    const expiresAt = Date.now() + SESSION_TTL_MS;
    await ctx.runMutation(api.auth._insertAdminSession, {
      token,
      expiresAt,
      label,
    });
    return { token, expiresAt };
  },
});

/**
 * Internal mutation — only called by `verifyAdminPin` action.
 * Underscore prefix is convention for "don't call from frontend".
 * Convex doesn't enforce that, but we're consistent.
 */
export const _insertAdminSession = mutation({
  args: {
    token: v.string(),
    expiresAt: v.number(),
    label: v.optional(v.string()),
  },
  handler: async (ctx, { token, expiresAt, label }) => {
    const now = Date.now();
    await ctx.db.insert("adminSessions", {
      token,
      expiresAt,
      createdAt: now,
      lastUsedAt: now,
      label,
    });
    return null;
  },
});

/**
 * Logout. Idempotent: missing or already-expired sessions are no-ops.
 */
export const revokeAdminSession = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const row = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

/**
 * Internal — query recent PIN attempts for the rate limiter. Bounded
 * by the rate-limit window plus a safety margin (just take the last
 * 100 entries — far more than the limiter ever needs).
 */
export const _listRecentPinAttempts = query({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - PIN_RATE_LIMIT_WINDOW_MS - 5_000;
    const rows = await ctx.db
      .query("pinAttempts")
      .withIndex("by_attemptedAt", (q) => q.gt("attemptedAt", cutoff))
      .order("desc")
      .take(100);
    return rows.map((r) => ({ success: r.success, attemptedAt: r.attemptedAt }));
  },
});

/**
 * Internal — log a single PIN attempt. Called by `verifyAdminPin`
 * after the constant-time compare, regardless of success.
 */
export const _logPinAttempt = mutation({
  args: { success: v.boolean() },
  handler: async (ctx, { success }) => {
    await ctx.db.insert("pinAttempts", {
      success,
      attemptedAt: Date.now(),
    });
    return null;
  },
});
