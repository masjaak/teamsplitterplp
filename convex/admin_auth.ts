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

// ---------------------------------------------------------------------------
// RBAC — Role-Based Access Control
//
// Each enrolled admin gets an `adminAccess` row with:
//   - role: "superadmin" | "admin"
//   - status: "pending" | "active" | "disabled"
//   - permissions: capability IDs (e.g. ["tournament_management"])
//
// Superadmin bypasses all capability checks.
// ---------------------------------------------------------------------------

export type AdminRole = "superadmin" | "admin";
export type AdminStatus = "pending" | "active" | "disabled";

/**
 * Canonical capability registry. Each capability corresponds to a
 * real admin section in the repository. Keep this list aligned with
 * the actual admin routes and sidebar navigation.
 */
export const ADMIN_CAPABILITIES = [
  { id: "tournament_management", label: "Tournament Management" },
  { id: "member_review", label: "Review & Approve Member" },
  { id: "member_database", label: "Database Member" },
  { id: "announcements", label: "Announcements" },
  { id: "review_approval", label: "Review Approval" },
  { id: "merch", label: "Merch Management" },
  { id: "community_settings", label: "Community Settings" },
  { id: "landing_assets", label: "Landing Assets" },
  { id: "backup", label: "Backup" },
  { id: "hermes_ops", label: "Hermes Ops" },
  { id: "analytics", label: "Analytics" },
  { id: "player_badges", label: "Player Badges" },
  { id: "team_management", label: "Team Management" },
  { id: "bracket_match", label: "Bracket Match" },
  { id: "admin_management", label: "Admin Management" },
] as const;

export type AdminCapability = (typeof ADMIN_CAPABILITIES)[number]["id"];

export type AdminAccessVerdict =
  | { allowed: true }
  | { allowed: false; reason: string };

/**
 * Pure access-resolution check. Determines whether an admin with the
 * given role/status/permissions may access a requested capability.
 *
 * Superadmin always passes. Active admin passes only if the capability
 * is in their permissions array. Pending/disabled admins are always denied.
 */
export function resolveAdminAccess(input: {
  role: string;
  status: string;
  permissions: string[];
  requestedCapability: string;
}): AdminAccessVerdict {
  if (input.role === "superadmin" && input.status === "active") {
    return { allowed: true };
  }
  if (input.status !== "active") {
    return {
      allowed: false,
      reason:
        input.status === "pending"
          ? "Akun admin belum diaktifkan oleh superadmin."
          : "Akun admin dinonaktifkan.",
    };
  }
  if (input.permissions.includes(input.requestedCapability)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: `Tidak memiliki izin '${input.requestedCapability}'.`,
  };
}

/**
 * Server-side capability guard. Loads the admin's access record and
 * checks whether they have the requested capability. Superadmin bypasses
 * all capability checks.
 *
 * Usage:
 *   const access = await requireAdminCapability(ctx, adminToken, "tournament_management");
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function requireAdminCapability(
  ctx: any,
  adminToken: string | undefined,
  capability: string,
): Promise<{
  _id: Id<"adminAccess">;
  role: string;
  status: string;
  permissions: string[];
  adminId: Id<"admins">;
  session: {
    _id: Id<"adminSessions">;
    expiresAt: number;
    label?: string;
    adminId?: Id<"admins">;
  };
}> {
  const session = await requireAdmin(ctx, adminToken);
  if (!session.adminId) {
    throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  }
  const adminId = session.adminId;
  const accessRows = await ctx.db
    .query("adminAccess")
    .withIndex("by_adminId", (q: { eq: (k: string, v: Id<"admins">) => unknown }) =>
      q.eq("adminId", adminId),
    )
    .collect();
  const access = accessRows[0] as
    | { _id: Id<"adminAccess">; role: string; status: string; permissions: string[]; adminId: Id<"admins"> }
    | undefined;
  if (!access) {
    throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  }
  const verdict = resolveAdminAccess({
    role: access.role,
    status: access.status,
    permissions: access.permissions,
    requestedCapability: capability,
  });
  if (!verdict.allowed) {
    throw new ConvexError(verdict.reason);
  }
  return { ...access, session };
}

/**
 * Server-side superadmin guard. Only superadmins with active status
 * may pass. Used for admin management operations.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function requireSuperadmin(
  ctx: any,
  adminToken: string | undefined,
): Promise<{
  _id: Id<"adminAccess">;
  adminId: Id<"admins">;
}> {
  const session = await requireAdmin(ctx, adminToken);
  if (!session.adminId) {
    throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  }
  const adminId = session.adminId;
  const accessRows = await ctx.db
    .query("adminAccess")
    .withIndex("by_adminId", (q: { eq: (k: string, v: Id<"admins">) => unknown }) =>
      q.eq("adminId", adminId),
    )
    .collect();
  const access = accessRows[0] as
    | { _id: Id<"adminAccess">; role: string; status: string; adminId: Id<"admins"> }
    | undefined;
  if (!access || access.role !== "superadmin" || access.status !== "active") {
    throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  }
  return access;
}
