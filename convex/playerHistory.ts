// Phase 10 — Calendar engagement tracking + Player history aggregation + Tournament Backfill.
import { v, ConvexError } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId, requireVerifiedMember } from "./authz";
import { SEED_DATA } from "./seedData";

// ---------------------------------------------------------------------------
// Phase 10 — Calendar engagement
// ---------------------------------------------------------------------------

export const logCalendarEngagement = mutation({
  args: {
    roomId: v.id("rooms"),
    format: v.union(v.literal("google"), v.literal("ics")),
  },
  handler: async (ctx, { roomId, format }) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    await ctx.db.insert("calendarEngagement", {
      clerkUserId,
      roomId,
      format,
      addedAt: Date.now(),
    });
    return null;
  },
});

export const getCalendarEngagementSummary = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("calendarEngagement").collect();
    const byFormat = { google: 0, ics: 0 };
    const uniqueUsers = new Set<string>();
    const byRoom = new Map<string, number>();
    for (const r of rows) {
      byFormat[r.format] += 1;
      uniqueUsers.add(r.clerkUserId);
      byRoom.set(r.roomId, (byRoom.get(r.roomId) ?? 0) + 1);
    }
    return {
      total: rows.length,
      uniqueUsers: uniqueUsers.size,
      byFormat,
      topRooms: [...byRoom.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([roomId, count]) => ({ roomId, count })),
    };
  },
});

// ---------------------------------------------------------------------------
// Phase 10 — Player history aggregation
// ---------------------------------------------------------------------------

export const getPlayerHistory = query({
  args: {},
  handler: async (ctx) => {
    const profile = await requireVerifiedMember(ctx, { allowMissing: true });
    if (!profile) {
      return {
        tournamentsParticipated: 0,
        tournamentsWon: 0,
        rsvpYesCount: 0,
        attendancePresentCount: 0,
        mostPlayedRole: null,
        tournamentHistory: [],
        matchHistory: [],
      };
    }
    const { clerkUserId } = profile;

    // 2. Fetch linked tournament and match history from tables
    const tournamentHistory = await ctx.db
      .query("playerTournamentHistory")
      .withIndex("by_profileId", (q) => q.eq("profileId", profile._id))
      .collect();

    const matchHistory = await ctx.db
      .query("playerMatchHistory")
      .withIndex("by_profileId", (q) => q.eq("profileId", profile._id))
      .collect();

    // 3. Keep old metrics calculation for backwards compatibility
    const tournamentsParticipated = tournamentHistory.length;
    const tournamentsWon = tournamentHistory.filter(
      (h) => h.placement === 1 || h.resultLabel === "Champion",
    ).length;

    // RSVP / attendance counts (Phase 3 / 8).
    const responses = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_clerkUserId_roomId", (q) => q.eq("clerkUserId", clerkUserId))
      .collect();
    const rsvpYesCount = responses.filter((r) => r.response === "yes").length;

    const attendanceRows = await ctx.db
      .query("matchAttendance")
      .withIndex("by_clerkUserId_roomId", (q) => q.eq("clerkUserId", clerkUserId))
      .collect();
    const attendancePresentCount = attendanceRows.filter(
      (a) => a.status === "present" || a.status === "late",
    ).length;

    // Most-played role: count role frequency from history.
    const roleCounts = new Map<string, number>();
    for (const h of tournamentHistory) {
      const role = h.role;
      if (role) {
        roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
      }
    }
    let mostPlayedRole: string | null = null;
    let max = 0;
    for (const [role, count] of roleCounts) {
      if (count > max) {
        max = count;
        mostPlayedRole = role;
      }
    }

    return {
      tournamentsParticipated,
      tournamentsWon,
      rsvpYesCount,
      attendancePresentCount,
      mostPlayedRole,
      tournamentHistory: tournamentHistory.sort((a, b) => b.createdAt - a.createdAt),
      matchHistory: matchHistory.sort((a, b) => (b.matchDate ?? 0) - (a.matchDate ?? 0)),
    };
  },
});

export const DEFAULT_HISTORY_PAGE_SIZE = 20;
export const MAX_HISTORY_PAGE_SIZE = 50;

type HistoryType = "tournament" | "match";
type HistoryCursor = {
  version: 1;
  timestamp: number;
  type: HistoryType;
  deterministicKey: string;
};
type HistoryCandidate = {
  key: string;
  type: HistoryType;
  timestamp: number;
  deterministicKey: string;
  data: Record<string, unknown>;
};

function encodeHistoryCursor(cursor: HistoryCursor): string {
  return Array.from(encodeURIComponent(JSON.stringify(cursor)))
    .map((character) => character.charCodeAt(0).toString(16).padStart(2, "0"))
    .join("");
}

