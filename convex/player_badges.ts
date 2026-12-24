import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { ConvexError } from "convex/values";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";

function normalizeNick(s: string): string {
  return s.trim().toLowerCase();
}

const TIERS = ["legendary", "champion", "mvp"];

/** All admin-managed player badges (merged with the code seed on the client). */
export const listPlayerBadges = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("playerBadges").collect();
  },
});

export const addPlayerBadge = mutation({
  args: {
    adminToken: v.string(),
    nickname: v.string(),
    displayName: v.optional(v.string()),
    label: v.string(),
    tier: v.string(),
    season: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "player_badges");
    const nicknameNorm = normalizeNick(args.nickname);
    if (!nicknameNorm) throw new ConvexError("Nickname belum diisi.");
    if (!args.label.trim()) throw new ConvexError("Label badge belum diisi.");
    if (!TIERS.includes(args.tier)) throw new ConvexError("Tier tidak valid.");
    const id = await ctx.db.insert("playerBadges", {
      nicknameNorm,
      displayName: args.displayName?.trim() || undefined,
      label: args.label.trim(),
      tier: args.tier,
      season: args.season,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const removePlayerBadge = mutation({
  args: { adminToken: v.string(), id: v.id("playerBadges") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "player_badges");
    // Already removed, e.g. by a second click or another admin.
    if (await ctx.db.get(id)) await ctx.db.delete(id);
    return null;
  },
});

// ---------------------------------------------------------------------------
// Phase 9 — Member-side + auto-award badges.
// ---------------------------------------------------------------------------

/** Member queries their own badges, joined via profile.ingameNickname. */
export const getMyBadges = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .first();
    if (!profile) return [];
    const norm = normalizeNick(profile.ingameNickname);
    const badges = await ctx.db
      .query("playerBadges")
      .withIndex("by_nickname", (q) => q.eq("nicknameNorm", norm))
      .collect();
    return badges
      .map((b) => ({
        _id: b._id,
        label: b.label,
        tier: b.tier,
        season: b.season ?? null,
        createdAt: b.createdAt,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

/**
 * Public query for any nickname — used by the room registration page
 * to show badges next to player listings.
 */
export const listBadgesForNicknames = query({
  args: { nicknames: v.array(v.string()) },
  handler: async (ctx, { nicknames }) => {
    if (nicknames.length === 0) return {};
    const result: Record<
      string,
      Array<{ label: string; tier: string; season: number | null }>
    > = {};
    for (const nick of nicknames) {
      const norm = normalizeNick(nick);
      const rows = await ctx.db
        .query("playerBadges")
        .withIndex("by_nickname", (q) => q.eq("nicknameNorm", norm))
        .collect();
      if (rows.length > 0) {
        result[norm] = rows.map((r) => ({
          label: r.label,
          tier: r.tier,
          season: r.season ?? null,
        }));
      }
    }
    return result;
  },
});

/**
 * Admin one-tap: derive champion-tier awards from a finished bracket
 * and persist any that aren't already in the badges table. Pure
 * derivation lives in `src/lib/badge-award-rules.ts`; this mutation
 * is only the persistence + DB-loading shell.
 */
export const autoAwardChampionBadges = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    season: v.optional(v.number()),
    includeFinalists: v.optional(v.boolean()),
  },
  handler: async (ctx, { adminToken, roomCode, season, includeFinalists }) => {
    await requireAdminCapability(ctx, adminToken, "player_badges");


    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .first();
    if (!bracket) throw new ConvexError("Bracket belum ada.");
    if (bracket.status !== "Finished") {
      throw new ConvexError(
        "Tournament belum Finished. Auto-award hanya jalan setelah bracket selesai.",
      );
    }
    if (!bracket.championTeamName) {
      throw new ConvexError("championTeamName kosong di bracket.");
    }

    // Load the room's players to derive who's on the champion team.
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();

    // Pure derivation.
    const { deriveBracketBadgeAwards, dedupeAgainstExisting } =
      await import("../src/lib/badge-award-rules");
    const derived = deriveBracketBadgeAwards({
      bracket: {
        status: bracket.status,
        championTeamName: bracket.championTeamName,
      },
      players: players.map((p) => ({
        _id: p._id,
        nickname: (p as { nickname?: string }).nickname ?? "",
        teamName: (p as { teamName?: string | null }).teamName ?? null,
      })),
      season,
      includeFinalists,
    });

    // Dedupe against existing.
    const existingRows = await ctx.db.query("playerBadges").collect();
    const fresh = dedupeAgainstExisting(
      derived,
      existingRows.map((r) => ({
        nicknameNorm: r.nicknameNorm,
        tier: r.tier,
        season: r.season ?? null,
      })),
    );

    const now = Date.now();
    let inserted = 0;
    for (const a of fresh) {
      await ctx.db.insert("playerBadges", {
        nicknameNorm: a.nicknameNorm,
        displayName: a.displayName,
        label: a.label,
        tier: a.tier,
        season: a.season,
        createdAt: now,
      });
      inserted += 1;
    }
    return {
      derived: derived.length,
      inserted,
      skipped: derived.length - fresh.length,
    };
  },
});
