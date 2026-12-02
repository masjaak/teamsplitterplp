import type { DbCtx } from "./tournament_api_db";
import type { Doc, Id } from "./_generated/dataModel";
import {
  canonicalPlayerIdentity,
  coreParticipant,
  listParticipants,
  listStageMatches,
  listStages,
  parseConfig,
  registrationProjection,
  stageParticipantRows,
} from "./tournament_api_db";
import { rankRoundRobin } from "./tournament_management_core";
import {
  resolveTournamentTeamIdentity,
  type TournamentTeamIdentity,
} from "./tournamentTeamIdentity";
export async function computeStageStandings(ctx: DbCtx, tournamentId: any, stage: any) {
  if (stage.type !== "round_robin") return [];
  if (stage.order > 1 && !stage.participantIds?.length) return [];
  const config = parseConfig(stage.config);
  const participants = await stageParticipantRows(ctx, tournamentId, stage);
  const matches = (await listStageMatches(ctx, stage._id)).filter(
    (match: any) => match.status === "finished",
  );
  const groups =
    config.balanced || config.groupCount > 1
      ? [...new Set(participants.map((participant: any) => participant.group ?? "A"))]
      : ["overall"];
  const displayNameById = new Map(
    participants.map((participant: any) => [String(participant._id), participant.displayName]),
  );
  return groups.flatMap((group) => {
    const groupParticipants =
      group === "overall"
        ? participants
        : participants.filter((participant: any) => (participant.group ?? "A") === group);
    const ids = new Set(groupParticipants.map((participant: any) => String(participant._id)));
    const ranked = rankRoundRobin({
      participants: groupParticipants.map(coreParticipant),
      matches: matches
        .filter(
          (match: any) =>
            ids.has(String(match.participantAId)) && ids.has(String(match.participantBId)),
        )
        .map((match: any) => ({
          participantAId: String(match.participantAId),
          participantBId: String(match.participantBId),
          scoreA: match.scoreA,
          scoreB: match.scoreB,
        })),
      pointsWin: config.pointsWin,
      pointsLoss: config.pointsLoss,
      topN: Math.max(1, groupParticipants.length),
    });
    return ranked.standings.map((row) => ({
      ...row,
      stageId: stage._id,
      group: group === "overall" ? undefined : group,
      displayName: displayNameById.get(row.participantId) ?? "Participant",
    }));
  });
}

export async function publicProjection(ctx: DbCtx, tournament: any) {
  const room = await ctx.db.get(tournament.roomId);
  const stages = await listStages(ctx, tournament._id);
  const participants = await listParticipants(ctx, tournament._id);
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
    .collect();
  const standings = (
    await Promise.all(stages.map((stage: any) => computeStageStandings(ctx, tournament._id, stage)))
  ).flat();
  const selectedParticipants = participants.filter(
    (participant) =>
      participant.status === "selected" &&
      (tournament.registrationPolicy !== "solo_v2" || tournament.rosterStatus === "locked"),
  );
  const participantProjections = await Promise.all(
    selectedParticipants.map((participant: any) => resolveParticipantProjection(ctx, participant)),
  );
  return {
    tournament: {
      _id: tournament._id,
      name: tournament.name,
      participantMode: tournament.participantMode,
      teamSize: tournament.teamSize,
      formatPreset: tournament.formatPreset,
      status: tournament.status,
      activeStageId: tournament.activeStageId,
      updatedAt: tournament.updatedAt,
    },
    room: room
      ? {
          _id: room._id,
          roomCode: room.roomCode,
          title: room.title,
          status: room.status,
          maxPlayers: room.maxPlayers,
          registrationDeadline: room.registrationDeadline,
          registrationDeadlineAt: room.registrationDeadlineAt,
          registration: registrationProjection(room),
          matchTime: room.matchTime,
          matchAt: room.matchAt,
          timezoneLabel: room.timezoneLabel ?? "WIB",
        }
      : null,
    stages: stages.map((stage: any) => ({
      _id: stage._id,
      order: stage.order,
      type: stage.type,
      name: stage.name,
      status: stage.status,
      config: parseConfig(stage.config),
    })),
    participants: selectedParticipants.map((participant: any, index: number) => ({
      _id: participant._id,
      displayName: participantProjections[index].displayName,
      profileUsername: participantProjections[index].profileUsername,
      avatarUrl: participantProjections[index].avatarUrl,
      identityStatus: participantProjections[index].identityStatus,
      teamIdentity: participantProjections[index].teamIdentity,
      roster: participantProjections[index].roster,
      seed: participant.seed,
      group: participant.group,
      qualifyingRank: participant.qualifyingRank,
    })),
    matches: matches.map((match: any) => ({
      _id: match._id,
      stageId: match.stageId,
      matchKey: match.matchKey,
      group: match.group,
      bracketSection: match.bracketSection,
      round: match.round,
      matchNumber: match.matchNumber,
      participantAId: match.participantAId,
      participantBId: match.participantBId,
      nextMatchKey: match.nextMatchKey,
      nextSlot: match.nextSlot,
      loserNextMatchKey: match.loserNextMatchKey,
      loserNextSlot: match.loserNextSlot,
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerParticipantId: match.winnerParticipantId,
      status: match.status,
      scheduledAt: match.scheduledAt,
      scheduleSource: match.scheduleSource,
      scheduleRevision: match.scheduleRevision,
      broadcast: broadcastState(match, matches),
      bestOf: match.bestOf,
    })),
    standings,
  };
}

