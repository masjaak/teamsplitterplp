import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";

export const COMPETITIVE_CORE_ROLES = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
] as const;
export const COMPETITIVE_ROOM_ROLES = [...COMPETITIVE_CORE_ROLES, "Flex"] as const;

export type CompetitiveSelectionStatus = "Selected" | "Waitlist" | "Needs Review";

export type CompetitiveSelectionPlayer = {
  _id: string;
  name: string;
  nickname: string;
  mainRole?: string | null;
  rank?: string | null;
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
  rankScore: number | null;
  selectionStatus: CompetitiveSelectionStatus;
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
    rankScore,
    selectionStatus: "Needs Review",
    selectionReason: reason,
    rankPositionInRole: null,
    manualEntrySource: player.manualEntrySource ?? null,
  };
}

function selectedOrWaitlistReason(
  status: Exclude<CompetitiveSelectionStatus, "Needs Review">,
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
  const groups = new Map<string, Array<CompetitiveSelectionPlayer & { rankScore: number }>>();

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

    const group = groups.get(mainRole) ?? [];
    group.push({ ...player, rankScore });
    groups.set(mainRole, group);
  }

  const preview: CompetitiveSelectionPreviewRow[] = [];
  const roleOrder = COMPETITIVE_ROOM_ROLES as readonly string[];
  for (const role of roleOrder) {
    const group = groups.get(role) ?? [];
    group.sort((a, b) => {
      if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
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
        rankScore: player.rankScore,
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
