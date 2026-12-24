import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { ADMIN_CAPABILITIES } from "../src/lib/admin-capabilities";

export { ADMIN_CAPABILITIES };

// A single externally-visible rejection intentionally avoids telling callers
// whether a token was missing, malformed, revoked, or expired.
export const ADMIN_AUTHORIZATION_ERROR = "Akses admin ditolak.";
export const ADMIN_SESSION_EXPIRED_CODE = "ADMIN_SESSION_EXPIRED" as const;
export const ADMIN_SESSION_INVALID_CODE = "ADMIN_SESSION_INVALID" as const;
export const ADMIN_RBAC_FORBIDDEN_CODE = "ADMIN_RBAC_FORBIDDEN" as const;

export type AdminSessionErrorCode =
  | typeof ADMIN_SESSION_EXPIRED_CODE
  | typeof ADMIN_SESSION_INVALID_CODE;

export function adminSessionError(code: AdminSessionErrorCode): ConvexError<{
  code: AdminSessionErrorCode;
  message: string;
}> {
  return new ConvexError({ code, message: ADMIN_AUTHORIZATION_ERROR });
}

// ---------------------------------------------------------------------------
// Admin auth helpers — server-side gate for every admin mutation.
//
// Flow:
//   1. Admin logs in with username + password; the action inserts an
//      `adminSessions` row and returns its `token` to the client.
//   2. Frontend stores `{ token, expiresAt }` in sessionStorage and
//      passes `adminToken` arg with every subsequent admin mutation.
//   3. Every admin mutation handler starts with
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
 * `submitTeamToRoom`) MUST NOT call this — they take a signed-in
 * member (`requireRoomEligibleMemberProfile`), not an admin token.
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
    throw adminSessionError(ADMIN_SESSION_INVALID_CODE);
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
    throw adminSessionError(
      verdict.reason === "expired" ? ADMIN_SESSION_EXPIRED_CODE : ADMIN_SESSION_INVALID_CODE,
    );
  }
  if (!session?.adminId) throw adminSessionError(ADMIN_SESSION_INVALID_CODE);
  const accessRows = await ctx.db
    .query("adminAccess")
    .withIndex("by_adminId", (q: { eq: (k: string, v: Id<"admins">) => unknown }) =>
      q.eq("adminId", session.adminId!),
    )
    .collect();
  if (accessRows.length !== 1 || accessRows[0].status !== "active") {
    throw adminSessionError(ADMIN_SESSION_INVALID_CODE);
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
export type AdminCapability = (typeof ADMIN_CAPABILITIES)[number]["id"];

export type AdminAccessVerdict = { allowed: true } | { allowed: false; reason: string };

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
  return requireAdminAnyCapability(ctx, adminToken, [capability]);
}

/** Shared workflows admit any explicit grant without retrying session failures. */
export async function requireAdminAnyCapability(
  ctx: any,
  adminToken: string | undefined,
  capabilities: readonly string[],
): Promise<Awaited<ReturnType<typeof requireAdminCapability>>> {
  const session = await requireAdmin(ctx, adminToken);
  if (capabilities.length === 0) {
    throw new ConvexError("Kapabilitas admin wajib ditentukan.");
  }
  if (!session.adminId) {
    throw adminSessionError(ADMIN_SESSION_INVALID_CODE);
  }
  const adminId = session.adminId;
  const accessRows = await ctx.db
    .query("adminAccess")
    .withIndex("by_adminId", (q: { eq: (k: string, v: Id<"admins">) => unknown }) =>
      q.eq("adminId", adminId),
    )
    .collect();
  const access = accessRows[0] as
    | {
        _id: Id<"adminAccess">;
        role: string;
        status: string;
        permissions: string[];
        adminId: Id<"admins">;
      }
    | undefined;
  if (accessRows.length !== 1 || !access) {
    throw adminSessionError(ADMIN_SESSION_INVALID_CODE);
  }
  const allowed = capabilities.some(capability => resolveAdminAccess({
    role: access.role,
    status: access.status,
    permissions: access.permissions,
    requestedCapability: capability,
  }).allowed);
  if (!allowed) {
    throw new ConvexError(`Tidak memiliki izin ${capabilities.map(capability => `'${capability}'`).join(" atau ")}.`);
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
    throw adminSessionError(ADMIN_SESSION_INVALID_CODE);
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
  if (
    accessRows.length !== 1 ||
    !access ||
    access.role !== "superadmin" ||
    access.status !== "active"
  ) {
    throw new ConvexError({
      code: ADMIN_RBAC_FORBIDDEN_CODE,
      message: ADMIN_AUTHORIZATION_ERROR,
    });
  }
  return access;
}