export async function resolveParticipantProjection(
  ctx: DbCtx,
  participant: Doc<"tournamentParticipants">,
): Promise<{
  participantType: string;
  participantId: string;
  displayName: string;
  shortName: string;
  profileUsername?: string;
  avatarUrl?: string;
  identityStatus?: string;
  teamIdentity?: TournamentTeamIdentity;
  roster?: Array<{
    playerId: string;
    displayName: string;
    nickname: string;
    primaryRole: string;
    secondaryRole: string;
    rank: string;
    rankStars: number;
    assignedRole: string;
    fallbackUsed: boolean;
  }>;
  seed: number | undefined;
  status: string;
}> {
  const resolved: any = {
    participantType: participant.sourceType === "player" ? "individual" : "team",
    participantId: participant._id,
    displayName: participant.displayName?.trim() || "Member PLP",
    shortName: (participant.displayName?.trim() || "Member PLP").slice(0, 12),
    profileUsername: participant.profileUsername,
    avatarUrl: participant.avatarUrl,
    identityStatus: participant.identityStatus,
    teamIdentity:
      participant.sourceType === "team" ? resolveTournamentTeamIdentity(participant) : undefined,
    roster:
      participant.sourceType === "team" && Array.isArray(participant.rosterSnapshots)
        ? participant.rosterSnapshots.map((member) => ({
            playerId: String(member.playerId),
            displayName: member.displayName,
            nickname: member.nickname,
            primaryRole: member.primaryRole,
            secondaryRole: member.secondaryRole,
            rank: member.rank,
            rankStars: member.rankStars,
            assignedRole: member.assignedRole,
            fallbackUsed: member.fallbackUsed,
          }))
        : undefined,
    seed: participant.seed,
    status: participant.status,
  };
  if (
    participant.sourceType === "player" &&
    participant.sourcePlayerId &&
    participant.identityStatus !== "complete"
  ) {
    const player = await ctx.db.get(participant.sourcePlayerId);
    if (player) {
      const identity = await canonicalPlayerIdentity(ctx, player, participant.displayName);
      Object.assign(resolved, identity, { participantType: "individual" });
      resolved.shortName = identity.displayName.slice(0, 12);
    }
  }
  return resolved;
}

export async function buildBracketData(
  ctx: DbCtx,
  tournamentId: Id<"tournaments">,
  stageId: Id<"tournamentStages">,
  participants: Doc<"tournamentParticipants">[],
) {
  const stage = await ctx.db.get(stageId);
  if (!stage) return null;
  const matches = await listStageMatches(ctx, stage._id);
  const participantMap = new Map<string, any>();
  for (const p of participants) {
    participantMap.set(p._id, await resolveParticipantProjection(ctx, p));
  }
  return {
    stage: {
      _id: stage._id,
      order: stage.order,
      type: stage.type,
      name: stage.name,
      status: stage.status,
    },
    participants: [...participantMap.values()],
    matches: matches.map((match: any) => ({
      _id: match._id,
      matchKey: match.matchKey,
      group: match.group,
      bracketSection: match.bracketSection,
      round: match.round,
      matchNumber: match.matchNumber,
      participantA: match.participantAId
        ? (participantMap.get(match.participantAId) ?? null)
        : null,
      participantB: match.participantBId
        ? (participantMap.get(match.participantBId) ?? null)
        : null,
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerParticipantId: match.winnerParticipantId,
      status: match.status,
      nextMatchKey: match.nextMatchKey,
      nextSlot: match.nextSlot,
      loserNextMatchKey: match.loserNextMatchKey,
      loserNextSlot: match.loserNextSlot,
      bestOf: match.bestOf,
      scheduledAt: match.scheduledAt,
      scheduleSource: match.scheduleSource,
      scheduleRevision: match.scheduleRevision,
      broadcast: broadcastState(match, matches),
    })),
  };
}

/** Livestream label for members: live / off_stream / unassigned. Undefined when not applicable. */
export function broadcastState(
  match: { status: string; scheduledAt?: number; isBroadcast?: boolean },
  matches: Array<{ scheduledAt?: number; isBroadcast?: boolean }>,
): "live" | "off_stream" | "unassigned" | undefined {
  if (match.scheduledAt === undefined || !["scheduled", "conditional"].includes(match.status))
    return undefined;
  if (match.isBroadcast) return "live";
  const sessionHasLive = matches.some(
    (other) => other.isBroadcast && other.scheduledAt === match.scheduledAt,
  );
  return sessionHasLive ? "off_stream" : "unassigned";
}