function decodeHistoryCursor(value: string | undefined): HistoryCursor | null {
  if (!value) return null;
  let parsed: Partial<HistoryCursor>;
  try {
    if (value.length > 4_096 || value.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(value)) {
      throw new ConvexError("Cursor History tidak valid.");
    }
    let encoded = "";
    for (let index = 0; index < value.length; index += 2) {
      encoded += String.fromCharCode(Number.parseInt(value.slice(index, index + 2), 16));
    }
    parsed = JSON.parse(decodeURIComponent(encoded)) as Partial<HistoryCursor>;
  } catch {
    throw new ConvexError("Cursor History tidak valid.");
  }
  if (
    parsed.version !== 1 ||
    !Number.isFinite(parsed.timestamp) ||
    (parsed.type !== "tournament" && parsed.type !== "match") ||
    typeof parsed.deterministicKey !== "string" ||
    parsed.deterministicKey.length === 0 ||
    parsed.deterministicKey.length > 500
  ) {
    throw new ConvexError("Cursor History tidak valid.");
  }
  return parsed as HistoryCursor;
}

async function tournamentCandidates(
  ctx: QueryCtx,
  profileId: Id<"profiles">,
  cursor: HistoryCursor | null,
  take: number,
) {
  if (!cursor) {
    return await ctx.db
      .query("playerTournamentHistory")
      .withIndex("by_profileId_createdAt_deterministicKey", (q) => q.eq("profileId", profileId))
      .order("desc")
      .take(take);
  }
  const sameTimestamp =
    cursor.type === "tournament"
      ? await ctx.db
          .query("playerTournamentHistory")
          .withIndex("by_profileId_createdAt_deterministicKey", (q) =>
            q
              .eq("profileId", profileId)
              .eq("createdAt", cursor.timestamp)
              .lt("deterministicKey", cursor.deterministicKey),
          )
          .order("desc")
          .take(take)
      : [];
  const older = await ctx.db
    .query("playerTournamentHistory")
    .withIndex("by_profileId_createdAt_deterministicKey", (q) =>
      q.eq("profileId", profileId).lt("createdAt", cursor.timestamp),
    )
    .order("desc")
    .take(take);
  return [...sameTimestamp, ...older];
}

async function matchCandidates(
  ctx: QueryCtx,
  profileId: Id<"profiles">,
  cursor: HistoryCursor | null,
  take: number,
) {
  if (!cursor) {
    return await ctx.db
      .query("playerMatchHistory")
      .withIndex("by_profileId_createdAt_deterministicKey", (q) => q.eq("profileId", profileId))
      .order("desc")
      .take(take);
  }
  const sameTimestamp = await ctx.db
    .query("playerMatchHistory")
    .withIndex("by_profileId_createdAt_deterministicKey", (q) => {
      const same = q.eq("profileId", profileId).eq("createdAt", cursor.timestamp);
      return cursor.type === "match" ? same.lt("deterministicKey", cursor.deterministicKey) : same;
    })
    .order("desc")
    .take(take);
  const older = await ctx.db
    .query("playerMatchHistory")
    .withIndex("by_profileId_createdAt_deterministicKey", (q) =>
      q.eq("profileId", profileId).lt("createdAt", cursor.timestamp),
    )
    .order("desc")
    .take(take);
  return [...sameTimestamp, ...older];
}

const typeRank = (type: HistoryType) => (type === "tournament" ? 0 : 1);
const compareTextDescending = (left: string, right: string) =>
  left === right ? 0 : left > right ? -1 : 1;

function compareHistoryCandidates(left: HistoryCandidate, right: HistoryCandidate) {
  return (
    right.timestamp - left.timestamp ||
    typeRank(left.type) - typeRank(right.type) ||
    compareTextDescending(left.deterministicKey, right.deterministicKey)
  );
}

function followsCursor(candidate: HistoryCandidate, cursor: HistoryCursor | null) {
  if (!cursor) return true;
  return (
    compareHistoryCandidates(candidate, {
      key: cursor.deterministicKey,
      type: cursor.type,
      timestamp: cursor.timestamp,
      deterministicKey: cursor.deterministicKey,
      data: {},
    }) > 0
  );
}

type CanonicalLifecycle =
  | "registered"
  | "upcoming"
  | "ready"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "archived";

function canonicalTournamentLifecycle(status: string): CanonicalLifecycle {
  if (status === "archived") return "archived";
  if (status === "completed") return "completed";
  if (status === "ongoing") return "ongoing";
  if (status === "ready") return "ready";
  return "upcoming";
}

function isoTimestamp(value?: string) {
  if (!value) return undefined;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

function profileDisplayName(profile: Doc<"profiles">) {
  return (
    profile.ingameNicknameDisplay?.trim() ||
    profile.plpUsername?.trim() ||
    profile.displayName?.trim() ||
    profile.whatsappName.trim() ||
    profile.ingameNickname
  );
}

async function ownedRoomPlayers(ctx: QueryCtx, profile: Doc<"profiles">) {
  const [byClerk, byProfile] = await Promise.all([
    ctx.db
      .query("players")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))
      .collect(),
    ctx.db
      .query("players")
      .withIndex("by_profileId", (q) => q.eq("profileId", profile._id))
      .collect(),
  ]);
  return [
    ...new Map([...byClerk, ...byProfile].map((player) => [String(player._id), player])).values(),
  ];
}

