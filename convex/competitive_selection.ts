import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";

export const COMPETITIVE_CORE_ROLES = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
] as const;
export const COMPETITIVE_ROOM_ROLES = [...COMPETITIVE_CORE_ROLES, "Flex"] as const;

export type CompetitiveSelectionStatus = "Selected" | "Waitlist" | "Needs Review" | "Eliminated";

export type CompetitiveSelectionPlayer = {
  _id: string;
  name: string;
  nickname: string;
  mainRole?: string | null;
  rank?: string | null;
  rankStars?: number | null;
  status?: string | null;
  isValid?: boolean | null;
  createdAt?: number | null;
  manualEntrySource?: string | null;
};

export type CompetitiveSelectionPreviewRow = {
  playerId: string;
  name: string;
  nickname: string;
  mainRole: string | null;
  rank: string | null;
  rankStars: number;
  rankScore: number | null;
  selectionStatus: Exclude<CompetitiveSelectionStatus, "Eliminated">;
  selectionReason: string;
  rankPositionInRole: number | null;
  manualEntrySource?: string | null;
};

const RANK_SCORE: Record<string, number> = {
  "Mythical Immortal": 100,
  "Mythical Glory": 90,
  "Mythical Honor": 80,
  Mythic: 70,
  Legend: 60,
  Epic: 50,
  Grandmaster: 40,
  Master: 30,
  Elite: 20,
  Warrior: 10,
  "Unranked / Classic Player": 0,
};

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isCompetitiveRoomRole(role: string): boolean {
  return (COMPETITIVE_ROOM_ROLES as readonly string[]).includes(role);
}

export function getCompetitiveRankScore(rank: unknown): number | null {
  const cleanRank = cleanText(rank);
  if (!cleanRank) return null;
  return RANK_SCORE[cleanRank] ?? null;
}

function isMythicRank(rank: string | null): boolean {
  return (
    rank === "Mythic" ||
    rank === "Mythical Honor" ||
    rank === "Mythical Glory" ||
    rank === "Mythical Immortal"
  );
}

function cleanRankStars(value: unknown, rank: string | null): number {
  if (!isMythicRank(rank)) return 0;
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 9999 ? Number(value) : 0;
}

function getFinalCompetitiveRankScore(rankScore: number, rankStars: number): number {
  return rankScore * 10000 + rankStars;
}

export function normalizeCompetitiveSelectionStatus(value: unknown): CompetitiveSelectionStatus {
  if (
    value === "Selected" ||
    value === "Waitlist" ||
    value === "Needs Review" ||
    value === "Eliminated"
  ) {
    return value;
  }
  throw new ConvexError("Status seleksi tidak valid.");
}

export function getCompetitiveSelectionPatch(input: {
  selectionStatus: CompetitiveSelectionStatus;
  overrideReason?: string;
  resetOverride?: boolean;
  now: number;
}) {
  return {
    selectionStatus: normalizeCompetitiveSelectionStatus(input.selectionStatus),
    manualOverride: input.resetOverride === true ? false : true,
    overrideReason: input.resetOverride === true ? undefined : cleanText(input.overrideReason),
    updatedAt: input.now,
  };
}

function needsReviewRow(
  player: CompetitiveSelectionPlayer,
  reason: string,
  rankScore: number | null,
): CompetitiveSelectionPreviewRow {
  return {
    playerId: String(player._id),
    name: cleanText(player.name),
    nickname: cleanText(player.nickname),
    mainRole: cleanText(player.mainRole) || null,
    rank: cleanText(player.rank) || null,
    rankStars: cleanRankStars(player.rankStars, cleanText(player.rank) || null),
    rankScore,
    selectionStatus: "Needs Review",
    selectionReason: reason,
    rankPositionInRole: null,
    manualEntrySource: player.manualEntrySource ?? null,
  };
}

