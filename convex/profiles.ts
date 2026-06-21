// Phase 2 — Player Profile System.
//
// Each Clerk user owns exactly one profile. The profile is what
// identifies the player across tournaments (replaces the old
// per-room registration form). Lookups happen via `clerkUserId`
// (string from Clerk's user.id).
//
// Auth model for staging:
//   - Frontend reads the current Clerk user via `useUser()`.
//   - Frontend passes `clerkUserId` as an argument to these
//     mutations/queries.
//   - Convex stores it as a plain string (no JWT verification yet).
//
// Production hardening (later phase): wire Convex's official Clerk
// auth integration so the server independently verifies the JWT
// instead of trusting the client-supplied userId. For now the
// pattern is fine for staging since data is isolated and the
// surface area is just profile reads/writes for the same user.

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { resolveClerkUserId } from "./authz";

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const ROLES = ["EXP", "Mid", "Jungle", "Gold", "Roam"] as const;
const RANKS = [
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;
const PARTICIPATION_STATUSES = ["active", "paused"] as const;
const REGISTRATION_MODES = ["solo", "team"] as const;

const NICKNAME_MAX = 32;
const NAME_MAX = 80;
const ML_ID_MAX = 32;

function isOneOf<T extends string>(value: string, options: readonly T[]): value is T {
  return (options as readonly string[]).includes(value);
}

function trimRequired(input: string, fieldLabel: string, max: number): string {
  const t = input.trim();
  if (!t) throw new ConvexError(`${fieldLabel} wajib diisi.`);
  if (t.length > max)
    throw new ConvexError(`${fieldLabel} terlalu panjang (max ${max} karakter).`);
  return t;
}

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
  handler: async (ctx, { clerkUserId }) => {
    if (!clerkUserId) return null;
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
    const others = existing.filter(
      (p) => p.clerkUserId !== excludeClerkUserId,
    );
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
    registrationMode: v.string(),
    allowNotifications: v.optional(v.boolean()),
    avatar: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Phase 9: server-derived identity (rejects client/server mismatch);
    // legacy client id only when no server identity (signed-out/loading).
    const clerkUserId = await resolveClerkUserId(ctx, args.clerkUserId);

    // Dedupe — one profile per Clerk user.
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) =>
        q.eq("clerkUserId", clerkUserId),
      )
      .unique();
    if (existing) {
      throw new ConvexError("Profil sudah ada. Pakai update aja.");
    }

    // Validate fields.
    const whatsappName = trimRequired(args.whatsappName, "Nama WhatsApp", NAME_MAX);
    // Original casing kept for display; lowercased copy is the match key.
    const ingameNicknameDisplay = trimRequired(
      args.ingameNickname,
      "Nickname in-game",
      NICKNAME_MAX,
    );
    const ingameNickname = ingameNicknameDisplay.toLowerCase();
    const mobileLegendId = trimRequired(
      args.mobileLegendId,
      "Mobile Legends ID",
      ML_ID_MAX,
    );
    if (!isOneOf(args.mainRole, ROLES))
      throw new ConvexError(`Main role harus salah satu: ${ROLES.join(", ")}.`);
    if (
      args.secondaryRole !== undefined &&
      args.secondaryRole !== "" &&
      !isOneOf(args.secondaryRole, ROLES)
    ) {
      throw new ConvexError("Secondary role tidak valid.");
    }
    if (args.secondaryRole && args.secondaryRole === args.mainRole) {
      throw new ConvexError("Secondary role harus beda dari main role.");
    }
    if (!isOneOf(args.currentRank, RANKS))
      throw new ConvexError(`Rank harus salah satu: ${RANKS.join(", ")}.`);
    if (!isOneOf(args.registrationMode, REGISTRATION_MODES))
      throw new ConvexError(
        `Registration mode harus 'solo' atau 'team'.`,
      );

    // Nickname dedupe.
    const nickClash = await ctx.db
      .query("profiles")
      .withIndex("by_ingameNickname", (q) =>
        q.eq("ingameNickname", ingameNickname),
      )
      .first();
    if (nickClash) {
      throw new ConvexError(
        "Nickname in-game ini udah dipakai user lain. Pilih yang lain.",
      );
    }

    const now = Date.now();
    const id = await ctx.db.insert("profiles", {
      clerkUserId,
      whatsappName,
      ingameNickname,
      ingameNicknameDisplay,
      mobileLegendId,
      mainRole: args.mainRole,
      secondaryRole: args.secondaryRole?.trim() || undefined,
      currentRank: args.currentRank,
      participationStatus: "active",
      allowNotifications: args.allowNotifications ?? true,
      calendarConnected: false,
      registrationMode: args.registrationMode,
      avatar: args.avatar?.trim() || undefined,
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
      participationStatus: v.optional(v.string()),
      allowNotifications: v.optional(v.boolean()),
      calendarConnected: v.optional(v.boolean()),
      registrationMode: v.optional(v.string()),
      avatar: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { clerkUserId: clientClerkUserId, patch }) => {
    const clerkUserId = await resolveClerkUserId(ctx, clientClerkUserId);

    const row = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    if (!row) throw new ConvexError("Profil belum dibuat.");

    const updates: Record<string, unknown> = {};

    if (patch.whatsappName !== undefined) {
      updates.whatsappName = trimRequired(
        patch.whatsappName,
        "Nama WhatsApp",
        NAME_MAX,
      );
    }
    if (patch.ingameNickname !== undefined) {
      const display = trimRequired(
        patch.ingameNickname,
        "Nickname in-game",
        NICKNAME_MAX,
      );
      const next = display.toLowerCase();
      if (next !== row.ingameNickname) {
        const clash = await ctx.db
          .query("profiles")
          .withIndex("by_ingameNickname", (q) =>
            q.eq("ingameNickname", next),
          )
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
      updates.mobileLegendId = trimRequired(
        patch.mobileLegendId,
        "Mobile Legends ID",
        ML_ID_MAX,
      );
    }
    if (patch.mainRole !== undefined) {
      if (!isOneOf(patch.mainRole, ROLES))
        throw new ConvexError("Main role tidak valid.");
      updates.mainRole = patch.mainRole;
    }
    if (patch.secondaryRole !== undefined) {
      const sr = patch.secondaryRole.trim();
      if (sr === "") {
        updates.secondaryRole = undefined;
      } else {
        if (!isOneOf(sr, ROLES))
          throw new ConvexError("Secondary role tidak valid.");
        updates.secondaryRole = sr;
      }
    }
    if (patch.currentRank !== undefined) {
      if (!isOneOf(patch.currentRank, RANKS))
        throw new ConvexError("Rank tidak valid.");
      updates.currentRank = patch.currentRank;
    }
    if (patch.participationStatus !== undefined) {
      if (!isOneOf(patch.participationStatus, PARTICIPATION_STATUSES))
        throw new ConvexError("Status partisipasi tidak valid.");
      updates.participationStatus = patch.participationStatus;
    }
    if (patch.allowNotifications !== undefined) {
      updates.allowNotifications = patch.allowNotifications;
    }
    if (patch.calendarConnected !== undefined) {
      updates.calendarConnected = patch.calendarConnected;
    }
    if (patch.registrationMode !== undefined) {
      if (!isOneOf(patch.registrationMode, REGISTRATION_MODES))
        throw new ConvexError("Registration mode tidak valid.");
      updates.registrationMode = patch.registrationMode;
    }
    if (patch.avatar !== undefined) {
      const a = patch.avatar.trim();
      updates.avatar = a === "" ? undefined : a;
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
export const PROFILE_ROLES = ROLES;
export const PROFILE_RANKS = RANKS;
export const PROFILE_REGISTRATION_MODES = REGISTRATION_MODES;