function explicitTeamKeys(player: Doc<"players">) {
  return [player.registeredTeamName, player.teamName].flatMap((name) =>
    name?.trim() ? [name.trim().toLowerCase()] : [],
  );
}

function tournamentOutcome(
  tournament: Doc<"tournaments">,
  participantId: Id<"tournamentParticipants">,
  matches: Doc<"tournamentMatches">[],
) {
  if (tournament.championParticipantId === participantId) {
    return { placement: 1, resultLabel: "Champion", achievementLabels: ["Champion"] };
  }
  if (tournament.status !== "completed") {
    return { placement: undefined, resultLabel: undefined, achievementLabels: [] as string[] };
  }
  const final = matches
    .filter(
      (match) =>
        match.status === "finished" &&
        !match.nextMatchKey &&
        match.winnerParticipantId === tournament.championParticipantId,
    )
    .sort((left, right) => right.round - left.round || right.matchNumber - left.matchNumber)[0];
  return final?.loserParticipantId === participantId
    ? { placement: 2, resultLabel: "Runner-up", achievementLabels: ["Runner-up"] }
    : { placement: undefined, resultLabel: "Participant", achievementLabels: [] as string[] };
}

async function canonicalHistoryCandidates(ctx: QueryCtx, profile: Doc<"profiles">) {
  const [directParticipants, players] = await Promise.all([
    ctx.db
      .query("tournamentParticipants")
      .withIndex("by_sourceProfileId", (q) => q.eq("sourceProfileId", profile._id))
      .collect(),
    ownedRoomPlayers(ctx, profile),
  ]);
  const ownedParticipants = new Map<string, Doc<"tournamentParticipants">>();
  for (const participant of directParticipants) {
    if (participant.status === "selected")
      ownedParticipants.set(String(participant._id), participant);
  }

  const playersByRoom = new Map<string, Doc<"players">[]>();
  for (const player of players) {
    if (!player.roomId) continue;
    const key = String(player.roomId);
    playersByRoom.set(key, [...(playersByRoom.get(key) ?? []), player]);
  }
  for (const [roomId, roomPlayers] of playersByRoom) {
    const tournaments = await ctx.db
      .query("tournaments")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId as Id<"rooms">))
      .collect();
    const teamKeys = new Set(roomPlayers.flatMap(explicitTeamKeys));
    if (teamKeys.size === 0) continue;
    for (const tournament of tournaments) {
      if (tournament.participantMode !== "team") continue;
      const participants = await ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
        .collect();
      for (const participant of participants) {
        const sourceTeam = participant.sourceTeamName?.trim().toLowerCase();
        if (participant.status === "selected" && sourceTeam && teamKeys.has(sourceTeam)) {
          ownedParticipants.set(String(participant._id), participant);
        }
      }
    }
  }

  const groupedByTournament = new Map<string, Doc<"tournamentParticipants">[]>();
  for (const participant of ownedParticipants.values()) {
    const key = String(participant.tournamentId);
    groupedByTournament.set(key, [...(groupedByTournament.get(key) ?? []), participant]);
  }

  const candidates: HistoryCandidate[] = [];
  const tournamentIds = new Set<string>();
  const matchIds = new Set<string>();
  const linkedRoomIds = new Set<string>();
  for (const participants of groupedByTournament.values()) {
    // Multiple owner relations inside one tournament are ambiguous; fail closed.
    if (participants.length !== 1) continue;
    const participant = participants[0];
    const tournament = await ctx.db.get(participant.tournamentId);
    if (!tournament) continue;
    const room = await ctx.db.get(tournament.roomId);
    if (!room) continue;
    const [allParticipants, stages, matches] = await Promise.all([
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
        .collect(),
      ctx.db
        .query("tournamentStages")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
        .collect(),
      ctx.db
        .query("tournamentMatches")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
        .collect(),
    ]);
    const participantMap = new Map(allParticipants.map((row) => [String(row._id), row]));
    const stageMap = new Map(stages.map((stage) => [String(stage._id), stage]));
    const eventAt =
      isoTimestamp(room.matchAt) ??
      tournament.completedAt ??
      tournament.startedAt ??
      participant.createdAt ??
      tournament.createdAt;
    const key = `tournament:${tournament._id}:profile:${profile._id}`;
    const outcome = tournamentOutcome(tournament, participant._id, matches);
    candidates.push({
      key,
      type: "tournament",
      timestamp: eventAt,
      deterministicKey: key,
      data: {
        _id: key,
        source: "canonical",
        tournamentId: tournament._id,
        roomCode: room.roomCode,
        roomTitle: room.title,
        tournamentName: tournament.name?.trim() || room.title || "Tournament PLP",
        seasonLabel: tournament.participantMode === "individual" ? "Individual" : "Team",
        participantMode: tournament.participantMode,
        participantStatus: participant.status,
        lifecycle: canonicalTournamentLifecycle(tournament.status),
        teamName: participant.displayName?.trim() || profileDisplayName(profile),
        rosterSnapshot: [],
        playerNameSnapshot: participant.displayName?.trim() || profileDisplayName(profile),
        mlbbNicknameSnapshot: profile.ingameNicknameDisplay ?? profile.ingameNickname,
        role: tournament.participantMode === "individual" ? profile.mainRole : undefined,
        seed: participant.seed,
        placement: outcome.placement,
        resultLabel: outcome.resultLabel,
        achievementLabels: outcome.achievementLabels,
        eventAt,
        createdAt: eventAt,
      },
    });
    tournamentIds.add(String(tournament._id));
    linkedRoomIds.add(String(room._id));

    for (const match of matches) {
      const isA = match.participantAId === participant._id;
      const isB = match.participantBId === participant._id;
      if (!isA && !isB) continue;
      const opponentId = isA ? match.participantBId : match.participantAId;
      const opponent = opponentId ? participantMap.get(String(opponentId)) : undefined;
      const won = match.winnerParticipantId === participant._id;
      const lost = match.loserParticipantId === participant._id;
      const result =
        match.status === "bye"
          ? "bye"
          : match.status !== "finished"
            ? "scheduled"
            : won
              ? "win"
              : lost
                ? "loss"
                : "draw";
      const matchKey = `match:${match._id}:profile:${profile._id}`;
      const advanced =
        (won && Boolean(match.nextMatchKey)) || (lost && Boolean(match.loserNextMatchKey));
      candidates.push({
        key: matchKey,
        type: "match",
        timestamp: eventAt,
        deterministicKey: matchKey,
        data: {
          _id: matchKey,
          source: "canonical",
          tournamentId: tournament._id,
          tournamentName: tournament.name,
          roomCode: room.roomCode,
          matchId: match._id,
          participantMode: tournament.participantMode,
          teamName: participant.displayName?.trim() || profileDisplayName(profile),
          opponentTeamName: opponent?.displayName?.trim() || "Menunggu lawan",
          roundLabel: `${stageMap.get(String(match.stageId))?.name ?? "Stage"} · Round ${match.round}`,
          bracketStage: match.bracketSection,
          matchStatus: match.status,
          stageStatus: stageMap.get(String(match.stageId))?.status,
          matchDate: eventAt,
          scoreFor: isA ? match.scoreA : match.scoreB,
          scoreAgainst: isA ? match.scoreB : match.scoreA,
          result,
          advanced,
          bestOf: match.bestOf,
          createdAt: match.createdAt,
        },
      });
      matchIds.add(String(match._id));
    }
  }

  for (const [roomId, roomPlayers] of playersByRoom) {
    if (linkedRoomIds.has(roomId)) continue;
    const player = [...roomPlayers].sort(
      (left, right) =>
        Number(right.isValid !== false) - Number(left.isValid !== false) ||
        (right.updatedAt ?? 0) - (left.updatedAt ?? 0) ||
        String(left._id).localeCompare(String(right._id)),
    )[0];
    const room = await ctx.db.get(roomId as Id<"rooms">);
    if (!room) continue;
    const eventAt = isoTimestamp(room.matchAt) ?? player.createdAt ?? room.createdAt;
    const key = `room:${room._id}:profile:${profile._id}`;
    const lifecycle: CanonicalLifecycle =
      player.isValid === false
        ? "cancelled"
        : room.status === "Archived"
          ? "archived"
          : room.status === "Finished"
            ? "completed"
            : "registered";
    candidates.push({
      key,
      type: "tournament",
      timestamp: eventAt,
      deterministicKey: key,
      data: {
        _id: key,
        source: "canonical",
        tournamentId: room._id,
        roomCode: room.roomCode,
        roomTitle: room.title,
        tournamentName: room.title,
        seasonLabel: "Room Registration",
        participantMode: "room",
        participantStatus: player.isValid === false ? "withdrawn" : "registered",
        lifecycle,
        teamName: player.teamName?.trim() || profileDisplayName(profile),
        rosterSnapshot: [],
        playerNameSnapshot: profileDisplayName(profile),
        mlbbNicknameSnapshot: profile.ingameNicknameDisplay ?? profile.ingameNickname,
        role: player.assignedRole ?? player.mainRole,
        achievementLabels: [],
        eventAt,
        createdAt: eventAt,
      },
    });
    tournamentIds.add(String(room._id));
  }
  return { candidates, tournamentIds, matchIds };
}