function selectedOrWaitlistReason(
  status: "Selected" | "Waitlist",
  position: number,
  role: string,
  topNPerRole: number,
): string {
  if (status === "Selected") {
    return `Peringkat ${position} ${role}, masuk top ${topNPerRole} berdasarkan rank.`;
  }
  return `Peringkat ${position} ${role}, di luar top ${topNPerRole}.`;
}

export function previewCompetitiveSelection(
  players: CompetitiveSelectionPlayer[],
  options: { topNPerRole?: number } = {},
): CompetitiveSelectionPreviewRow[] {
  const topNPerRole = Math.max(1, Math.floor(options.topNPerRole ?? 3));
  const needsReview: CompetitiveSelectionPreviewRow[] = [];
  const groups = new Map<
    string,
    Array<CompetitiveSelectionPlayer & { rankScore: number; finalScore: number; rankStars: number }>
  >();

  for (const player of players) {
    if (player.isValid === false || cleanText(player.status) === "Invalid") continue;

    const mainRole = cleanText(player.mainRole);
    const rank = cleanText(player.rank);
    const rankScore = getCompetitiveRankScore(rank);

    if (!mainRole) {
      needsReview.push(needsReviewRow(player, "Role utama belum diisi.", rankScore));
      continue;
    }
    if (!isCompetitiveRoomRole(mainRole)) {
      needsReview.push(
        needsReviewRow(player, "Role utama tidak valid untuk seleksi kompetitif.", rankScore),
      );
      continue;
    }
    if (!rank) {
      needsReview.push(needsReviewRow(player, "Rank belum diisi.", null));
      continue;
    }
    if (rankScore === null) {
      needsReview.push(needsReviewRow(player, "Rank tidak valid untuk seleksi kompetitif.", null));
      continue;
    }

    const rankStars = cleanRankStars(player.rankStars, rank);
    const finalScore = getFinalCompetitiveRankScore(rankScore, rankStars);
    const group = groups.get(mainRole) ?? [];
    group.push({ ...player, rankScore, finalScore, rankStars });
    groups.set(mainRole, group);
  }

  const preview: CompetitiveSelectionPreviewRow[] = [];
  const roleOrder = COMPETITIVE_ROOM_ROLES as readonly string[];
  for (const role of roleOrder) {
    const group = groups.get(role) ?? [];
    group.sort((a, b) => {
      if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
      if (b.rankStars !== a.rankStars) return b.rankStars - a.rankStars;
      const aCreated = typeof a.createdAt === "number" ? a.createdAt : Number.MAX_SAFE_INTEGER;
      const bCreated = typeof b.createdAt === "number" ? b.createdAt : Number.MAX_SAFE_INTEGER;
      if (aCreated !== bCreated) return aCreated - bCreated;
      return String(a._id).localeCompare(String(b._id));
    });

    group.forEach((player, index) => {
      const position = index + 1;
      const selectionStatus = position <= topNPerRole ? "Selected" : "Waitlist";
      preview.push({
        playerId: String(player._id),
        name: cleanText(player.name),
        nickname: cleanText(player.nickname),
        mainRole: cleanText(player.mainRole),
        rank: cleanText(player.rank),
        rankStars: player.rankStars,
        rankScore: player.finalScore,
        selectionStatus,
        selectionReason: selectedOrWaitlistReason(selectionStatus, position, role, topNPerRole),
        rankPositionInRole: position,
        manualEntrySource: player.manualEntrySource ?? null,
      });
    });
  }

  needsReview.sort((a, b) => a.playerId.localeCompare(b.playerId));
  return [...preview, ...needsReview];
}

export const previewByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    topNPerRole: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = args.roomId
      ? await ctx.db.get(args.roomId)
      : args.roomCode
        ? await ctx.db
            .query("rooms")
            .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode as string))
            .unique()
        : null;

    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const rows = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();

    return previewCompetitiveSelection(rows, { topNPerRole: args.topNPerRole });
  },
});

