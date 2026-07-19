// Phase 10 — Calendar engagement tracking + Player history aggregation + Tournament Backfill.
import { v, ConvexError } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";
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
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    // 1. Fetch user's profile
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .first();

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
      (h) => h.placement === 1 || h.resultLabel === "Champion"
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
      (a) => a.status === "present" || a.status === "late"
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

export const getPlayerHistoryPage = query({
  args: {
    cursor: v.optional(v.string()),
    limit: v.optional(v.number()),
    // Deprecated compatibility input. Authorization always comes from ctx.auth.
    clerkUserId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const cursor = decodeHistoryCursor(args.cursor);
    const limit = Math.min(
      Math.max(Math.trunc(args.limit ?? DEFAULT_HISTORY_PAGE_SIZE), 1),
      MAX_HISTORY_PAGE_SIZE,
    );
    const profiles = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .take(2);
    if (profiles.length === 0) return { items: [], nextCursor: null, hasMore: false };
    if (profiles.length !== 1) throw new ConvexError("Linkage profile History ambigu.");
    const profile = profiles[0];

    const take = limit + 1;
    const [tournaments, matches] = await Promise.all([
      tournamentCandidates(ctx, profile._id, cursor, take),
      matchCandidates(ctx, profile._id, cursor, take),
    ]);
    const candidates: HistoryCandidate[] = [
      ...tournaments.map((row) => ({
        key: `tournament:${row._id}`,
        type: "tournament" as const,
        timestamp: row.createdAt,
        deterministicKey: row.deterministicKey,
        data: {
          _id: row._id,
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
      ...matches.map((row) => ({
        key: `match:${row._id}`,
        type: "match" as const,
        timestamp: row.createdAt,
        deterministicKey: row.deterministicKey,
        data: {
          _id: row._id,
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
    ].sort(
      (left, right) =>
        right.timestamp - left.timestamp ||
        typeRank(left.type) - typeRank(right.type) ||
        compareTextDescending(left.deterministicKey, right.deterministicKey),
    );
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
        (m) => m.round === finalRound - 1 && m.nextMatchId === finalMatch?._id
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
        `Processing room ${code} (Title: "${room.title}") from ${source}. Found ${players.length} players and ${matches.length} matches.`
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
          const matchedProfiles = allProfiles.filter((p: any) => p.ingameNickname?.trim().toLowerCase() === norm);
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
        const teammates = players.filter((p: any) => p.teamName === teamName && p.nickname !== player.nickname);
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
        const mvpCount = matches.filter((m: any) => m.mvpPlayerId === player._id || m.mvpPlayerId === player.clerkUserId).length;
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
          (m: any) => m.teamAName === teamName || m.teamBName === teamName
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

    report.logs.push(`Backfill completed: Tournaments - Created: ${report.tournaments.created}, Updated: ${report.tournaments.updated}, Skipped: ${report.tournaments.skipped}`);
    report.logs.push(`Matches - Created: ${report.matches.created}, Updated: ${report.matches.updated}, Skipped: ${report.matches.skipped}`);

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
      (m: any) => m.tournamentId === history.tournamentId && m.deterministicKey.endsWith(suffix)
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