export const getPlayerHistoryPage = query({
  args: {
    cursor: v.optional(v.string()),
    limit: v.optional(v.number()),
    // Deprecated compatibility input. Authorization always comes from ctx.auth.
    clerkUserId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const profile = await requireVerifiedMember(ctx, { allowMissing: true });
    if (!profile) return { items: [], nextCursor: null, hasMore: false };
    const cursor = decodeHistoryCursor(args.cursor);
    const limit = Math.min(
      Math.max(Math.trunc(args.limit ?? DEFAULT_HISTORY_PAGE_SIZE), 1),
      MAX_HISTORY_PAGE_SIZE,
    );
    const canonical = await canonicalHistoryCandidates(ctx, profile);
    const visibleCanonical = canonical.candidates.filter((candidate) =>
      followsCursor(candidate, cursor),
    );
    const take = limit + canonical.tournamentIds.size + canonical.matchIds.size + 1;
    const [tournaments, matches] = await Promise.all([
      tournamentCandidates(ctx, profile._id, cursor, take),
      matchCandidates(ctx, profile._id, cursor, take),
    ]);
    const candidates: HistoryCandidate[] = [
      ...visibleCanonical,
      ...tournaments
        .filter((row) => !canonical.tournamentIds.has(row.tournamentId))
        .map((row) => ({
          key: `tournament:${row._id}`,
          type: "tournament" as const,
          timestamp: row.createdAt,
          deterministicKey: row.deterministicKey,
          data: {
            _id: row._id,
            source: "legacy",
            tournamentId: row.tournamentId,
            roomCode: row.roomCode,
            tournamentName: row.tournamentName,
            seasonLabel: row.seasonLabel,
            teamName: row.teamName,
            rosterSnapshot: row.rosterSnapshot,
            playerNameSnapshot: row.playerNameSnapshot,
            mlbbNicknameSnapshot: row.mlbbNicknameSnapshot,
            mlbbIdSnapshot: row.mlbbIdSnapshot,
            role: row.role,
            placement: row.placement,
            resultLabel: row.resultLabel,
            achievementLabels: row.achievementLabels,
            createdAt: row.createdAt,
          },
        })),
      ...matches
        .filter((row) => !canonical.matchIds.has(row.matchId))
        .map((row) => ({
          key: `match:${row._id}`,
          type: "match" as const,
          timestamp: row.createdAt,
          deterministicKey: row.deterministicKey,
          data: {
            _id: row._id,
            source: "legacy",
            tournamentId: row.tournamentId,
            roomCode: row.roomCode,
            matchId: row.matchId,
            teamName: row.teamName,
            opponentTeamName: row.opponentTeamName,
            roundLabel: row.roundLabel,
            bracketStage: row.bracketStage,
            matchDate: row.matchDate,
            scoreFor: row.scoreFor,
            scoreAgainst: row.scoreAgainst,
            result: row.result,
            bestOf: row.bestOf,
            createdAt: row.createdAt,
          },
        })),
    ].sort(compareHistoryCandidates);
    const hasMore = candidates.length > limit;
    const page = candidates.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(({ deterministicKey: _sortKey, ...item }) => item),
      nextCursor:
        hasMore && last
          ? encodeHistoryCursor({
              version: 1,
              timestamp: last.timestamp,
              type: last.type,
              deterministicKey: last.deterministicKey,
            })
          : null,
      hasMore,
    };
  },
});

