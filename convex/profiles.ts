// Phase 2 — Player Profile System.
//
// Each Clerk user owns exactly one profile. The profile is what
// identifies the player across tournaments (replaces the old
// per-room registration form). Lookups happen via `clerkUserId`
// (string from Clerk's user.id).
//
// Auth model:
//   - Frontend may still pass `clerkUserId` for API compatibility.
//   - Member-owned handlers ignore that value for ownership.
//   - Convex derives the current Clerk user from ctx.auth.getUserIdentity().

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireCurrentClerkUserId } from "./authz";
import {
  PROFILE_RANKS,
  PROFILE_REGISTRATION_MODES,
  PROFILE_ROLES,
  assertDistinctRoles,
  validateCreateProfileInput,
  validateProfilePatch,
} from "./profileValidation";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * Get the profile for a given Clerk user. Returns `null` if no
 * profile exists yet (user just signed up + needs to onboard).
 *
 * Frontend uses this on every signed-in render to decide whether to
 * show the app or redirect to /complete-profile.
 */
export const getMyProfile = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const row = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    return row;
  },
});

/**
 * Lookup by ingame nickname — used to dedupe before creating a new
 * profile so two users can't claim the same MLBB nickname.
 */
export const checkNicknameAvailable = query({
  args: { ingameNickname: v.string(), excludeClerkUserId: v.optional(v.string()) },
  handler: async (ctx, { ingameNickname, excludeClerkUserId }) => {
    const target = ingameNickname.trim().toLowerCase();
    if (!target) return { available: false, reason: "empty" };
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_ingameNickname", (q) => q.eq("ingameNickname", target))
      .collect();
    const others = existing.filter((p) => p.clerkUserId !== excludeClerkUserId);
    return {
      available: others.length === 0,
      reason: others.length === 0 ? null : "taken",
    };
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

/**
 * Create a profile for the current Clerk user. Called from
 * /complete-profile after onboarding form submit. Idempotent-ish:
 * throws if a profile already exists for this clerkUserId so the
 * frontend can route to /profile (edit) instead.
 */
export const createProfile = mutation({
  args: {
    clerkUserId: v.string(),
    whatsappName: v.string(),
    ingameNickname: v.string(),
    mobileLegendId: v.string(),
    mainRole: v.string(),
    secondaryRole: v.optional(v.string()),
    currentRank: v.string(),
    currentRankStars: v.optional(v.number()),
    registrationMode: v.string(),
    allowNotifications: v.optional(v.boolean()),
    avatar: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);

    // Dedupe — one profile per Clerk user.
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    if (existing) {
      throw new ConvexError("Profil sudah ada. Pakai update aja.");
    }

    const profileInput = validateCreateProfileInput(args);

    // Nickname dedupe.
    const nickClash = await ctx.db
      .query("profiles")
      .withIndex("by_ingameNickname", (q) => q.eq("ingameNickname", profileInput.ingameNickname))
      .first();
    if (nickClash) {
      throw new ConvexError("Nickname in-game ini udah dipakai user lain. Pilih yang lain.");
    }

    const now = Date.now();
    const id = await ctx.db.insert("profiles", {
      clerkUserId,
      whatsappName: profileInput.whatsappName,
      ingameNickname: profileInput.ingameNickname,
      ingameNicknameDisplay: profileInput.ingameNicknameDisplay,
      mobileLegendId: profileInput.mobileLegendId,
      mainRole: profileInput.mainRole,
      secondaryRole: profileInput.secondaryRole,
      currentRank: profileInput.currentRank,
      currentRankStars: profileInput.currentRankStars,
      participationStatus: "active",
      allowNotifications: args.allowNotifications ?? true,
      calendarConnected: false,
      registrationMode: profileInput.registrationMode,
      avatar: profileInput.avatar,
      createdAt: now,
      updatedAt: now,
    });
    return { id };
  },
});

/**
 * Update an existing profile. Caller must pass clerkUserId — only
 * the row owned by that user is updated. Partial updates are
 * supported via optional fields.
 */
export const updateProfile = mutation({
  args: {
    clerkUserId: v.string(),
    patch: v.object({
      whatsappName: v.optional(v.string()),
      ingameNickname: v.optional(v.string()),
      mobileLegendId: v.optional(v.string()),
      mainRole: v.optional(v.string()),
      secondaryRole: v.optional(v.string()),
      currentRank: v.optional(v.string()),
      currentRankStars: v.optional(v.number()),
      participationStatus: v.optional(v.string()),
      allowNotifications: v.optional(v.boolean()),
      calendarConnected: v.optional(v.boolean()),
      registrationMode: v.optional(v.string()),
      avatar: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { patch }) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);

    const row = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    if (!row) throw new ConvexError("Profil belum dibuat.");

    const cleanPatch = validateProfilePatch({
      ...patch,
      currentRank:
        patch.currentRank ?? (patch.currentRankStars !== undefined ? row.currentRank : undefined),
    });
    assertDistinctRoles(
      cleanPatch.mainRole ?? row.mainRole,
      patch.secondaryRole !== undefined ? cleanPatch.secondaryRole : row.secondaryRole,
    );

    const updates: Record<string, unknown> = {};

    if (patch.whatsappName !== undefined) {
      updates.whatsappName = cleanPatch.whatsappName;
    }
    if (patch.ingameNickname !== undefined) {
      const display = cleanPatch.ingameNicknameDisplay!;
      const next = cleanPatch.ingameNickname!;
      if (next !== row.ingameNickname) {
        const clash = await ctx.db
          .query("profiles")
          .withIndex("by_ingameNickname", (q) => q.eq("ingameNickname", next))
          .first();
        if (clash && clash.clerkUserId !== clerkUserId) {
          throw new ConvexError("Nickname udah dipakai user lain.");
        }
      }
      updates.ingameNickname = next;
      // Always refresh the display copy so re-saving fixes legacy
      // lowercased rows with the user's intended casing.
      updates.ingameNicknameDisplay = display;
    }
    if (patch.mobileLegendId !== undefined) {
      updates.mobileLegendId = cleanPatch.mobileLegendId;
    }
    if (patch.mainRole !== undefined) {
      updates.mainRole = cleanPatch.mainRole;
    }
    if (patch.secondaryRole !== undefined) {
      updates.secondaryRole = cleanPatch.secondaryRole;
    }
    if (patch.currentRank !== undefined) {
      updates.currentRank = cleanPatch.currentRank;
    }
    if (patch.currentRankStars !== undefined || patch.currentRank !== undefined) {
      updates.currentRankStars = cleanPatch.currentRankStars;
    }
    if (patch.participationStatus !== undefined) {
      updates.participationStatus = cleanPatch.participationStatus;
    }
    if (patch.allowNotifications !== undefined) {
      updates.allowNotifications = patch.allowNotifications;
    }
    if (patch.calendarConnected !== undefined) {
      updates.calendarConnected = patch.calendarConnected;
    }
    if (patch.registrationMode !== undefined) {
      updates.registrationMode = cleanPatch.registrationMode;
    }
    if (patch.avatar !== undefined) {
      updates.avatar = cleanPatch.avatar;
    }

    if (Object.keys(updates).length === 0) {
      // No-op — return existing row id without touching the DB.
      return { id: row._id };
    }

    updates.updatedAt = Date.now();
    await ctx.db.patch(row._id, updates);
    return { id: row._id };
  },
});

// Re-export enums for the frontend so the form picker matches the
// server-side validator exactly. Avoids drift.
export { PROFILE_RANKS, PROFILE_REGISTRATION_MODES, PROFILE_ROLES };
