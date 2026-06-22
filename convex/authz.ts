// Central server-side identity helpers for Convex.
//
// Member-owned "my" functions must call requireCurrentClerkUserId(ctx)
// so ownership comes only from Clerk/Convex auth (`identity.subject`).
// resolveClerkUserId remains for legacy call sites that have not been
// hardened yet; do not use it for new user-owned reads or writes.

import { ConvexError } from "convex/values";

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