// ---------------------------------------------------------------------------
// Phase 10 — Backfill Tournament History (Idempotent + Dry Run support)
// ---------------------------------------------------------------------------

const getTournamentSourceData = async (ctx: any, roomCode: string) => {
  const dbRoom = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
    .first();
  const dbBracket = dbRoom
    ? await ctx.db
        .query("brackets")
        .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
        .first()
    : null;
  const dbPlayers = dbRoom
    ? await ctx.db
        .query("players")
        .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
        .collect()
    : [];
  const dbMatches = dbRoom
    ? await ctx.db
        .query("bracketMatches")
        .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
        .collect()
    : [];

  const seedRoom = SEED_DATA.rooms.find((r) => r.roomCode === roomCode);
  const seedBracket = SEED_DATA.brackets.find((b) => b.roomCode === roomCode);
  const seedPlayers = SEED_DATA.players.filter((p) => p.roomCode === roomCode);
  const seedMatches = SEED_DATA.matches.filter((m) => m.roomCode === roomCode);

  const dbIsFinished = dbRoom?.status === "Finished" && dbBracket?.status === "Finished";
  const seedIsFinished = seedRoom?.status === "Finished" && seedBracket?.status === "Finished";

  if (dbRoom && (dbIsFinished || !seedIsFinished)) {
    return {
      room: dbRoom,
      bracket: dbBracket,
      players: dbPlayers,
      matches: dbMatches,
      source: "database",
    };
  } else if (seedRoom) {
    return {
      room: seedRoom,
      bracket: seedBracket,
      players: seedPlayers,
      matches: seedMatches,
      source: "seed",
    };
  }
  return null;
};

