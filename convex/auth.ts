import { ConvexError, v } from "convex/values";
import { action, mutation, query } from "./_generated/server";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import {
  evaluatePinAttemptRateLimit,
  PIN_RATE_LIMIT_WINDOW_MS,
} from "./pin_rate_limit";

// Convex action runtime exposes Web Crypto and process.env, but the
// `convex/tsconfig.json` doesn't pull in node/dom typings — declare
// the narrow surface we use here so typecheck stays happy without
// pulling in the entire DOM lib.
declare const crypto: {
  getRandomValues(buf: Uint8Array): Uint8Array;
  subtle: {
    importKey(
      format: string,
      keyData: Uint8Array,
      algorithm: { name: string },
      extractable: boolean,
      usages: string[],
    ): Promise<unknown>;
    deriveBits(
      algorithm: { name: string; salt: Uint8Array; iterations: number; hash: string },
      key: unknown,
      length: number,
    ): Promise<ArrayBuffer>;
  };
};
declare const process: { env: Record<string, string | undefined> };
declare class TextEncoder {
  encode(input: string): Uint8Array;
}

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
    adminId: v.optional(v.id("admins")),
  },
  handler: async (ctx, { token, expiresAt, label, adminId }) => {
    const now = Date.now();
    await ctx.db.insert("adminSessions", {
      token,
      expiresAt,
      createdAt: now,
      lastUsedAt: now,
      label,
      adminId,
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


// ---------------------------------------------------------------------------
// Admin ACCOUNTS — username + self-chosen password (PBKDF2-SHA256).
//
// Registration is gated by the master ADMIN_PIN so only the organizer can
// mint accounts (no open signup). Login verifies the password and mints the
// same `adminSessions` token the PIN flow uses, so every downstream
// `requireAdmin` keeps working unchanged.
// ---------------------------------------------------------------------------

const PBKDF2_ITERATIONS = 100_000;

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function pbkdf2Hex(password: string, saltHex: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: hexToBytes(saltHex), iterations, hash: "SHA-256" },
    key,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

function normUsername(u: string): string {
  return u.trim().toLowerCase();
}

/**
 * Register a new admin account. Gated by the master ADMIN_PIN (setupKey),
 * so random visitors can't grant themselves admin. Username is normalized
 * (trim + lowercase) and must be unique.
 */
export const registerAdmin = action({
  args: {
    setupKey: v.string(),
    username: v.string(),
    password: v.string(),
    label: v.optional(v.string()),
  },
  handler: async (ctx, { setupKey, username, password, label }): Promise<{ username: string }> => {
    const expected = process.env.ADMIN_PIN;
    if (!expected || expected.length === 0) {
      throw new ConvexError("ADMIN_PIN belum di-set di Convex env.");
    }
    if (!constantTimeEqual(setupKey, expected)) {
      throw new ConvexError("Setup key (PIN master) salah.");
    }
    const u = normUsername(username);
    if (u.length < 3) throw new ConvexError("Username minimal 3 karakter.");
    if (password.length < 8) throw new ConvexError("Password minimal 8 karakter.");

    const existing = (await ctx.runQuery(api.auth._getAdminByUsername, {
      username: u,
    })) as { _id: unknown } | null;
    if (existing) throw new ConvexError("Username sudah dipakai.");

    const salt = randomToken(16);
    const passwordHash = await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
    await ctx.runMutation(api.auth._insertAdmin, {
      username: u,
      passwordHash,
      salt,
      iterations: PBKDF2_ITERATIONS,
      label: (label ?? "").trim() || u,
    });
    return { username: u };
  },
});

/**
 * Log in with username + password. Rate-limited via the shared pinAttempts
 * bucket. On success mints an adminSessions token (same as the PIN flow).
 */
export const loginAdmin = action({
  args: { username: v.string(), password: v.string() },
  handler: async (
    ctx,
    { username, password },
  ): Promise<{ token: string; expiresAt: number; label: string }> => {
    const recent = (await ctx.runQuery(api.auth._listRecentPinAttempts, {})) as Array<{
      success: boolean;
      attemptedAt: number;
    }>;
    const decision = evaluatePinAttemptRateLimit(recent, Date.now());
    if (!decision.allowed) {
      const minutes = Math.max(1, Math.ceil(decision.retryAfterMs / 60_000));
      throw new ConvexError(
        `Terlalu banyak percobaan login. Coba lagi dalam ~${minutes} menit.`,
      );
    }

    const u = normUsername(username);
    const admin = (await ctx.runQuery(api.auth._getAdminByUsername, {
      username: u,
    })) as
      | { _id: Id<"admins">; passwordHash: string; salt: string; iterations: number; label: string }
      | null;

    // Always run a hash (dummy when no such user) to avoid user-enumeration
    // via response timing.
    const candidate = await pbkdf2Hex(
      password,
      admin ? admin.salt : "00000000000000000000000000000000",
      admin ? admin.iterations : PBKDF2_ITERATIONS,
    );
    const ok = admin ? constantTimeEqual(candidate, admin.passwordHash) : false;
    await ctx.runMutation(api.auth._logPinAttempt, { success: ok });
    if (!ok || !admin) throw new ConvexError("Username atau password salah.");

    const token = randomToken(TOKEN_BYTES);
    const expiresAt = Date.now() + SESSION_TTL_MS;
    await ctx.runMutation(api.auth._insertAdminSession, {
      token,
      expiresAt,
      label: admin.label,
      adminId: admin._id,
    });
    await ctx.runMutation(api.auth._touchAdminLogin, { adminId: admin._id });
    return { token, expiresAt, label: admin.label };
  },
});

export const _getAdminByUsername = query({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    return await ctx.db
      .query("admins")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();
  },
});

export const _insertAdmin = mutation({
  args: {
    username: v.string(),
    passwordHash: v.string(),
    salt: v.string(),
    iterations: v.number(),
    label: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("admins", { ...args, createdAt: Date.now() });
    return null;
  },
});

export const _touchAdminLogin = mutation({
  args: { adminId: v.id("admins") },
  handler: async (ctx, { adminId }) => {
    await ctx.db.patch(adminId, { lastLoginAt: Date.now() });
    return null;
  },
});


/**
 * Resolve the admin account associated with the current session token.
 * Returns null when:
 *   - the token is missing/invalid/expired
 *   - the session was minted via PIN-only (no `adminId` link)
 *   - the linked admin row was since deleted
 *
 * The dashboard subscribes via useQuery so a rename in /admin/admins
 * flows through to the "Admin aktif" chip without a re-login.
 */
export const getCurrentAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    if (!adminToken || adminToken.length < 16) return null;
    const session = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", adminToken))
      .unique();
    if (!session) return null;
    if (session.expiresAt <= Date.now()) return null;
    if (!session.adminId) return null;
    const admin = await ctx.db.get(session.adminId);
    if (!admin) return null;
    return {
      _id: admin._id,
      username: admin.username,
      label: admin.label,
    };
  },
});

/** List admin accounts (no hashes). Requires a valid admin session. */
export const listAdmins = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("admins").collect();
    return rows
      .map((r) => ({
        _id: r._id,
        username: r.username,
        label: r.label,
        createdAt: r.createdAt,
        lastLoginAt: r.lastLoginAt,
      }))
      .sort((a, b) => a.username.localeCompare(b.username));
  },
});

/** Remove an admin account. Requires a valid admin session. */
export const deleteAdmin = mutation({
  args: { adminToken: v.string(), id: v.id("admins") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    await ctx.db.delete(id);
    return null;
  },
});
