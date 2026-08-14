import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";

// A single externally-visible rejection intentionally avoids telling callers
// whether a token was missing, malformed, revoked, or expired.
export const ADMIN_AUTHORIZATION_ERROR = "Akses admin ditolak.";

// ---------------------------------------------------------------------------
// Admin auth helpers — server-side gate for every admin mutation.
//
// Flow:
//   1. Admin enters PIN in /admin → frontend calls `auth.verifyAdminPin`
//      action with the PIN.
//   2. Action compares PIN against `process.env.ADMIN_PIN` (Convex env
//      var, NEVER exposed to browser). On match, inserts an
//      `adminSessions` row and returns its `token` to the client.
//   3. Frontend stores `{ token, expiresAt }` in sessionStorage and
//      passes `adminToken` arg with every subsequent admin mutation.
//   4. Every admin mutation handler starts with
//      `await requireAdmin(ctx, args.adminToken)` — looks up the row
//      by `token` index, defers to `isAdminSessionValid` for the
//      decision, throws `ConvexError(ADMIN_AUTHORIZATION_ERROR)` on
//      reject.
//
// Why opaque session token vs HMAC-signed:
//   - revocable (delete row → instant logout everywhere)
//   - no shared signing secret to manage / rotate
//   - one indexed DB read per mutation is cheap on Convex free tier
//   - simpler to reason about; no crypto bugs.
// ---------------------------------------------------------------------------

export type AdminSessionLike = { expiresAt: number };

export type SessionValidity =
  | { valid: true }
  | { valid: false; reason: "missing" | "expired" | "corrupt" };

/**
 * Pure session-validity check, decoupled from Convex runtime so the
 * policy is unit-testable. See `admin_auth.test.ts` for the table.
 */
export function isAdminSessionValid(input: {
  session: AdminSessionLike | null;
  nowMs: number;
}): SessionValidity {
  if (input.session === null) return { valid: false, reason: "missing" };
  if (typeof input.nowMs !== "number" || !Number.isFinite(input.nowMs)) {
    return { valid: false, reason: "corrupt" };
  }
  const exp = input.session.expiresAt;
  if (typeof exp !== "number" || !Number.isFinite(exp)) {
    return { valid: false, reason: "corrupt" };
  }
  // Strict ">": a session expiring exactly now is treated as expired
  // — better one-second over-strict than under.
  if (exp <= input.nowMs) return { valid: false, reason: "expired" };
  return { valid: true };
}

/**
 * Server-side guard. Loads the session row by the `by_token` index
 * (single indexed read), validates it, and either returns the row
 * (so callers can stamp `lastUsedAt` / use the label for audit) or
 * throws a `ConvexError`. Always called at the START of every admin
 * mutation handler.
 *
 * Public-callable mutations (`submitPlayerToRoom`,
 * `submitTeamToRoom`) MUST NOT call this — they're anonymous by
 * design.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function requireAdmin(
  ctx: any,
  adminToken: string | undefined,
): Promise<{
  _id: Id<"adminSessions">;
  expiresAt: number;
  label?: string;
  adminId?: Id<"admins">;
}> {
  if (!adminToken || typeof adminToken !== "string" || adminToken.length < 16) {
    throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  }
  const session = await ctx.db
    .query("adminSessions")
    .withIndex("by_token", (q: { eq: (k: string, v: string) => unknown }) =>
      q.eq("token", adminToken),
    )
    .unique();
  const verdict = isAdminSessionValid({
    session: session as AdminSessionLike | null,
    nowMs: Date.now(),
  });
  if (!verdict.valid) {
    throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  }
  return session as {
    _id: Id<"adminSessions">;
    expiresAt: number;
    label?: string;
    adminId?: Id<"admins">;
  };
}