interface TeamPlacement {
  placement?: number | string;
  resultLabel?: string;
  achievementLabels: string[];
}

function calculatePlacements(matches: any[], bracket: any): Record<string, TeamPlacement> {
  const placements: Record<string, TeamPlacement> = {};

  const champion = bracket?.championTeamName;
  if (champion) {
    placements[champion] = {
      placement: 1,
      resultLabel: "Champion",
      achievementLabels: ["Champion"],
    };
  }

  const finishedMatches = matches.filter((m) => m.status === "Finished");
  if (finishedMatches.length > 0) {
    let finalMatch = finishedMatches.find((m) => m.bracketSection === "grand_final");
    if (!finalMatch) {
      const maxRound = Math.max(...finishedMatches.map((m) => m.round || 0));
      finalMatch = finishedMatches.find((m) => m.round === maxRound && !m.nextMatchId);
    }

    if (finalMatch) {
      const winner = finalMatch.winnerTeamName;
      const loser = finalMatch.teamAName === winner ? finalMatch.teamBName : finalMatch.teamAName;

      if (winner) {
        placements[winner] = {
          placement: 1,
          resultLabel: "Champion",
          achievementLabels: ["Champion"],
        };
      }
      if (loser) {
        placements[loser] = {
          placement: 2,
          resultLabel: "Runner-up",
          achievementLabels: ["Runner-up"],
        };
      }

      const finalRound = finalMatch.round || 1;
      const semiRoundMatches = finishedMatches.filter(
        (m) => m.round === finalRound - 1 && m.nextMatchId === finalMatch?._id,
      );
      for (const m of semiRoundMatches) {
        const loserOfSemi = m.winnerTeamName === m.teamAName ? m.teamBName : m.teamAName;
        if (loserOfSemi && loserOfSemi !== winner && loserOfSemi !== loser) {
          placements[loserOfSemi] = {
            placement: 3,
            resultLabel: "Semifinalist",
            achievementLabels: ["Semifinalist"],
          };
        }
      }
    }
  }

  // Hardcode season 2 runner-up just in case
  if (bracket?.roomCode === "pakloginpakseason2" && !placements["Arisan Roamer"]) {
    placements["Arisan Roamer"] = {
      placement: 2,
      resultLabel: "Runner-up",
      achievementLabels: ["Runner-up"],
    };
  }

  return placements;
}