async function getRoomByArgs(
  ctx: QueryCtx | MutationCtx,
  args: { roomCode?: string; roomId?: Id<"rooms"> },
) {
  const room = args.roomId
    ? await ctx.db.get(args.roomId)
    : args.roomCode
      ? await ctx.db
          .query("rooms")
          .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode as string))
          .unique()
      : null;
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  return room;
}

function toSavedSelectionRow(row: Doc<"roomCompetitiveSelections">, player: Doc<"players"> | null) {
  return {
    playerId: String(row.playerId),
    name: cleanText(player?.name),
    nickname: cleanText(player?.nickname),
    mainRole: row.roleUsed ?? null,
    rank: row.rankUsed ?? null,
    rankStars: row.rankStars ?? 0,
    rankScore: row.rankScore ?? null,
    selectionStatus: normalizeCompetitiveSelectionStatus(row.selectionStatus),
    selectionReason: cleanText(row.selectionReason),
    rankPositionInRole: row.rankPositionInRole ?? null,
    manualOverride: row.manualOverride === true,
    overrideReason: row.overrideReason ?? null,
    manualEntrySource: player?.manualEntrySource ?? null,
  };
}

export const runSelectionByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    topNPerRole: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const topNPerRole = Math.max(1, Math.floor(args.topNPerRole ?? 3));
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const preview = previewCompetitiveSelection(players, { topNPerRole });
    const existing = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    for (const row of existing) await ctx.db.delete(row._id);

    const now = Date.now();
    for (const row of preview) {
      await ctx.db.insert("roomCompetitiveSelections", {
        roomId: room._id,
        roomCode: room.roomCode,
        playerId: row.playerId as Id<"players">,
        roleUsed: row.mainRole ?? undefined,
        rankUsed: row.rank ?? undefined,
        rankStars: row.rankStars,
        rankScore: row.rankScore ?? undefined,
        selectionStatus: row.selectionStatus,
        selectionReason: row.selectionReason,
        rankPositionInRole: row.rankPositionInRole ?? undefined,
        topNPerRole,
        generatedAt: now,
        generatedByAdmin: admin.label ?? "Admin",
        manualOverride: false,
        overrideReason: undefined,
        updatedAt: now,
      });
    }
    return { rows: preview.length };
  },
});

export const getSavedSelectionByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const rows = [];
    for (const row of saved) {
      rows.push(toSavedSelectionRow(row, await ctx.db.get(row.playerId)));
    }
    return rows.sort((a, b) => {
      const role = String(a.mainRole ?? "").localeCompare(String(b.mainRole ?? ""));
      if (role !== 0) return role;
      const aPos = typeof a.rankPositionInRole === "number" ? a.rankPositionInRole : 9999;
      const bPos = typeof b.rankPositionInRole === "number" ? b.rankPositionInRole : 9999;
      if (aPos !== bPos) return aPos - bPos;
      return a.playerId.localeCompare(b.playerId);
    });
  },
});

export const resetSelectionByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    for (const row of saved) await ctx.db.delete(row._id);
    return { deleted: saved.length };
  },
});

export const overridePlayerSelection = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    playerId: v.id("players"),
    selectionStatus: v.union(
      v.literal("Selected"),
      v.literal("Waitlist"),
      v.literal("Needs Review"),
      v.literal("Eliminated"),
    ),
    overrideReason: v.optional(v.string()),
    resetOverride: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId_playerId", (q) =>
        q.eq("roomId", room._id).eq("playerId", args.playerId),
      )
      .unique();
    if (!saved) throw new ConvexError("Hasil seleksi player belum tersimpan.");
    await ctx.db.patch(
      saved._id,
      getCompetitiveSelectionPatch({
        selectionStatus: args.selectionStatus,
        overrideReason: args.overrideReason,
        resetOverride: args.resetOverride,
        now: Date.now(),
      }),
    );
    return { id: saved._id };
  },
});
