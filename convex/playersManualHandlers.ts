import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { resolvePublicDisplayName } from "./dataStrip";
import { evaluateManualRoomPlayerAdd } from "./manual_room_player";
import {
  cleanManualText,
  cleanRankStars,
  cleanRequiredManualText,
  coercePlayerRank,
  coercePlayerRole,
  normalizeAdminManualPlayerInput,
  TEXT_MAX,
} from "./playersInput";
import type {
  AddManualPlayerToRoomArgs,
  AdminSearchManualRoomPlayerCandidatesArgs,
} from "./playersHandlerTypes";

function candidateMatchesSearch(values: Array<string | undefined>, search: string): boolean {
  if (!search) return true;
  return values.some((value) =>
    String(value ?? "")
      .toLowerCase()
      .includes(search),
  );
}

function safeManualCandidateLabel(input: {
  name: string;
  nickname: string;
  source: string;
  mlbbId?: string;
}): string {
  const mlbb = input.mlbbId ? ` · MLBB ${input.mlbbId}` : "";
  return `${input.nickname} (${input.name}) · ${input.source}${mlbb}`;
}

export const adminSearchManualRoomPlayerCandidatesHandler = async (
  ctx: QueryCtx,
  args: AdminSearchManualRoomPlayerCandidatesArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const limit = Math.min(Math.max(args.limit ?? 20, 1), 50);
  const search = String(args.search ?? "")
    .trim()
    .toLowerCase();
  if (search.length < 2) return { rows: [] };

  const rows: Array<{
    id: string;
    source: "profile" | "member_database";
    displayName: string;
    nickname: string;
    mlbbId: string | null;
    role: string | null;
    rank: string | null;
    rankStars: number;
    matchedProfileId?: string | null;
  }> = [];

  const profiles = await ctx.db.query("profiles").take(5000);
  for (const profile of profiles) {
    const displayNickname = profile.ingameNicknameDisplay ?? profile.ingameNickname;
    const publicDisplayName = resolvePublicDisplayName({
      approvedNickname: displayNickname,
      plpUsername: profile.plpUsername,
      displayName: profile.displayName,
      legacyDisplayName: profile.ingameNickname,
    });
    if (
      !candidateMatchesSearch(
        [profile.whatsappName, displayNickname, profile.ingameNickname, profile.mobileLegendId],
        search,
      )
    ) {
      continue;
    }
    rows.push({
      id: String(profile._id),
      source: "profile",
      displayName: publicDisplayName,
      nickname: publicDisplayName,
      mlbbId: profile.mobileLegendId,
      role: coercePlayerRole(profile.mainRole),
      rank: coercePlayerRank(profile.currentRank),
      rankStars:
        cleanRankStars(profile.currentRankStars, coercePlayerRank(profile.currentRank)) ?? 0,
      matchedProfileId: String(profile._id),
    });
    if (rows.length >= limit) break;
  }

  if (rows.length < limit) {
    const usableStatuses = ["unclaimed", "claimed"] as const;
    for (const status of usableStatuses) {
      const memberRows = await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(5000);
      for (const row of memberRows) {
        const searchText = String(row.normalizedSearchText ?? "").toLowerCase();
        if (search && !searchText.includes(search)) continue;
        const nickname = String(row.mlbbNickname ?? "").trim();
        const displayName = String(row.displayName ?? row.plpUsername ?? nickname).trim();
        if (!nickname && !displayName) continue;
        const publicDisplayName = resolvePublicDisplayName({
          approvedNickname: nickname,
          plpUsername: row.plpUsername,
          displayName,
        });
        rows.push({
          id: String(row._id),
          source: "member_database",
          displayName: publicDisplayName,
          nickname: publicDisplayName,
          mlbbId: row.mlbbId ?? null,
          role: coercePlayerRole(row.role),
          rank: coercePlayerRank(row.rank),
          rankStars: cleanRankStars(row.rankStars, coercePlayerRank(row.rank)) ?? 0,
          matchedProfileId: row.matchedProfileId ?? null,
        });
        if (rows.length >= limit) break;
      }
      if (rows.length >= limit) break;
    }
  }

  return { rows };
};