export const adminBackfillTournamentHistory = mutation({
  args: {
    adminToken: v.string(),
    dryRun: v.optional(v.boolean()),
    roomCode: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, dryRun = false, roomCode }) => {
    await requireAdmin(ctx, adminToken);

    const roomCodes = roomCode ? [roomCode] : ["afterbedtimemabar", "pakloginpakseason2"];
    const allProfiles = await ctx.db.query("profiles").collect();

    const report = {
      dryRun,
      processedRooms: [] as string[],
      tournaments: { created: 0, updated: 0, skipped: 0 },
      matches: { created: 0, updated: 0, skipped: 0 },
      logs: [] as string[],
    };

    for (const code of roomCodes) {
      const sourceData = await getTournamentSourceData(ctx, code);
      if (!sourceData) {
        report.logs.push(`No tournament data found for room code: ${code}`);
        continue;
      }

      const { room, bracket, players, matches, source } = sourceData;
      report.processedRooms.push(code);
      report.logs.push(
        `Processing room ${code} (Title: "${room.title}") from ${source}. Found ${players.length} players and ${matches.length} matches.`,
      );

      const placements = calculatePlacements(matches, bracket);

      for (const player of players) {
        // Identity Matching
        let matchedProfile: any = null;

        if (player.profileId) {
          matchedProfile = allProfiles.find((p) => p._id === player.profileId);
        }
        if (!matchedProfile && player.clerkUserId) {
          matchedProfile = allProfiles.find((p) => p.clerkUserId === player.clerkUserId);
        }
        if (!matchedProfile && player.mlbbId) {
          matchedProfile = allProfiles.find((p) => p.mobileLegendId === player.mlbbId);
        }
        if (!matchedProfile && player.nickname) {
          const norm = player.nickname.trim().toLowerCase();
          const matchedProfiles = allProfiles.filter(
            (p: any) => p.ingameNickname?.trim().toLowerCase() === norm,
          );
          if (matchedProfiles.length === 1) {
            matchedProfile = matchedProfiles[0];
          }
        }

        const profileId = matchedProfile?._id;
        const clerkUserId = matchedProfile?.clerkUserId;
        let memberId = undefined;
        if (clerkUserId) {
          const memberRow = await ctx.db
            .query("memberDatabaseRows")
            .withIndex("by_matchedClerkUserId", (q: any) => q.eq("matchedClerkUserId", clerkUserId))
            .first();
          memberId = memberRow?._id;
        }

        // Construct tournament history entry
        const teamName = player.teamName || "No Team";
        const teammates = players.filter(
          (p: any) => p.teamName === teamName && p.nickname !== player.nickname,
        );
        const rosterSnapshot = teammates.map((t: any) => t.nickname);

        const placementInfo = placements[teamName] || {
          placement: undefined,
          resultLabel: "Participant",
          achievementLabels: [],
        };

        const achievements = [...(placementInfo.achievementLabels || [])];
        if (player.isCaptain) {
          achievements.push("Captain");
        }

        // Check if player had MVP in matches
        const mvpCount = matches.filter(
          (m: any) => m.mvpPlayerId === player._id || m.mvpPlayerId === player.clerkUserId,
        ).length;
        if (mvpCount > 0) {
          achievements.push(`${mvpCount}x Match MVP`);
        }

        // Hardcode specific badges from production
        const pNickNorm = player.nickname?.trim().toLowerCase();
        if (code === "pakloginpakseason2" && pNickNorm === "sheren12") {
          achievements.push("MVP Season 2");
        }
        if (code === "afterbedtimemabar" && pNickNorm === "senjatarahasia") {
          achievements.push("S1 Final MVP");
        }

        const tournamentId = room._id || `mock_t_${code}`;
        const tDeterministicKey = `${tournamentId}_${profileId ? `profile_${profileId}` : `nick_${player.nickname.trim().toLowerCase()}`}`;

        const tournamentDoc = {
          profileId,
          memberId,
          clerkUserId,
          tournamentId,
          roomCode: code,
          tournamentName: room.title,
          seasonLabel: code === "pakloginpakseason2" ? "Season 2" : "Turnamen 1",
          teamName,
          rosterSnapshot,
          playerNameSnapshot: player.name || player.nickname,
          mlbbNicknameSnapshot: player.nickname,
          mlbbIdSnapshot: player.mlbbId,
          role: player.assignedRole || player.mainRole,
          placement: placementInfo.placement,
          resultLabel: placementInfo.resultLabel,
          achievementLabels: achievements,
          createdAt: room.createdAt || Date.now(),
          updatedAt: Date.now(),
          source,
          deterministicKey: tDeterministicKey,
          adminReviewStatus: profileId ? ("linked" as const) : ("unknown" as const),
        };

        // Query existing tournament history row
        const existingT = await ctx.db
          .query("playerTournamentHistory")
          .withIndex("by_deterministicKey", (q) => q.eq("deterministicKey", tDeterministicKey))
          .first();

        if (existingT) {
          let hasChanged = false;
          for (const key of Object.keys(tournamentDoc) as Array<keyof typeof tournamentDoc>) {
            if (key === "updatedAt") continue;
            if (JSON.stringify(existingT[key]) !== JSON.stringify(tournamentDoc[key])) {
              hasChanged = true;
              break;
            }
          }
          if (hasChanged) {
            report.tournaments.updated++;
            if (!dryRun) {
              await ctx.db.patch(existingT._id, tournamentDoc);
            }
          } else {
            report.tournaments.skipped++;
          }
        } else {
          report.tournaments.created++;
          if (!dryRun) {
            await ctx.db.insert("playerTournamentHistory", tournamentDoc);
          }
        }

        // Process Match History for matches played by this team
        const teamMatches = matches.filter(
          (m: any) => m.teamAName === teamName || m.teamBName === teamName,
        );

        for (const m of teamMatches) {
          if (m.status !== "Finished") continue;

          const isTeamA = m.teamAName === teamName;
          const opponentTeamName = isTeamA ? m.teamBName : m.teamAName;
          const scoreFor = isTeamA ? (m.teamAScore ?? 0) : (m.teamBScore ?? 0);
          const scoreAgainst = isTeamA ? (m.teamBScore ?? 0) : (m.teamAScore ?? 0);

          let result: "win" | "loss" | "draw" = "draw";
          if (m.winnerTeamName === teamName) result = "win";
          else if (m.winnerTeamName === opponentTeamName) result = "loss";

          const matchId = m._id || `mock_m_${m.matchNumber || m.id}`;
          const mDeterministicKey = `${matchId}_${profileId ? `profile_${profileId}` : `nick_${player.nickname.trim().toLowerCase()}`}`;

          const matchDoc = {
            profileId,
            memberId,
            clerkUserId,
            tournamentId,
            roomCode: code,
            matchId,
            teamName,
            opponentTeamName,
            roundLabel: `Round ${m.round}`,
            bracketStage: m.bracketSection || "winner",
            matchDate: m.matchTime ? new Date(m.matchTime).getTime() : undefined,
            scoreFor,
            scoreAgainst,
            result,
            createdAt: m._creationTime || Date.now(),
            updatedAt: Date.now(),
            deterministicKey: mDeterministicKey,
          };

          const existingM = await ctx.db
            .query("playerMatchHistory")
            .withIndex("by_deterministicKey", (q) => q.eq("deterministicKey", mDeterministicKey))
            .first();

          if (existingM) {
            let hasChanged = false;
            for (const key of Object.keys(matchDoc) as Array<keyof typeof matchDoc>) {
              if (key === "updatedAt") continue;
              if (JSON.stringify(existingM[key]) !== JSON.stringify(matchDoc[key])) {
                hasChanged = true;
                break;
              }
            }
            if (hasChanged) {
              report.matches.updated++;
              if (!dryRun) {
                await ctx.db.patch(existingM._id, matchDoc);
              }
            } else {
              report.matches.skipped++;
            }
          } else {
            report.matches.created++;
            if (!dryRun) {
              await ctx.db.insert("playerMatchHistory", matchDoc);
            }
          }
        }
      }
    }

    report.logs.push(
      `Backfill completed: Tournaments - Created: ${report.tournaments.created}, Updated: ${report.tournaments.updated}, Skipped: ${report.tournaments.skipped}`,
    );
    report.logs.push(
      `Matches - Created: ${report.matches.created}, Updated: ${report.matches.updated}, Skipped: ${report.matches.skipped}`,
    );

    return report;
  },
});

