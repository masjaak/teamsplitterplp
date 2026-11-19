// Central server-side identity helpers for Convex.
//
// Member-owned "my" functions must call requireCurrentClerkUserId(ctx)
// so ownership comes only from Clerk/Convex auth (`identity.subject`).
// resolveClerkUserId remains for legacy call sites that have not been
// hardened yet; do not use it for new user-owned reads or writes.

import { ConvexError } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  canAccessMemberFeature,
  getMissingMemberVerificationFields,
  type MemberStatusProfile,
} from "../src/lib/member-status";

/** Marker for the still-unverified legacy path. Grep this to find every
 *  place that currently trusts a client-supplied identity. */
export const LEGACY_UNVERIFIED_CLIENT_CLERK_ID = "legacy_client" as const;

// Pure decision — mirrors src/lib/authz-policy.ts (kept inline so the
// Convex deploy bundle stays self-contained). Unit-tested there.
type IdentityDecision =
  | { ok: true; clerkUserId: string; source: "server" | "legacy_client" }
  | { ok: false; reason: "missing" | "mismatch" };

function resolveIdentityDecision(
  serverClerkUserId: string | null,
  clientClerkUserId: string | null | undefined,
): IdentityDecision {
  const client = (clientClerkUserId ?? "").trim();
  if (serverClerkUserId) {
    if (client && client !== serverClerkUserId) return { ok: false, reason: "mismatch" };
    return { ok: true, clerkUserId: serverClerkUserId, source: "server" };
  }
  if (!client) return { ok: false, reason: "missing" };
  return { ok: true, clerkUserId: client, source: LEGACY_UNVERIFIED_CLIENT_CLERK_ID };
}

/**
 * The server-derived Clerk user id, or null if not available.
 */
type AuthCtx = {
  auth?: { getUserIdentity?: () => Promise<{ subject?: string } | null> };
};

export async function getServerClerkUserId(ctx: AuthCtx): Promise<string | null> {
  try {
    const identity = await ctx.auth?.getUserIdentity?.();
    return identity?.subject ?? null;
  } catch {
    return null;
  }
}

export async function rejectDeactivatedMemberIfAuthenticated(ctx: QueryCtx | MutationCtx) {
  const clerkUserId = await getServerClerkUserId(ctx);
  if (!clerkUserId) return;
  const profiles = await ctx.db.query("profiles")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId)).take(2);
  if (profiles.length > 1) throw new ConvexError("Linkage profile History ambigu.");
  if (profiles[0]?.membershipDeactivatedAt || profiles[0]?.membershipDeletedAt) throw new ConvexError(MEMBER_ELIGIBILITY_ERROR);
}

/**
 * Strict current-user identity for member-owned "my" functions.
 *
 * States:
 * - signed_out: no Convex/Clerk identity -> Unauthorized
 * - authenticated: use identity.subject as the only owner key
 * - spoofed_args: caller-supplied clerkUserId is ignored by call sites
 */
export async function requireCurrentClerkUserId(ctx: AuthCtx): Promise<string> {
  const identity = await ctx.auth?.getUserIdentity?.();
  const clerkUserId = identity?.subject?.trim();
  if (!clerkUserId) {
    throw new ConvexError("Unauthorized");
  }
  return clerkUserId;
}

export const MEMBER_ELIGIBILITY_ERROR = "Akses member belum tersedia.";

export function isEligibleMemberProfile(
  profile: MemberStatusProfile | null | undefined,
): boolean {
  if (profile?.membershipDeletedAt) return false;
  return (
    canAccessMemberFeature(profile) &&
    profile?.moderationStatus !== "security_review" &&
    getMissingMemberVerificationFields(profile).length === 0
  );
}

export function requireVerifiedMember(ctx: QueryCtx | MutationCtx): Promise<Doc<"profiles">>;
export function requireVerifiedMember(
  ctx: QueryCtx | MutationCtx,
  options: { allowMissing: true },
): Promise<Doc<"profiles"> | null>;
export async function requireVerifiedMember(
  ctx: QueryCtx | MutationCtx,
  options?: { allowMissing?: boolean },
): Promise<Doc<"profiles"> | null> {
  const clerkUserId = await requireCurrentClerkUserId(ctx);
  const profiles = await ctx.db
    .query("profiles")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
    .take(2);
  if (profiles.length === 0) {
    if (options?.allowMissing) return null;
    throw new ConvexError(MEMBER_ELIGIBILITY_ERROR);
  }
  if (profiles.length !== 1) {
    throw new ConvexError("Linkage profile History ambigu.");
  }
  const profile = profiles[0];
  if (!isEligibleMemberProfile(profile)) {
    throw new ConvexError(MEMBER_ELIGIBILITY_ERROR);
  }
  return profile;
}

// Compatibility name for existing protected callers.
export const requireEligibleMemberProfile = requireVerifiedMember;

/** Public-safe data may remain available to signed-out visitors, but an
 * authenticated caller must still satisfy the canonical member guard. */
export async function requireVerifiedMemberWhenAuthenticated(ctx: QueryCtx | MutationCtx) {
  if (await getServerClerkUserId(ctx)) await requireVerifiedMember(ctx);
}

export async function requireRoomEligibleMemberProfile(ctx: QueryCtx | MutationCtx) {
  const profile = await requireVerifiedMember(ctx);
  if (profile.participationStatus !== "active") {
    throw new ConvexError(MEMBER_ELIGIBILITY_ERROR);
  }
  return profile;
}

/**
 * Resolve the trusted clerkUserId for a sensitive call. Prefers the
 * server identity; falls back to the (unverified) client id when no
 * server identity exists; throws on mismatch or when neither is present.
 *
 * Behavior-preserving TODAY (server id is null → returns the client id),
 * so wiring this into a function does not change current behavior — it
 * just centralizes the trust decision so the future JWT flip secures
 * every call site at once.
 */

export async function resolveClerkUserId(
  ctx: AuthCtx,
  clientClerkUserId: string | null | undefined,
): Promise<string> {
  const serverId = await getServerClerkUserId(ctx);
  const decision = resolveIdentityDecision(serverId, clientClerkUserId);
  if (!decision.ok) {
    throw new ConvexError(
      decision.reason === "mismatch"
        ? "Identitas tidak cocok dengan sesi login."
        : "Sesi login hilang. Silakan login ulang.",
    );
  }
  return decision.clerkUserId;
}

/** True when the resolved identity is still the unverified legacy path. */
export { resolveIdentityDecision };