export const addManualPlayerToRoomHandler = async (
  ctx: MutationCtx,
  args: AddManualPlayerToRoomArgs,
) => {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const room = await ctx.db.get(args.roomId);
  if (!room) throw new ConvexError("Room tidak ditemukan.");

  const note = cleanManualText(args.note, "Catatan", TEXT_MAX.note);
  const roleOverride = cleanManualText(args.roleOverride, "Role override", TEXT_MAX.nickname);
  const status = args.status ?? "Cadangan";
  const now = Date.now();

  let profileId: Id<"profiles"> | undefined;
  let memberRowId: Id<"memberDatabaseRows"> | undefined;
  let name = "";
  let nickname = "";
  let mlbbId: string | undefined;
  let mainRole = "Flex";
  let secondaryRole = "";
  let rank = "Unranked / Classic Player";
  let rankStars: number | undefined;
  let source = args.source;

  if (args.source === "profile") {
    if (!args.profileId) throw new ConvexError("Pilih profile dulu.");
    const profile = await ctx.db.get(args.profileId);
    if (!profile) throw new ConvexError("Profile tidak ditemukan.");
    if (profile.membershipDeactivatedAt) throw new ConvexError("Keanggotaan website dinonaktifkan.");
    profileId = args.profileId;
    nickname = resolvePublicDisplayName({
      approvedNickname: profile.ingameNicknameDisplay ?? profile.ingameNickname,
      plpUsername: profile.plpUsername,
      displayName: profile.displayName,
    });
    name = nickname;
    mlbbId = profile.mobileLegendId;
    mainRole = coercePlayerRole(roleOverride ?? profile.mainRole);
    rank = coercePlayerRank(profile.currentRank);
    rankStars = cleanRankStars(profile.currentRankStars, rank);
  } else if (args.source === "member_database") {
    if (!args.memberRowId) throw new ConvexError("Pilih member database dulu.");
    const row = await ctx.db.get(args.memberRowId);
    if (!row) throw new ConvexError("Member database tidak ditemukan.");
    if (row.status !== "claimed" && row.status !== "unclaimed") {
      throw new ConvexError("Member database ini tidak bisa ditambahkan.");
    }
    memberRowId = args.memberRowId;
    if (row.matchedProfileId) {
      profileId = row.matchedProfileId as Id<"profiles">;
      const matchedProfile = await ctx.db.get(profileId);
      if (matchedProfile?.membershipDeactivatedAt) throw new ConvexError("Keanggotaan website dinonaktifkan.");
    }
    const rowNickname = String(row.mlbbNickname ?? "").trim();
    const rowName = String(row.displayName ?? row.plpUsername ?? rowNickname).trim();
    name = rowName || rowNickname;
    nickname = rowNickname || rowName;
    mlbbId = cleanManualText(row.mlbbId, "MLBB ID", TEXT_MAX.mlbbId);
    mainRole = coercePlayerRole(roleOverride ?? row.role);
    rank = coercePlayerRank(row.rank);
    rankStars = cleanRankStars(row.rankStars, rank);
  } else {
    const normalized = normalizeAdminManualPlayerInput(args.manual ?? {});
    name = normalized.name;
    nickname = normalized.nickname;
    mlbbId = normalized.mlbbId;
    rank = normalized.rank;
    rankStars = normalized.rankStars;
    mainRole = normalized.mainRole;
    secondaryRole = normalized.secondaryRole;
    source = "admin_manual";
  }

  name = resolvePublicDisplayName({ displayName: name, legacyDisplayName: nickname });
  nickname = resolvePublicDisplayName({ approvedNickname: nickname, displayName: name });

  name = cleanRequiredManualText(name, "Nama player", TEXT_MAX.name);
  nickname = cleanRequiredManualText(nickname, "Nickname ML", TEXT_MAX.nickname);
  mlbbId = cleanManualText(mlbbId, "MLBB ID", TEXT_MAX.mlbbId);
  mainRole = coercePlayerRole(mainRole);
  rankStars = cleanRankStars(rankStars, rank);

  const roomPlayers = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  const validCount = roomPlayers.filter((player) => player.isValid).length;
  const decision = evaluateManualRoomPlayerAdd({
    candidate: {
      profileId: profileId ? String(profileId) : undefined,
      memberRowId: memberRowId ? String(memberRowId) : undefined,
      mlbbId,
      nickname,
    },
    existingPlayers: roomPlayers.map((player) => ({
      profileId: player.profileId ? String(player.profileId) : undefined,
      memberRowId: player.memberRowId ? String(player.memberRowId) : undefined,
      mlbbId: player.mlbbId,
      nickname: player.nickname,
    })),
    validCount,
    maxPlayers: room.maxPlayers,
    allowQuotaOverride: args.allowQuotaOverride === true,
  });
  if (decision.state === "duplicate" || decision.state === "quota_full") {
    throw new ConvexError(decision.reason);
  }

  const playerId = await ctx.db.insert("players", {
    name,
    nickname,
    mainRole,
    secondaryRole,
    rank,
    rankStars,
    status,
    isValid: true,
    roomId: room._id,
    roomCode: room.roomCode,
    createdAt: now,
    updatedAt: now,
    profileId,
    memberRowId,
    clerkUserId:
      args.source === "profile" && profileId
        ? (await ctx.db.get(profileId))?.clerkUserId
        : undefined,
    mlbbId,
    manualEntrySource: source,
    manualNote: note,
  });

  await ctx.db.insert("auditLogs", {
    roomId: room._id,
    action: "room_manual_player_added",
    actorLabel: session.label ?? "Admin",
    targetType: "player",
    targetId: String(playerId),
    targetLabel: safeManualCandidateLabel({ name, nickname, source, mlbbId }),
    before: undefined,
    after: decision.state === "override_allowed" ? decision.reason : undefined,
    createdAt: now,
  });

  return { playerId };
};
