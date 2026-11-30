import { isListedRoom } from "./roomShared";
import { ConvexError } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

export const DEFAULT_HISTORY_PAGE_SIZE = 20;
export const MAX_HISTORY_PAGE_SIZE = 50;

export type HistoryType = "tournament" | "match";
export type HistoryCursor = {
  version: 1;
  timestamp: number;
  type: HistoryType;
  deterministicKey: string;
};
export type HistoryCandidate = {
  key: string;
  type: HistoryType;
  timestamp: number;
  deterministicKey: string;
  data: Record<string, unknown>;
};

export function encodeHistoryCursor(cursor: HistoryCursor): string {
  return Array.from(encodeURIComponent(JSON.stringify(cursor)))
    .map((character) => character.charCodeAt(0).toString(16).padStart(2, "0"))
    .join("");
}

export function decodeHistoryCursor(value: string | undefined): HistoryCursor | null {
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

export async function tournamentCandidates(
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

export async function matchCandidates(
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

export function compareHistoryCandidates(left: HistoryCandidate, right: HistoryCandidate) {
  return (
    right.timestamp - left.timestamp ||
    typeRank(left.type) - typeRank(right.type) ||
    compareTextDescending(left.deterministicKey, right.deterministicKey)
  );
}

export function followsCursor(candidate: HistoryCandidate, cursor: HistoryCursor | null) {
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
  "registered" | "upcoming" | "ready" | "ongoing" | "completed" | "cancelled" | "archived";

export function canonicalTournamentLifecycle(status: string): CanonicalLifecycle {
  if (status === "archived") return "archived";
  if (status === "completed") return "completed";
  if (status === "ongoing") return "ongoing";
  if (status === "ready") return "ready";
  return "upcoming";
}

export function isoTimestamp(value?: string) {
  if (!value) return undefined;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

export function profileDisplayName(profile: Doc<"profiles">) {
  return (
    profile.ingameNicknameDisplay?.trim() ||
    profile.plpUsername?.trim() ||
    profile.displayName?.trim() ||
    profile.whatsappName.trim() ||
    profile.ingameNickname
  );
}

export async function ownedRoomPlayers(ctx: QueryCtx, profile: Doc<"profiles">) {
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

export function tournamentOutcome(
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

export async function canonicalHistoryCandidates(ctx: QueryCtx, profile: Doc<"profiles">) {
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
    if (!room || !isListedRoom(room)) continue;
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
    if (!room || !isListedRoom(room)) continue;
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
