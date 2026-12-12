import { ConvexError, v } from "convex/values";
import { action, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { constantTimeEqual } from "./hermesOps";

declare const process: { env: Record<string, string | undefined> };

const AUTH_ERROR = "Hermes tournament read ditolak.";
const VISIBLE_STAGE_STATUSES = new Set(["published", "active", "completed", "locked"]);

function clean(value: unknown, fallback = "") {
  return String(value ?? fallback).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

function participantResolved(value: string) {
  return Boolean(value) && !/^(tbd|tbd \/ bye|menunggu|pemenang|kalah|runner[- ]?up)/i.test(value);
}

function scheduleFromRoom(room: any, matchTime: unknown) {
  const raw = clean(matchTime);
  if (!raw) return undefined;
  const direct = Date.parse(raw);
  if (Number.isFinite(direct) && /\d{4}/.test(raw)) return new Date(direct).toISOString();
  const time = raw.match(/(\d{1,2})[.:](\d{2})/);
  if (!time || !room?.matchAt) return undefined;
  const base = new Date(room.matchAt);
  if (!Number.isFinite(base.getTime())) return undefined;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(base)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  const hour = Number(time[1]);
  const minute = Number(time[2]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute > 59) {
    return undefined;
  }
  const result = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${String(hour).padStart(2, "0")}:${time[2]}:00+07:00`);
  return Number.isFinite(result) ? new Date(result).toISOString() : undefined;
}

function feederLabel(match: any, side: "A" | "B", matches: any[]) {
  const target = match.matchKey;
  const edge = matches.find(
    (candidate) =>
      candidate.nextMatchKey === target && candidate.nextSlot === side ||
      candidate.loserNextMatchKey === target && candidate.loserNextSlot === side,
  );
  if (!edge) return match.round === 1 ? "TBD" : "Menunggu pemenang";
  const loser = edge.loserNextMatchKey === target && edge.loserNextSlot === side;
  return `${loser ? "Kalah" : "Pemenang"} Match ${edge.matchNumber}`;
}

function newMatchProjection(
  tournament: any,
  room: any,
  stage: any,
  match: any,
  participants: Map<string, any>,
  stageMatches: any[],
) {
  const teamA = match.participantAId
    ? clean(participants.get(String(match.participantAId))?.displayName, feederLabel(match, "A", stageMatches))
    : feederLabel(match, "A", stageMatches);
  const teamB = match.participantBId
    ? clean(participants.get(String(match.participantBId))?.displayName, feederLabel(match, "B", stageMatches))
    : feederLabel(match, "B", stageMatches);
  const scheduledAt = match.scheduledAt ?? match.matchAt ?? match.matchTime ?? undefined;
  return {
    matchId: String(match._id),
    matchKey: clean(match.matchKey),
    matchNumber: match.matchNumber,
    stageId: String(stage._id),
    stageName: clean(stage.name),
    stageType: clean(stage.type),
    roundLabel: clean(match.roundLabel, match.round ? `Round ${match.round}` : ""),
    groupLabel: clean(match.group),
    bracketSection: clean(match.bracketSection),
    teamA,
    teamB,
    teamAResolved: participantResolved(teamA),
    teamBResolved: participantResolved(teamB),
    scheduledAt: typeof scheduledAt === "number" ? new Date(scheduledAt).toISOString() : scheduleFromRoom(room, scheduledAt),
    timezone: clean(room.timezoneLabel, "WIB"),
    status: clean(match.status, "scheduled").toLowerCase(),
    scoreA: match.scoreA,
    scoreB: match.scoreB,
    winner: match.winnerParticipantId ? clean(participants.get(String(match.winnerParticipantId))?.displayName) : undefined,
    published: VISIBLE_STAGE_STATUSES.has(stage.status),
    updatedAt: match.updatedAt,
    scheduleRevision: match.revision ?? tournament.revision,
    nextMatchKey: match.nextMatchKey,
    nextSlot: match.nextSlot,
    loserNextMatchKey: match.loserNextMatchKey,
    loserNextSlot: match.loserNextSlot,
    adminLink: `/admin/tournaments/${String(tournament._id)}`,
  };
}

function legacyMatchProjection(room: any, bracket: any, match: any) {
  const teamA = clean(match.teamAName, "TBD");
  const teamB = clean(match.teamBName, "TBD");
  return {
    matchId: String(match._id),
    matchKey: `legacy-${match.matchNumber}`,
    matchNumber: match.matchNumber,
    stageId: `legacy-stage-${String(bracket._id)}`,
    stageName: bracket.title,
    stageType: bracket.tournamentFormat ?? bracket.bracketMode ?? bracket.mode,
    roundLabel: match.round ? `Round ${match.round}` : "",
    groupLabel: "",
    bracketSection: clean(match.bracketSection),
    teamA,
    teamB,
    teamAResolved: participantResolved(teamA),
    teamBResolved: participantResolved(teamB),
    scheduledAt: scheduleFromRoom(room, match.matchTime),
    timezone: clean(room.timezoneLabel, "WIB"),
    status: clean(match.status, "Upcoming").toLowerCase() === "upcoming" ? "scheduled" : clean(match.status).toLowerCase(),
    scoreA: match.teamAScore,
    scoreB: match.teamBScore,
    winner: clean(match.winnerTeamName),
    published: bracket.status !== "Draft",
    updatedAt: match.updatedAt,
    scheduleRevision: match.updatedAt,
    adminLink: `/admin/bracket/${room.roomCode}`,
  };
}

async function currentTournamentRows(ctx: any) {
  const rows = await ctx.db.query("tournaments").take(200);
  const byRoom = new Map<string, any>();
  for (const row of rows) {
    if (row.status === "archived" || row.archivedAt) continue;
    const key = String(row.roomId);
    const current = byRoom.get(key);
    if (!current || row.updatedAt > current.updatedAt) byRoom.set(key, row);
  }
  return [...byRoom.values()];
}

export const _getState = internalQuery({
  args: {},
  handler: async (ctx) => {
    const [tournaments, legacyBrackets, flag] = await Promise.all([
      currentTournamentRows(ctx),
      ctx.db.query("brackets").take(200),
      ctx.db
        .query("hermesFeatureFlags")
        .withIndex("by_agentId_featureKey", (q: any) =>
          q.eq("agentId", "plp-hermes").eq("featureKey", "tournament_reminder"),
        )
        .order("desc")
        .first(),
    ]);
    const currentRoomIds = new Set(tournaments.map((tournament) => String(tournament.roomId)));
    const projections: any[] = [];

    for (const tournament of tournaments) {
      const room = (await ctx.db.get(tournament.roomId)) as any;
      if (!room) continue;
      const [stages, participants, matches] = await Promise.all([
        ctx.db.query("tournamentStages").withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id)).take(512),
        ctx.db.query("tournamentParticipants").withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id)).take(512),
        ctx.db.query("tournamentMatches").withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id)).take(2_048),
      ]);
      const participantMap = new Map(participants.map((participant: any) => [String(participant._id), participant]));
      const visibleStages = stages.filter((stage: any) => VISIBLE_STAGE_STATUSES.has(stage.status));
      const visibleIds = new Set(visibleStages.map((stage: any) => String(stage._id)));
      const projectedMatches = matches
        .filter((match: any) => visibleIds.has(String(match.stageId)))
        .sort((a: any, b: any) => a.matchNumber - b.matchNumber)
        .map((match: any) => newMatchProjection(
          tournament,
          room,
          stages.find((stage: any) => stage._id === match.stageId) ?? visibleStages[0],
          match,
          participantMap,
          matches.filter((candidate: any) => candidate.stageId === match.stageId),
        ));
      projections.push({
        tournamentId: String(tournament._id),
        tournamentName: clean(tournament.name, "Tournament PLP"),
        roomCode: clean(room.roomCode),
        timezone: clean(room.timezoneLabel, "WIB"),
        status: clean(tournament.status),
        published: visibleStages.length > 0,
        stageCount: stages.length,
        publishedStageCount: visibleStages.length,
        totalMatchCount: matches.length,
        adminLink: `/admin/tournaments/${String(tournament._id)}`,
        stages: stages.sort((a: any, b: any) => a.order - b.order).map((stage: any) => ({
          stageId: String(stage._id),
          name: clean(stage.name),
          type: clean(stage.type),
          status: clean(stage.status),
          published: VISIBLE_STAGE_STATUSES.has(stage.status),
        })),
        matches: projectedMatches,
      });
    }

    for (const bracket of legacyBrackets) {
      const room = await ctx.db
        .query("rooms")
        .withIndex("by_roomCode", (q: any) => q.eq("roomCode", bracket.roomCode))
        .unique();
      if (!room || currentRoomIds.has(String(room._id))) continue;
      const matches = await ctx.db
        .query("bracketMatches")
        .withIndex("by_bracketId", (q: any) => q.eq("bracketId", bracket._id))
        .take(2_048);
      projections.push({
        tournamentId: `legacy:${String(bracket._id)}`,
        tournamentName: clean(bracket.title, "Tournament PLP"),
        roomCode: clean(room.roomCode),
        timezone: clean(room.timezoneLabel, "WIB"),
        status: clean(bracket.status),
        published: bracket.status !== "Draft",
        stageCount: 1,
        publishedStageCount: bracket.status === "Draft" ? 0 : 1,
        totalMatchCount: matches.length,
        adminLink: `/admin/bracket/${room.roomCode}`,
        stages: [{
          stageId: `legacy-stage-${String(bracket._id)}`,
          name: clean(bracket.title),
          type: clean(bracket.tournamentFormat ?? bracket.bracketMode ?? bracket.mode),
          status: clean(bracket.status),
          published: bracket.status !== "Draft",
        }],
        matches: matches.sort((a: any, b: any) => a.matchNumber - b.matchNumber).map((match: any) => legacyMatchProjection(room, bracket, match)),
      });
    }

    return {
      featureEnabled: flag?.enabled === true,
      tournaments: projections.sort((a, b) => a.tournamentName.localeCompare(b.tournamentName)),
    };
  },
});

export const getState = action({
  args: { secret: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(AUTH_ERROR);
    }
    // observedAt is stamped here so the inner read stays cacheable (data-only).
    const state = await ctx.runQuery(internal.hermesTournamentOps._getState, {});
    return { ...state, observedAt: Date.now() };
  },
});