// ---------------------------------------------------------------------------
// Admin Review & Manual Linking Mutations
// ---------------------------------------------------------------------------

export const getUnmatchedPlayers = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);

    // Fetch unmatched history records
    const unmatched = await ctx.db
      .query("playerTournamentHistory")
      .withIndex("by_adminReviewStatus", (q) => q.eq("adminReviewStatus", "unknown"))
      .collect();

    // Fetch all profiles for search/dropdown binding options
    const profiles = await ctx.db.query("profiles").collect();

    return {
      unmatched: unmatched.map((u) => ({
        id: u._id,
        tournamentName: u.tournamentName,
        seasonLabel: u.seasonLabel,
        teamName: u.teamName,
        mlbbNickname: u.mlbbNicknameSnapshot,
        playerName: u.playerNameSnapshot,
        role: u.role,
        matchStatus: u.adminReviewStatus ?? "unknown",
        diagnosticReason: u.adminReviewNote ?? "No matching profile.",
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      })),
      profiles: profiles.map((p) => ({
        id: p._id,
        displayName: p.displayName,
        ingameNickname: p.ingameNickname,
      })),
    };
  },
});

export const linkUnmatchedPlayer = mutation({
  args: {
    adminToken: v.string(),
    historyId: v.id("playerTournamentHistory"),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, { adminToken, historyId, profileId }) => {
    await requireAdmin(ctx, adminToken);

    const history = await ctx.db.get(historyId);
    if (!history) throw new ConvexError("History record not found");

    const profile = await ctx.db.get(profileId);
    if (!profile) throw new ConvexError("Profile not found");
    if (history.profileId === profileId && history.adminReviewStatus === "linked") {
      throw new ConvexError("History record sudah terhubung ke profil ini.");
    }

    const clerkUserId = profile.clerkUserId;
    let memberId = undefined;
    if (clerkUserId) {
      const memberRow = await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_matchedClerkUserId", (q: any) => q.eq("matchedClerkUserId", clerkUserId))
        .first();
      memberId = memberRow?._id;
    }

    // Update the tournament history record
    const newTournamentKey = `${history.tournamentId}_profile_${profileId}`;
    await ctx.db.patch(historyId, {
      profileId,
      clerkUserId,
      memberId,
      adminReviewStatus: "linked",
      deterministicKey: newTournamentKey,
      updatedAt: Date.now(),
    });

    // Find and update match history records
    const suffix = `_nick_${history.mlbbNicknameSnapshot.trim().toLowerCase()}`;
    const allMatches = await ctx.db.query("playerMatchHistory").collect();
    const myMatches = allMatches.filter(
      (m: any) => m.tournamentId === history.tournamentId && m.deterministicKey.endsWith(suffix),
    );

    for (const m of myMatches) {
      const newMatchKey = `${m.matchId}_profile_${profileId}`;
      await ctx.db.patch(m._id, {
        profileId,
        clerkUserId,
        memberId,
        deterministicKey: newMatchKey,
        updatedAt: Date.now(),
      });
    }

    return { ok: true, affectedCount: 1 + myMatches.length };
  },
});

export const ignoreUnmatchedPlayer = mutation({
  args: {
    adminToken: v.string(),
    historyId: v.id("playerTournamentHistory"),
  },
  handler: async (ctx, { adminToken, historyId }) => {
    await requireAdmin(ctx, adminToken);

    const history = await ctx.db.get(historyId);
    if (!history) throw new ConvexError("History record not found");
    if (history.adminReviewStatus === "ignored") {
      throw new ConvexError("History record sudah diabaikan.");
    }

    await ctx.db.patch(historyId, {
      adminReviewStatus: "ignored",
      updatedAt: Date.now(),
    });

    return { ok: true, affectedCount: 1 };
  },
});
