import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireAdminCapability, requireAdminAnyCapability } from "./admin_auth";
import { requireVerifiedMemberWhenAuthenticated } from "./authz";
import {
  resolveTournamentParticipantIdentity,
  tournamentParticipantIdentityKey,
} from "./tournamentParticipantIdentity";
import {
  FORMAT_PRESETS,
  PARTICIPANT_MODES,
  buildStagePreview,
  createPresetStages,
  decideStageApply,
  orderQualifierIds,
  rankRoundRobin,
  resolveMatchScoreCapability,
  resolveMatchScheduleEditPolicy,
  resolveTournamentTeamReadiness,
  resolveTournamentStartReadiness,
  resolveQualifierSlots,
  projectTeamParticipantRows,
  resolveRoomTournamentEntrants,
  stablePreviewToken,
  suggestParticipantMode,
  tournamentTransition,
  validateParticipantSources,
  validateStagePlan,
  groupLabel,
  normalizeStageConfig,
  type FormatPreset,
  type ParticipantMode,
  type StageConfig,
  type TournamentEvent,
  type TournamentParticipantInput,
  type TournamentStagePlan,
  type TournamentStatus,
  type TournamentTeamReadiness,
} from "./tournament_management_core";
import { resolveBalancedGroupSizes } from "./round_robin_grouped";
import { findBrandedTeamByName } from "../src/lib/branded-teams";
import {
  COMPETITIVE_CORE_ROLES,
  buildCompetitiveTeamInputFromSavedSelection,
  generateBalancedCompetitiveTeams,
  getCompetitiveRankScore,
  type CompetitiveTeamSourcePlayer,
} from "./competitive_selection";
import { loadActiveTeamCatalog } from "./teams";
import {
  resolveTournamentTeamIdentity,
  snapshotTournamentTeamIdentity,
  type TournamentTeamIdentity,
} from "./tournamentTeamIdentity";

const MAX_PARTICIPANTS = 256;
const PARTICIPANT_STATUSES = ["selected", "reserve", "invalid"] as const;
const TOURNAMENT_EVENTS = [
  "open_registration",
  "close_registration",
  "mark_ready",
  "start",
  "complete",
  "archive",
] as const;

type DbCtx = { db: any };

function cleanText(value: string, label: string, max: number): string {
  const cleaned = value.trim();
  if (!cleaned) throw new ConvexError(`${label} wajib diisi.`);
  if (cleaned.length > max) throw new ConvexError(`${label} maksimal ${max} karakter.`);
  return cleaned;
}

function parseParticipantMode(value: string): ParticipantMode {
  if (!PARTICIPANT_MODES.includes(value as ParticipantMode)) {
    throw new ConvexError("Participant mode tidak valid.");
  }
  return value as ParticipantMode;
}

function parsePreset(value: string): FormatPreset {
  if (!FORMAT_PRESETS.includes(value as FormatPreset)) {
    throw new ConvexError("Format preset tidak valid.");
  }
  return value as FormatPreset;
}

function parseConfig(value: string): StageConfig {
  try {
    return normalizeStageConfig(JSON.parse(value));
  } catch {
    throw new ConvexError("Konfigurasi stage rusak.");
  }
}

function rowToPlan(row: any): TournamentStagePlan {
  return {
    order: row.order,
    type: row.type,
    name: row.name,
    status: row.status,
    source: row.order === 1 ? "tournament" : "previous_stage",
    config: parseConfig(row.config),
  } as TournamentStagePlan;
}

async function getTournament(
  ctx: DbCtx,
  tournamentId: Id<"tournaments">,
): Promise<Doc<"tournaments">> {
  const tournament = await ctx.db.get(tournamentId);
  if (!tournament) throw new ConvexError("Tournament tidak ditemukan.");
  return tournament;
}

async function canonicalActor(ctx: DbCtx, session: any): Promise<string> {
  if (session.adminId) {
    const admin = await ctx.db.get(session.adminId);
    if (admin) return admin.label?.trim() || admin.username?.trim() || "Admin";
  }
  return session.label?.trim() || "Admin";
}

async function writeAudit(
  ctx: DbCtx,
  input: {
    roomId: any;
    tournamentId: any;
    actor: string;
    action: string;
    before?: string;
    after?: string;
  },
) {
  await ctx.db.insert("auditLogs", {
    roomId: input.roomId,
    action: input.action,
    actorLabel: input.actor.slice(0, 100),
    targetType: "tournament",
    targetId: String(input.tournamentId),
    before: input.before?.slice(0, 500),
    after: input.after?.slice(0, 500),
    createdAt: Date.now(),
  });
}

async function listStages(
  ctx: DbCtx,
  tournamentId: Id<"tournaments">,
): Promise<Doc<"tournamentStages">[]> {
  const stages = await ctx.db
    .query("tournamentStages")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournamentId))
    .collect();
  return stages.sort((a: any, b: any) => a.order - b.order);
}

async function listParticipants(
  ctx: DbCtx,
  tournamentId: Id<"tournaments">,
): Promise<Doc<"tournamentParticipants">[]> {
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournamentId))
    .collect();
  return participants.sort(
    (a: any, b: any) =>
      (a.seed ?? Number.MAX_SAFE_INTEGER) - (b.seed ?? Number.MAX_SAFE_INTEGER) ||
      a.displayName.localeCompare(b.displayName),
  );
}

async function listRoomPlayers(ctx: DbCtx, room: any): Promise<any[]> {
  const [byRoomId, byRoomCode] = await Promise.all([
    ctx.db
      .query("players")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("players")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", room.roomCode))
      .collect(),
  ]);
  const seen = new Set<string>();
  return [...byRoomId, ...byRoomCode].filter((player: any) => {
    const id = String(player._id);
    if (seen.has(id)) return false;
    seen.add(id);
    return !player.roomId || player.roomId === room._id;
  });
}

function registrationProjection(room: any, now = Date.now()) {
  const closeAt = room.registrationAutoCloseAt ?? room.registrationDeadlineAt;
  const closeTime = closeAt ? new Date(closeAt).getTime() : Number.NaN;
  if (room.status === "Archived")
    return { state: "closed", reason: "archived", autoCloseAt: closeAt };
  if (room.status === "Finished")
    return { state: "closed", reason: "finished", autoCloseAt: closeAt };
  if (room.registrationState === "closed") {
    return {
      state: "closed",
      reason: room.registrationClosedReason ?? "manual",
      autoCloseAt: closeAt,
      openedAt: room.registrationOpenedAt,
      closedAt: room.registrationClosedAt,
    };
  }
  if (room.status === "Closed" && room.registrationState === undefined) {
    return { state: "closed", reason: "manual", autoCloseAt: closeAt };
  }
  if (!Number.isNaN(closeTime) && closeTime <= now) {
    return { state: "closed", reason: "deadline", autoCloseAt: closeAt };
  }
  return {
    state: "open",
    reason: undefined,
    autoCloseAt: closeAt,
    openedAt: room.registrationOpenedAt,
  };
}

async function canonicalPlayerIdentity(ctx: DbCtx, player: any, fallback?: string) {
  return await resolveTournamentParticipantIdentity(ctx, player, fallback);
}

function activeRoomTeamName(player: any): string | undefined {
  return player.teamName?.trim() || player.registeredTeamName?.trim() || undefined;
}

function safeTournamentRosterMember(player: any) {
  return {
    displayName: player.name?.trim() || player.nickname?.trim() || "Member PLP",
    nickname: player.nickname?.trim() || "",
    primaryRole: player.assignedRole?.trim() || player.mainRole?.trim() || "",
    secondaryRole: player.secondaryRole?.trim() || "",
    rank: player.rank?.trim() || "",
  };
}

function teamRoster(roomPlayers: any[], sourceTeamName: string): any[] {
  const key = sourceTeamName.trim().toLowerCase();
  return roomPlayers
    .filter((player) => activeRoomTeamName(player)?.toLowerCase() === key)
    .sort(
      (a, b) =>
        Number(Boolean(b.isCaptain)) - Number(Boolean(a.isCaptain)) ||
        (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
        String(a._id).localeCompare(String(b._id)),
    );
}

function generatedTeamDisplayName(roster: any[], used: Set<string>, position: number): string {
  const captain = roster[0];
  const captainName = captain?.nickname?.trim() || captain?.name?.trim();
  const safeCaptain =
    captainName && !/^[a-z]$/i.test(captainName) ? captainName : `Tournament ${position}`;
  const base = `Tim ${safeCaptain}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) candidate = `${base} ${suffix++}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

async function teamNameRegenerationPlan(ctx: DbCtx, tournament: any) {
  const room = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const roomPlayers = await listRoomPlayers(ctx, room);
  const participants = (await listParticipants(ctx, tournament._id)).filter(
    (participant: any) => participant.sourceType === "team",
  );
  const used = new Set(
    participants
      .filter((participant: any) => ["registered", "admin"].includes(participant.nameSource))
      .map((participant: any) => participant.displayName.trim().toLowerCase()),
  );
  const changes = [];
  for (let index = 0; index < participants.length; index++) {
    const participant = participants[index];
    const sourceTeamName = participant.sourceTeamName?.trim();
    if (!sourceTeamName || participant.nameSource === "admin") continue;
    const roster = teamRoster(roomPlayers, sourceTeamName);
    const registered = roster.some(
      (player) => player.registeredTeamName?.trim().toLowerCase() === sourceTeamName.toLowerCase(),
    );
    if (registered || participant.nameSource === "registered") {
      used.add(participant.displayName.trim().toLowerCase());
      continue;
    }
    const catalogIdentity = findBrandedTeamByName(sourceTeamName);
    const newName =
      catalogIdentity.index > 0
        ? catalogIdentity.name
        : generatedTeamDisplayName(roster, used, index + 1);
    used.add(newName.trim().toLowerCase());
    if (participant.displayName === newName) continue;
    changes.push({
      participantId: participant._id,
      oldName: participant.displayName,
      newName,
      rosterCount: roster.length,
      seed: participant.seed,
    });
  }
  return { room, participants, changes };
}

async function listStageMatches(
  ctx: DbCtx,
  stageId: Id<"tournamentStages">,
): Promise<Doc<"tournamentMatches">[]> {
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId", (q: any) => q.eq("stageId", stageId))
    .collect();
  return matches.sort((a: any, b: any) => a.round - b.round || a.matchNumber - b.matchNumber);
}

function hasCompetitiveResult(match: any): boolean {
  return (
    ["finished", "Finished", "completed", "Completed"].includes(match.status) ||
    match.scoreA !== undefined ||
    match.scoreB !== undefined ||
    match.teamAScore !== undefined ||
    match.teamBScore !== undefined ||
    match.winnerParticipantId !== undefined ||
    match.winnerTeamName !== undefined
  );
}

async function permanentDeletePlan(ctx: DbCtx, tournament: Doc<"tournaments">) {
  const room: any = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const [
    participants,
    stages,
    matches,
    players,
    selections,
    generations,
    responses,
    attendance,
    calendar,
    auditLogs,
    legacyBrackets,
    legacyMatches,
    teamCatalog,
  ] = await Promise.all([
    ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect(),
    ctx.db
      .query("tournamentStages")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect(),
    ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect(),
    listRoomPlayers(ctx, room),
    ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("tournamentResponses")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("matchAttendance")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("calendarEngagement")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("auditLogs")
      .withIndex("by_roomId_createdAt", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", room.roomCode))
      .collect(),
    ctx.db
      .query("bracketMatches")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", room.roomCode))
      .collect(),
    ctx.db.query("teamCatalog").collect(),
  ]);
  const rosterMemberships = participants.reduce(
    (total: number, participant: any) => total + (participant.rosterPlayerIds?.length ?? 0),
    0,
  );
  const resultCount = matches.filter(hasCompetitiveResult).length;
  const hasResult =
    tournament.status === "completed" ||
    room.status === "Finished" ||
    resultCount > 0 ||
    stages.some((stage: any) => stage.status === "completed");
  const blockers = hasResult
    ? ["Tournament memiliki hasil kompetitif dan tidak dapat dihapus melalui normal flow."]
    : [];
  const counts = {
    tournaments: 1,
    preservedRegistrations: players.length,
    tournamentParticipants: participants.length,
    teamInstances: participants.filter((participant: any) => participant.sourceType === "team")
      .length,
    rosterMemberships,
    tournamentStages: stages.length,
    tournamentMatches: matches.length,
    matches: matches.length,
    results: resultCount,
    preservedRoomCompetitiveSelections: selections.length,
    preservedTeamGenerations: generations.length,
    preservedTournamentResponses: responses.length,
    preservedAttendance: attendance.length,
    preservedCalendarEngagement: calendar.length,
    preservedLegacyBrackets: legacyBrackets.length,
    preservedLegacyBracketMatches: legacyMatches.length,
    auditLogs: auditLogs.filter((row: any) => row.targetId === String(tournament._id)).length,
  };
  const preservedProfiles = new Set(
    players
      .map((player: any) => player.profileId)
      .filter(Boolean)
      .map(String),
  ).size;
  const willDelete = {
    tournaments: 1,
    tournamentParticipants: counts.tournamentParticipants,
    teamInstances: counts.teamInstances,
    rosterMemberships: counts.rosterMemberships,
    tournamentStages: counts.tournamentStages,
    tournamentMatches: counts.tournamentMatches,
    auditLogs: counts.auditLogs,
  };
  const preserved = {
    registrationRoom: 1,
    registrations: counts.preservedRegistrations,
    memberProfiles: preservedProfiles,
    globalTeamCatalog: teamCatalog.length,
    roomCompetitiveSelections: counts.preservedRoomCompetitiveSelections,
    teamGenerations: counts.preservedTeamGenerations,
    legacyBrackets: counts.preservedLegacyBrackets,
    legacyBracketMatches: counts.preservedLegacyBracketMatches,
  };
  const previewToken = stablePreviewToken({
    tournamentId: String(tournament._id),
    roomId: String(room._id),
    counts,
    status: tournament.status,
  });
  return {
    room,
    players,
    participants,
    stages,
    matches,
    selections,
    generations,
    responses,
    attendance,
    calendar,
    auditLogs: auditLogs.filter((row: any) => row.targetId === String(tournament._id)),
    legacyBrackets,
    legacyMatches,
    preview: {
      canDelete: blockers.length === 0,
      requiresCascadeConfirmation: counts.matches > 0,
      blockers,
      warnings: counts.matches > 0 ? ["Data pertandingan terjadwal juga akan dihapus."] : [],
      room: { id: room._id, name: room.title, roomCode: room.roomCode },
      tournament: { id: tournament._id, name: tournament.name },
      counts,
      willDelete,
      preserved,
      previewToken,
    },
  };
}

function startReadiness(
  tournament: Doc<"tournaments">,
  room: Doc<"rooms">,
  stages: Doc<"tournamentStages">[],
  participants: Doc<"tournamentParticipants">[],
  allMatches: Doc<"tournamentMatches">[],
) {
  const firstStage = stages[0];
  return resolveTournamentStartReadiness({
    tournamentState: tournament.status,
    registrationState: registrationProjection(room).state,
    participantMode: parseParticipantMode(tournament.participantMode),
    matchAt: room.matchAt,
    firstStage: firstStage
      ? {
          id: String(firstStage._id),
          status: firstStage.status,
          participantIds: firstStage.participantIds?.map(String),
          appliedRevision: firstStage.appliedRevision,
        }
      : undefined,
    participants: participants.map((participant) => ({
      id: String(participant._id),
      sourcePlayerId: participant.sourcePlayerId ? String(participant.sourcePlayerId) : undefined,
      sourceTeamName: participant.sourceTeamName,
      status: participant.status,
    })),
    matches: firstStage
      ? allMatches
          .filter((match) => match.stageId === firstStage._id)
          .map((match) => ({
            id: String(match._id),
            round: match.round,
            status: match.status,
            participantAId: match.participantAId ? String(match.participantAId) : undefined,
            participantBId: match.participantBId ? String(match.participantBId) : undefined,
            winnerParticipantId: match.winnerParticipantId
              ? String(match.winnerParticipantId)
              : undefined,
            revision: match.revision,
          }))
      : [],
  });
}

async function resolveTeamReadiness(
  ctx: DbCtx,
  tournament: Doc<"tournaments">,
  participants: any[],
  providedRoomPlayers?: any[],
): Promise<TournamentTeamReadiness | undefined> {
  if (parseParticipantMode(tournament.participantMode) !== "team") return undefined;
  const room: any = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const roomPlayers = providedRoomPlayers ?? (await listRoomPlayers(ctx, room));
  const selectedParticipants = participants.filter(
    (participant: any) => participant.status === "selected",
  );
  const hasTournamentRosterSnapshot = selectedParticipants.some((participant: any) =>
    Array.isArray(participant.rosterPlayerIds),
  );
  const rosterScopedPlayers = hasTournamentRosterSnapshot
    ? [
        ...roomPlayers,
        ...selectedParticipants.flatMap((participant: any) =>
          (participant.rosterPlayerIds ?? [])
            .filter(
              (id: any) => !roomPlayers.some((player: any) => String(player._id) === String(id)),
            )
            .map((id: any) => ({
              _id: id,
              isValid: true,
              status: "Ready",
              identityKey: String(id),
            })),
        ),
      ].map((player: any) => {
        const owner = selectedParticipants.find((participant: any) =>
          participant.rosterPlayerIds?.some((id: any) => String(id) === String(player._id)),
        );
        return owner
          ? {
              ...player,
              teamName: owner.sourceTeamName ?? owner.displayName,
              registeredTeamName: undefined,
            }
          : { ...player, teamName: undefined, registeredTeamName: undefined };
      })
    : roomPlayers;
  return resolveTournamentTeamReadiness({
    requiredTeamSize: tournament.teamSize,
    selectedTeams: selectedParticipants.map((participant: any) => ({
      id: String(participant._id),
      sourceTeamName: participant.sourceTeamName,
    })),
    roomPlayers: rosterScopedPlayers.map((player: any) => ({
      id: String(player._id),
      identityKey: tournamentParticipantIdentityKey(player),
      isValid: Boolean(player.isValid),
      status: String(player.status ?? ""),
      teamName: player.teamName,
      registeredTeamName: player.registeredTeamName,
    })),
  });
}

function assertTeamReadiness(readiness?: TournamentTeamReadiness) {
  if (readiness && !readiness.canGenerateBracket) {
    throw new ConvexError(readiness.blockers[0] ?? "Team setup belum siap untuk bracket.");
  }
}

function assertTeamRosterRevision(stage: any, readiness?: TournamentTeamReadiness) {
  if (!readiness || !stage?.teamRosterFingerprint) return;
  if (stage.teamRosterFingerprint !== readiness.rosterFingerprint) {
    throw new ConvexError(
      "Team setup berubah setelah bracket dibuat. Generate ulang setelah review.",
    );
  }
}

async function stageParticipantRows(ctx: DbCtx, tournamentId: any, stage: any): Promise<any[]> {
  if (stage.participantIds?.length) {
    const rows = await Promise.all(stage.participantIds.map((id: any) => ctx.db.get(id)));
    return rows.filter(Boolean);
  }
  if (stage.order > 1) {
    throw new ConvexError(
      "Stage lanjutan belum memiliki qualifier. Selesaikan stage sebelumnya dan konfirmasi advancement.",
    );
  }
  const rows = await listParticipants(ctx, tournamentId);
  return rows.filter((participant: any) => participant.status === "selected");
}

function coreParticipant(row: any): TournamentParticipantInput {
  return {
    id: String(row._id),
    displayName: row.displayName,
    sourcePlayerId: row.sourcePlayerId ? String(row.sourcePlayerId) : undefined,
    sourceTeamName: row.sourceTeamName,
    seed: row.seed,
    group: row.group,
  };
}

function safeBuildPreview(stage: any, participants: any[]) {
  try {
    return buildStagePreview(rowToPlan(stage), participants.map(coreParticipant));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Konfigurasi stage tidak valid.";
    throw new ConvexError(message);
  }
}

async function computePreview(ctx: DbCtx, tournament: any, stage: any) {
  if (stage.order > 1) {
    const stages = await listStages(ctx, tournament._id);
    const previous = stages.find((s: any) => s.order === stage.order - 1);
    if (!previous || previous.status !== "completed") {
      throw new ConvexError("Stage sebelumnya harus selesai sebelum membuat bracket stage ini.");
    }
  }
  const participants = await stageParticipantRows(ctx, tournament._id, stage);
  const teamReadiness =
    stage.order === 1 ? await resolveTeamReadiness(ctx, tournament, participants) : undefined;
  assertTeamReadiness(teamReadiness);
  const sourceValidation = validateParticipantSources(
    tournament.participantMode as ParticipantMode,
    participants.map(coreParticipant),
  );
  if (!sourceValidation.ok) throw new ConvexError(sourceValidation.reason);
  const preview = safeBuildPreview(stage, participants);
  const previewToken = stablePreviewToken({
    tournamentId: String(tournament._id),
    stageId: String(stage._id),
    revision: tournament.revision,
    config: stage.config,
    participantIds: participants.map((participant: any) => String(participant._id)),
    teamRosterFingerprint: teamReadiness?.rosterFingerprint,
    preview,
  });
  return { participants, preview, previewToken, teamReadiness };
}

async function computeStageStandings(ctx: DbCtx, tournamentId: any, stage: any) {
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

async function publicProjection(ctx: DbCtx, tournament: any) {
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
    (participant: any) => participant.status === "selected",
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
      bestOf: match.bestOf,
    })),
    standings,
  };
}

export const list = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
    const tournaments = await ctx.db.query("tournaments").collect();
    const rows = await Promise.all(
      tournaments.map(async (tournament) => {
        const room = await ctx.db.get(tournament.roomId);
        const participants = await listParticipants(ctx, tournament._id);
        const stages = await listStages(ctx, tournament._id);
        return {
          ...tournament,
          registration: room ? registrationProjection(room) : null,
          room: room
            ? {
                roomCode: room.roomCode,
                title: room.title,
                status: room.status,
                matchAt: room.matchAt,
                matchTime: room.matchTime,
                registrationDeadlineAt: room.registrationDeadlineAt,
                registration: registrationProjection(room),
              }
            : null,
          participantCount: participants.filter(
            (participant: any) => participant.status === "selected",
          ).length,
          currentStage:
            stages.find((stage: any) => stage._id === tournament.activeStageId) ?? stages[0],
        };
      }),
    );
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const dashboardSummary = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "dashboard");
    const rooms = await ctx.db.query("rooms").collect();
    const tournaments = await ctx.db.query("tournaments").collect();
    const participants = await ctx.db.query("tournamentParticipants").collect();
    return {
      activeRooms: rooms.filter((room) => room.status === "Open" || room.status === "Closed")
        .length,
      registrationOpen: rooms.filter((room) => registrationProjection(room).state === "open")
        .length,
      upcomingTournaments: tournaments.filter((tournament) => {
        const room = rooms.find((candidate) => candidate._id === tournament.roomId);
        const eventTime = room?.matchAt ? new Date(room.matchAt).getTime() : Number.NaN;
        return (
          !["archived", "completed"].includes(tournament.status) &&
          (Number.isNaN(eventTime) || eventTime > Date.now())
        );
      }).length,
      participantCount: participants.filter((participant: any) => participant.status === "selected")
        .length,
      needsAttention: tournaments.filter((tournament) => tournament.status === "draft").length,
    };
  },
});

export const roomOptions = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const rooms = await ctx.db.query("rooms").collect();
    const players = await ctx.db.query("players").collect();
    const brackets = await ctx.db.query("brackets").collect();
    return rooms
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
      .map((room) => {
        const roomPlayers = players.filter(
          (player) => player.roomId === room._id || player.roomCode === room.roomCode,
        );
        const teamNames = new Set(
          roomPlayers
            .flatMap((player) => [player.registeredTeamName, player.teamName])
            .filter((name): name is string => Boolean(name?.trim()))
            .map((name) => name.trim().toLowerCase()),
        );
        return {
          _id: room._id,
          roomCode: room.roomCode,
          title: room.title,
          status: room.status,
          playerCount: roomPlayers.length,
          validPlayerCount: roomPlayers.filter((player) => player.isValid).length,
          detectedTeamCount: teamNames.size,
          existingBracket: brackets.some((bracket) => bracket.roomCode === room.roomCode),
          suggestedParticipantMode: suggestParticipantMode({
            detectedTeamCount: teamNames.size,
          }),
        };
      });
  },
});

export const getAdmin = query({
  args: { adminToken: v.string(), tournamentId: v.id("tournaments") },
  handler: async (ctx, args) => {
    await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
    const tournament = await getTournament(ctx, args.tournamentId);
    const room: any = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
    const participants = await listParticipants(ctx, tournament._id);
    const stages = await listStages(ctx, tournament._id);
    const matches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
      .collect();
    const standings = (
      await Promise.all(
        stages.map((stage: any) => computeStageStandings(ctx, tournament._id, stage)),
      )
    ).flat();
    const roomPlayers = await listRoomPlayers(ctx, room);
    const generations = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect();
    const teamRows = projectTeamParticipantRows({
      requiredTeamSize: tournament.teamSize,
      participants: participants
        .filter((participant: any) => participant.sourceType === "team")
        .map((participant: any) => ({
          id: String(participant._id),
          sourceTeamName: participant.sourceTeamName,
          displayName: participant.displayName,
          status: participant.status,
          seed: participant.seed,
          rosterPlayerIds: participant.rosterPlayerIds?.map(String),
        })),
      roomPlayers: roomPlayers.map((player: any) => ({
        id: String(player._id),
        isValid: Boolean(player.isValid),
        status: String(player.status ?? ""),
        teamName: player.teamName,
        registeredTeamName: player.registeredTeamName,
      })),
      snapshots: generations
        .sort((a: any, b: any) => (b.generatedAt ?? 0) - (a.generatedAt ?? 0))
        .map((generation: any) => ({
          teams: generation.teams.map((team: any) => ({
            teamName: team.teamName,
            players: team.players.map((player: any) => ({ playerId: String(player.playerId) })),
          })),
        })),
    });
    const roomPlayerById = new Map(roomPlayers.map((player: any) => [String(player._id), player]));
    const selectedRosterPlayerIds = new Set(
      teamRows.filter((row) => row.status === "selected").flatMap((row) => row.rosterPlayerIds),
    );
    const unassignedMembers = roomPlayers
      .filter(
        (player: any) =>
          player.isValid !== false &&
          !["Batal", "No-show", "Cadangan"].includes(player.status) &&
          !selectedRosterPlayerIds.has(String(player._id)),
      )
      .map(safeTournamentRosterMember);
    const teamIdentityByParticipantId = new Map(
      participants.map((participant: any) => [
        String(participant._id),
        resolveTournamentTeamIdentity(participant),
      ]),
    );
    const projectedRosterByParticipantId = new Map(
      teamRows.map((row) => [row.id, row.rosterPlayerIds]),
    );
    const readinessParticipants = participants.map((participant: any) => ({
      ...participant,
      rosterPlayerIds:
        projectedRosterByParticipantId.get(String(participant._id)) ?? participant.rosterPlayerIds,
    }));
    const legacyTeams = new Map<
      string,
      { name: string; memberCount: number; nameSource: string }
    >();
    for (const player of roomPlayers) {
      const name = activeRoomTeamName(player);
      if (!name) continue;
      const nameSource = player.teamName?.trim() ? "generated" : "registered";
      const key = name.toLowerCase();
      const current = legacyTeams.get(key) ?? { name, memberCount: 0, nameSource };
      current.memberCount++;
      if (nameSource === "registered") current.nameSource = "registered";
      legacyTeams.set(key, current);
    }
    const activity = (
      await ctx.db
        .query("auditLogs")
        .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", room._id))
        .order("desc")
        .take(100)
    )
      .filter((row) => row.targetId === String(tournament._id))
      .slice(0, 30)
      .map((row) => ({
        _id: row._id,
        actorLabel: row.actorLabel,
        action: row.action,
        targetType: row.targetType,
        before: row.before,
        after: row.after,
        createdAt: row.createdAt,
      }));
    const readiness = startReadiness(tournament, room, stages, participants, matches);
    const rosterReadiness = await resolveTeamReadiness(
      ctx,
      tournament,
      readinessParticipants,
      roomPlayers,
    );
    if (rosterReadiness && !rosterReadiness.canGenerateBracket) {
      readiness.canStart = false;
      readiness.blockers = [...new Set([...readiness.blockers, ...rosterReadiness.blockers])];
    }
    const stageById = new Map(stages.map((stage) => [stage._id, stage]));
    const roomEntrants = resolveRoomTournamentEntrants({
      participantMode: parseParticipantMode(tournament.participantMode),
      roomPlayers: roomPlayers.map((player: any) => ({
        id: String(player._id),
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        secondaryRole: player.secondaryRole,
        rank: player.rank,
        status: player.status,
        isValid: player.isValid,
        createdAt: player.createdAt,
        canonicalId: tournamentParticipantIdentityKey(player),
        teamName: player.teamName,
        registeredTeamName: player.registeredTeamName,
      })),
      participants: participants.map((participant: any) => ({
        sourcePlayerId: participant.sourcePlayerId ? String(participant.sourcePlayerId) : undefined,
        sourceTeamName: participant.sourceTeamName,
        status: participant.status,
      })),
    });
    return {
      tournament,
      room,
      participants,
      stages: stages.map((stage: any) => ({ ...stage, config: parseConfig(stage.config) })),
      matches: matches.map((match) => ({
        ...match,
        scoreCapability: resolveMatchScoreCapability(
          tournament.status,
          stageById.get(match.stageId)?.status ?? "missing",
          match,
        ),
      })),
      startReadiness: readiness,
      teamReadiness: rosterReadiness ? { ...rosterReadiness, unassignedMembers } : rosterReadiness,
      standings,
      registration: registrationProjection(room),
      activity,
      playerCandidates: roomEntrants.map((entrant) => ({
        _id: entrant.id,
        name: entrant.name,
        nickname: entrant.nickname,
        mainRole: entrant.mainRole ?? "",
        secondaryRole: entrant.secondaryRole ?? "",
        rank: entrant.rank ?? "",
        status: entrant.status ?? "",
        isValid: entrant.valid,
        canonicalId: entrant.canonicalId,
        registered: entrant.registered,
        eligible: entrant.eligible,
        selected: entrant.selected,
        reserve: entrant.reserve,
        unresolved: entrant.unresolved,
        duplicate: entrant.duplicate,
        exclusionReason: entrant.exclusionReason,
      })),
      teamCandidates:
        teamRows.length > 0
          ? teamRows.map((row) => {
              const catalogIdentity = teamIdentityByParticipantId.get(row.id);
              return {
                participantId: row.id,
                name: row.displayName,
                sourceTeamName: row.sourceTeamName,
                memberCount: row.rosterCount,
                roster: row.rosterPlayerIds.flatMap((playerId) => {
                  const player = roomPlayerById.get(String(playerId));
                  return player ? [safeTournamentRosterMember(player)] : [];
                }),
                readiness: row.readiness,
                status: row.status,
                seed: row.seed,
                nameSource: catalogIdentity ? "catalog" : "tournament",
                logoSrc: catalogIdentity?.logoSrc,
              };
            })
          : [...legacyTeams.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
  },
});

export const getRuntimeCapabilities = query({
  args: {},
  handler: async () => {
    return {
      tournamentBackendAvailable: true,
      contractVersion: 1,
      supportedParticipantModes: ["individual", "team"],
      supportedStageTypes: ["round_robin", "single_elimination", "double_elimination"],
      supportedFormatPresets: [
        "single_elimination",
        "double_elimination",
        "round_robin",
        "round_robin_to_single",
        "round_robin_to_double",
        "group_to_single",
        "group_to_double",
        "custom",
      ],
    };
  },
});

export const previewPermanentDelete = query({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    return (await permanentDeletePlan(ctx, tournament)).preview;
  },
});

export const deletePermanent = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    previewToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const tournament = await getTournament(ctx, args.tournamentId);
    const plan = await permanentDeletePlan(ctx, tournament);
    if (!plan.preview.canDelete) {
      throw new ConvexError(plan.preview.blockers[0] ?? "Room tidak dapat dihapus.");
    }
    if (plan.preview.previewToken !== args.previewToken) {
      throw new ConvexError("Preview delete sudah berubah. Muat ulang sebelum menghapus.");
    }

    for (const row of plan.matches) await ctx.db.delete(row._id);
    for (const row of plan.stages) await ctx.db.delete(row._id);
    for (const row of plan.participants) await ctx.db.delete(row._id);
    for (const row of plan.auditLogs) await ctx.db.delete(row._id);
    await ctx.db.delete(tournament._id);
    return { deleted: true, counts: plan.preview.counts };
  },
});

export const updateSettings = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    name: v.string(),
    matchAt: v.string(),
    registrationDeadlineAt: v.string(),
    timezoneLabel: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    const room: any = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
    const name = cleanText(args.name, "Nama tournament", 120);
    if (!["WIB", "WITA", "WIT"].includes(args.timezoneLabel)) {
      throw new ConvexError("Zona waktu harus WIB, WITA, atau WIT.");
    }
    const matchTime = new Date(args.matchAt).getTime();
    const deadlineTime = new Date(args.registrationDeadlineAt).getTime();
    if (Number.isNaN(matchTime) || Number.isNaN(deadlineTime)) {
      throw new ConvexError("Tanggal event atau deadline tidak valid.");
    }
    if (deadlineTime >= matchTime) {
      throw new ConvexError("Deadline registration harus sebelum waktu pertandingan.");
    }
    const timeLabel = (iso: string) => {
      const match = /T(\d{2}):(\d{2})/.exec(iso);
      return match ? `${match[1]}.${match[2]}` : "";
    };
    const actor = await canonicalActor(ctx, session);
    const now = Date.now();
    await ctx.db.patch(tournament._id, { name, updatedAt: now, updatedBy: actor });
    await ctx.db.patch(room._id, {
      matchAt: args.matchAt,
      matchTime: timeLabel(args.matchAt) || room.matchTime,
      registrationDeadlineAt: args.registrationDeadlineAt,
      registrationDeadline: timeLabel(args.registrationDeadlineAt) || room.registrationDeadline,
      registrationAutoCloseAt: args.registrationDeadlineAt,
      timezoneLabel: args.timezoneLabel,
      updatedAt: now,
    });
    await writeAudit(ctx, {
      roomId: room._id,
      tournamentId: tournament._id,
      actor,
      action: "tournament.settings.update",
      before: JSON.stringify({
        name: tournament.name,
        matchAt: room.matchAt,
        registrationDeadlineAt: room.registrationDeadlineAt,
      }),
      after: JSON.stringify({
        name,
        matchAt: args.matchAt,
        registrationDeadlineAt: args.registrationDeadlineAt,
      }),
    });
    return { updated: true };
  },
});

export const repairFutureArchivedRoom = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    dryRun: v.boolean(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    const room: any = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
    const eventTime = room.matchAt ? new Date(room.matchAt).getTime() : Number.NaN;
    if (room.status !== "Archived" || Number.isNaN(eventTime) || eventTime <= Date.now()) {
      throw new ConvexError(
        "Repair hanya tersedia untuk room archived dengan event di masa depan.",
      );
    }
    const participants = await listParticipants(ctx, tournament._id);
    const matches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect();
    const deadline = room.registrationDeadlineAt
      ? new Date(room.registrationDeadlineAt).getTime()
      : Number.NaN;
    const deadlinePassed = !Number.isNaN(deadline) && deadline <= Date.now();
    const report = {
      dryRun: args.dryRun,
      tournamentId: tournament._id,
      roomId: room._id,
      participantCount: participants.length,
      matchCount: matches.length,
      matchResultCount: matches.filter((match: any) => match.status === "finished").length,
      repairAction: "restore_future_event",
    };
    if (args.dryRun) return report;
    const now = Date.now();
    await ctx.db.patch(room._id, {
      status: "Open",
      archivedAt: undefined,
      registrationState: "closed",
      registrationClosedAt: now,
      registrationClosedReason: deadlinePassed ? "deadline" : "manual",
      registrationAutoCloseAt: room.registrationDeadlineAt,
      updatedAt: now,
    });
    await writeAudit(ctx, {
      roomId: room._id,
      tournamentId: tournament._id,
      actor: await canonicalActor(ctx, session),
      action: "tournament.room.future_archive_repair",
      before: JSON.stringify({ status: room.status, archivedAt: room.archivedAt }),
      after: JSON.stringify({ status: "Open", registrationState: "closed" }),
    });
    return { ...report, dryRun: false, repaired: true };
  },
});

export const previewTeamNameRegeneration = query({
  args: { adminToken: v.string(), tournamentId: v.id("tournaments") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.participantMode !== "team") {
      throw new ConvexError("Regenerate nama hanya tersedia untuk tournament team.");
    }
    const plan = await teamNameRegenerationPlan(ctx, tournament);
    return { teamCount: plan.participants.length, changes: plan.changes, rosterUnchanged: true };
  },
});

export const regenerateTeamNames = mutation({
  args: { adminToken: v.string(), tournamentId: v.id("tournaments") },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.participantMode !== "team") {
      throw new ConvexError("Regenerate nama hanya tersedia untuk tournament team.");
    }
    const matches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect();
    if (
      tournament.status === "ongoing" ||
      matches.some((match: any) => match.status === "finished")
    ) {
      throw new ConvexError("Nama team tidak dapat diubah setelah pertandingan berjalan.");
    }
    const plan = await teamNameRegenerationPlan(ctx, tournament);
    if (plan.changes.every((change) => change.oldName === change.newName)) {
      return { changed: false, teamCount: plan.participants.length };
    }
    const now = Date.now();
    for (const change of plan.changes) {
      if (change.oldName === change.newName) continue;
      await ctx.db.patch(change.participantId, {
        displayName: change.newName,
        nameSource: "generated",
        updatedAt: now,
      });
    }
    const actor = await canonicalActor(ctx, session);
    await ctx.db.patch(tournament._id, {
      revision: tournament.revision + 1,
      updatedAt: now,
      updatedBy: actor,
    });
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.team_names.regenerate",
      after: JSON.stringify({ changed: plan.changes.length, rosterUnchanged: true }),
    });
    return {
      changed: true,
      teamCount: plan.participants.length,
      changedCount: plan.changes.length,
    };
  },
});

export const repairParticipantIdentities = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    dryRun: v.boolean(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.participantMode !== "individual") {
      throw new ConvexError("Identity repair hanya tersedia untuk tournament individual.");
    }
    const participants = await listParticipants(ctx, tournament._id);
    const matches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect();
    const plan = [];
    for (const participant of participants) {
      const player = participant.sourcePlayerId
        ? await ctx.db.get(participant.sourcePlayerId)
        : null;
      const identity = await canonicalPlayerIdentity(ctx, player, participant.displayName);
      plan.push({ participant, identity });
    }
    const summary = {
      dryRun: args.dryRun,
      tournamentId: tournament._id,
      participantCount: participants.length,
      resolved: plan.filter((row) => row.identity.sourceProfileId).length,
      unresolved: plan.filter((row) => !row.identity.sourceProfileId).length,
      withAvatar: plan.filter((row) => row.identity.avatarUrl).length,
      duplicateProfiles: (() => {
        const ids = plan
          .map((row) => row.identity.sourceProfileId)
          .filter(Boolean)
          .map(String);
        return ids.length - new Set(ids).size;
      })(),
      matchResultCount: matches.filter((match: any) => match.status === "finished").length,
    };
    if (args.dryRun) return summary;
    if (summary.matchResultCount > 0) {
      throw new ConvexError("Identity snapshot tidak diubah setelah ada hasil match.");
    }
    const now = Date.now();
    for (const { participant, identity } of plan) {
      await ctx.db.patch(participant._id, { ...identity, updatedAt: now });
    }
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor: await canonicalActor(ctx, session),
      action: "tournament.participant_identity.repair",
      after: JSON.stringify({ resolved: summary.resolved, unresolved: summary.unresolved }),
    });
    return { ...summary, dryRun: false, repaired: true };
  },
});

export const getPublic = query({
  args: { tournamentId: v.id("tournaments") },
  handler: async (ctx, args) => {
    const tournament = await ctx.db.get(args.tournamentId);
    if (!tournament || tournament.status === "draft" || tournament.status === "archived") {
      return null;
    }
    return await publicProjection(ctx, tournament);
  },
});

export const create = mutation({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    name: v.string(),
    participantMode: v.string(),
    teamSize: v.number(),
    formatPreset: v.string(),
  },
  handler: async (ctx, args) => {
    const access = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const session = access.session;
    const room = await ctx.db.get(args.roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");
    const participantMode = parseParticipantMode(args.participantMode);
    const formatPreset = parsePreset(args.formatPreset);
    if (!Number.isInteger(args.teamSize) || args.teamSize < 1 || args.teamSize > 20) {
      throw new ConvexError("Team size harus 1 sampai 20.");
    }
    if (participantMode === "individual" && args.teamSize !== 1) {
      throw new ConvexError("Tournament individual harus memakai team size 1.");
    }
    const name = cleanText(args.name, "Nama tournament", 120);
    const actor = await canonicalActor(ctx, session);
    const now = Date.now();
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId: room._id,
      name,
      participantMode,
      teamSize: args.teamSize,
      formatPreset,
      status: "draft",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: actor,
      updatedBy: actor,
    });
    const stages = createPresetStages(formatPreset);
    let previousStageId: any;
    for (const plan of stages) {
      previousStageId = await ctx.db.insert("tournamentStages", {
        tournamentId,
        order: plan.order,
        type: plan.type,
        name: plan.name,
        status: plan.status,
        config: JSON.stringify(plan.config),
        sourceStageId: plan.order > 1 ? previousStageId : undefined,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
    }
    await writeAudit(ctx, {
      roomId: room._id,
      tournamentId,
      actor,
      action: "tournament.create",
      after: JSON.stringify({ participantMode, teamSize: args.teamSize, formatPreset }),
    });
    return { tournamentId };
  },
});

export const syncParticipants = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    entries: v.array(
      v.object({
        sourcePlayerId: v.optional(v.id("players")),
        sourceTeamName: v.optional(v.string()),
        tournamentParticipantId: v.optional(v.id("tournamentParticipants")),
        status: v.string(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (!["draft", "registration_open", "registration_closed"].includes(tournament.status)) {
      throw new ConvexError("Participant terkunci setelah tournament siap dimulai.");
    }
    const stages = await listStages(ctx, tournament._id);
    if (
      stages.some((stage: any) => ["ready", "active", "completed", "locked"].includes(stage.status))
    ) {
      throw new ConvexError("Participant terkunci setelah stage diterapkan.");
    }
    if (args.entries.length > MAX_PARTICIPANTS) {
      throw new ConvexError(`Maksimal ${MAX_PARTICIPANTS} participant per tournament.`);
    }
    const room: any = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");
    const mode = parseParticipantMode(tournament.participantMode);
    const roomPlayers = await listRoomPlayers(ctx, room);
    const roomPlayerIds = new Set(roomPlayers.map((player: any) => String(player._id)));
    const usedTeamNames = new Set<string>();
    const normalized: Array<{
      sourcePlayerId?: any;
      canonicalParticipantId?: any;
      sourceProfileId?: any;
      sourceTeamName?: string;
      rosterPlayerIds?: any[];
      displayName: string;
      profileUsername?: string;
      avatarUrl?: string;
      identityStatus?: string;
      nameSource?: string;
      status: (typeof PARTICIPANT_STATUSES)[number];
    }> = [];
    const seen = new Set<string>();
    for (const entry of args.entries) {
      if (!PARTICIPANT_STATUSES.includes(entry.status as any)) {
        throw new ConvexError("Status participant tidak valid.");
      }
      if (mode === "individual") {
        if (!entry.sourcePlayerId || entry.sourceTeamName || entry.tournamentParticipantId) {
          throw new ConvexError("Tournament individual membutuhkan player source.");
        }
        const player = await ctx.db.get(entry.sourcePlayerId);
        if (!player || !roomPlayerIds.has(String(player._id))) {
          throw new ConvexError("Player bukan bagian dari room tournament.");
        }
        if (
          entry.status === "selected" &&
          (!player.isValid || ["Batal", "No-show"].includes(player.status))
        ) {
          throw new ConvexError(`${player.nickname} tidak eligible untuk dipilih.`);
        }
        const key = String(player._id);
        if (seen.has(key)) throw new ConvexError("Player tidak boleh duplikat.");
        seen.add(key);
        const identity = await canonicalPlayerIdentity(ctx, player);
        normalized.push({
          sourcePlayerId: player._id,
          ...identity,
          status: entry.status as any,
        });
      } else {
        if (entry.sourcePlayerId || (entry.sourceTeamName && entry.tournamentParticipantId)) {
          throw new ConvexError("Tournament team membutuhkan team source.");
        }
        if (entry.tournamentParticipantId) {
          const participant = await ctx.db.get(entry.tournamentParticipantId);
          if (
            !participant ||
            participant.tournamentId !== tournament._id ||
            participant.sourceType !== "team"
          ) {
            throw new ConvexError("Team ini tidak terhubung ke tournament yang sedang dibuka.");
          }
          const key = `participant:${participant._id}`;
          if (seen.has(key)) throw new ConvexError("Team tidak boleh duplikat.");
          seen.add(key);
          normalized.push({
            canonicalParticipantId: participant._id,
            sourceTeamName: participant.sourceTeamName,
            displayName: participant.displayName,
            sourceProfileId: participant.sourceProfileId,
            profileUsername: participant.profileUsername,
            avatarUrl: participant.avatarUrl,
            identityStatus: participant.identityStatus,
            nameSource: participant.nameSource,
            rosterPlayerIds: participant.rosterPlayerIds,
            status: entry.status as any,
          });
          continue;
        }
        if (!entry.sourceTeamName?.trim()) {
          throw new ConvexError("Tournament team membutuhkan team source.");
        }
        const teamName = cleanText(entry.sourceTeamName, "Nama team", 80);
        const key = teamName.toLowerCase();
        if (seen.has(key)) throw new ConvexError("Team tidak boleh duplikat.");
        seen.add(key);
        const sourceExists = roomPlayers.some(
          (player) => activeRoomTeamName(player)?.toLowerCase() === key,
        );
        if (!sourceExists) throw new ConvexError(`${teamName} bukan team di room ini.`);
        const registered = roomPlayers.some(
          (player) => player.registeredTeamName?.trim().toLowerCase() === key,
        );
        const catalogIdentity = findBrandedTeamByName(teamName);
        const displayName = registered
          ? teamName
          : catalogIdentity.index > 0
            ? catalogIdentity.name
            : generatedTeamDisplayName(
                teamRoster(roomPlayers, teamName),
                usedTeamNames,
                normalized.length + 1,
              );
        usedTeamNames.add(displayName.toLowerCase());
        normalized.push({
          sourceTeamName: teamName,
          displayName,
          nameSource: registered ? "registered" : "generated",
          status: entry.status as any,
        });
      }
    }
    const selectedCount = normalized.filter((entry) => entry.status === "selected").length;
    if (selectedCount > 0 && selectedCount < 2) {
      throw new ConvexError("Pilih minimal 2 participant atau kosongkan draft.");
    }
    const existing = await listParticipants(ctx, tournament._id);
    const participantSourceKey = (participant: any) =>
      participant.sourcePlayerId
        ? `player:${participant.sourcePlayerId}`
        : `team:${participant.sourceTeamName?.toLowerCase()}`;
    const existingSelectedKeys = new Set(
      existing
        .filter((participant: any) => participant.status === "selected")
        .map(participantSourceKey),
    );
    const desiredSelectedKeys = new Set(
      normalized
        .filter((entry) => entry.status === "selected")
        .map((entry) =>
          entry.sourcePlayerId
            ? `player:${entry.sourcePlayerId}`
            : `team:${entry.sourceTeamName?.toLowerCase()}`,
        ),
    );
    const entrantsChanged =
      existingSelectedKeys.size !== desiredSelectedKeys.size ||
      [...existingSelectedKeys].some((key) => !desiredSelectedKeys.has(key));
    const existingBySource = new Map<string, any>(
      existing.flatMap((participant: any) => {
        const key = participant.sourcePlayerId
          ? `player:${participant.sourcePlayerId}`
          : `team:${participant.sourceTeamName?.toLowerCase()}`;
        return [
          [key, participant],
          [`participant:${participant._id}`, participant],
        ];
      }),
    );
    const desiredKeys = new Set<string>();
    let changed = false;
    const now = Date.now();
    for (let index = 0; index < normalized.length; index++) {
      const entry = normalized[index];
      const key = entry.canonicalParticipantId
        ? `participant:${entry.canonicalParticipantId}`
        : entry.sourcePlayerId
          ? `player:${entry.sourcePlayerId}`
          : `team:${entry.sourceTeamName?.toLowerCase()}`;
      desiredKeys.add(key);
      const current = existingBySource.get(key);
      const seed = entry.status === "selected" ? index + 1 : undefined;
      if (current) {
        if (
          current.status !== entry.status ||
          current.seed !== seed ||
          current.displayName !== entry.displayName ||
          current.sourceProfileId !== entry.sourceProfileId ||
          current.profileUsername !== entry.profileUsername ||
          current.avatarUrl !== entry.avatarUrl ||
          current.identityStatus !== entry.identityStatus ||
          current.nameSource !== entry.nameSource
        ) {
          const patch: Record<string, unknown> = {
            status: entry.status,
            seed,
            displayName: entry.displayName,
            sourceProfileId: entry.sourceProfileId,
            profileUsername: entry.profileUsername,
            avatarUrl: entry.avatarUrl,
            identityStatus: entry.identityStatus,
            nameSource: entry.nameSource,
            updatedAt: now,
          };
          if (entry.rosterPlayerIds !== undefined) patch.rosterPlayerIds = entry.rosterPlayerIds;
          await ctx.db.patch(current._id, patch);
          changed = true;
        }
      } else {
        await ctx.db.insert("tournamentParticipants", {
          tournamentId: tournament._id,
          sourceType: mode === "individual" ? "player" : "team",
          sourcePlayerId: entry.sourcePlayerId,
          sourceProfileId: entry.sourceProfileId,
          sourceTeamName: entry.sourceTeamName,
          displayName: entry.displayName,
          profileUsername: entry.profileUsername,
          avatarUrl: entry.avatarUrl,
          identityStatus: entry.identityStatus,
          nameSource: entry.nameSource,
          rosterPlayerIds: entry.rosterPlayerIds,
          status: entry.status,
          seed,
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }
    for (const participant of existing) {
      const key = participantSourceKey(participant);
      const canonicalKey = `participant:${participant._id}`;
      if (
        !desiredKeys.has(key) &&
        !desiredKeys.has(canonicalKey) &&
        participant.status !== "reserve"
      ) {
        await ctx.db.patch(participant._id, {
          status: "reserve",
          seed: undefined,
          updatedAt: now,
        });
        changed = true;
      }
    }
    if (entrantsChanged) {
      const current = await listParticipants(ctx, tournament._id);
      for (const participant of current) {
        if (participant.status !== "selected" || participant.group === undefined) continue;
        await ctx.db.patch(participant._id, { group: undefined, updatedAt: now });
        changed = true;
      }
      for (const stage of stages) {
        if (!["configured", "draft"].includes(stage.status)) continue;
        await ctx.db.patch(stage._id, {
          groupAssignmentSource: "auto",
          participantIds: undefined,
          appliedRevision: undefined,
          previewToken: undefined,
          updatedAt: now,
        });
      }
    }
    if (!changed) return { revision: tournament.revision, selectedCount, changed: false };
    const actor = await canonicalActor(ctx, session);
    const revision = tournament.revision + 1;
    await ctx.db.patch(tournament._id, { revision, updatedAt: now, updatedBy: actor });
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.participants.sync",
      after: JSON.stringify({ selectedCount }),
    });
    return { revision, selectedCount, changed: true };
  },
});

function fallbackCompetitivePlayers(roomPlayers: any[]): CompetitiveTeamSourcePlayer[] {
  return roomPlayers
    .filter(
      (player) =>
        player.isValid !== false && !["Batal", "No-show", "Cadangan"].includes(player.status),
    )
    .map((player) => {
      const mainRole =
        typeof player.mainRole === "string" ? player.mainRole.trim().slice(0, 40) : "";
      const competitiveRole = (COMPETITIVE_CORE_ROLES as readonly string[]).includes(mainRole)
        ? mainRole
        : "Flex";
      const rank = typeof player.rank === "string" ? player.rank.trim().slice(0, 80) : "";
      const rankScore = getCompetitiveRankScore(rank) ?? 0;
      return {
        playerId: String(player._id),
        name: player.name?.trim() ?? "",
        nickname: player.nickname?.trim() ?? "",
        mainRole,
        competitiveRole,
        fallbackUsed: competitiveRole === "Flex",
        mainRoleSnapshot: mainRole || null,
        secondaryRoleSnapshot: player.secondaryRole?.trim() || null,
        rank,
        rankStars: Number.isInteger(player.rankStars) ? Math.max(0, player.rankStars) : 0,
        rankScore,
        createdAt:
          typeof player.createdAt === "number" ? player.createdAt : Number.MAX_SAFE_INTEGER,
      };
    })
    .filter((player) => player.playerId && player.name && player.nickname);
}

export const generateTeams = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    regenerate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (parseParticipantMode(tournament.participantMode) !== "team") {
      throw new ConvexError("Generate Team hanya tersedia untuk tournament team.");
    }
    if (!["draft", "registration_open", "registration_closed"].includes(tournament.status)) {
      throw new ConvexError("Team terkunci setelah tournament siap dimulai.");
    }
    const stages = await listStages(ctx, tournament._id);
    if (
      stages.some((stage: any) => ["ready", "active", "completed", "locked"].includes(stage.status))
    ) {
      throw new ConvexError("Team terkunci setelah stage diterapkan.");
    }
    const room: any = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");
    const roomPlayers = await listRoomPlayers(ctx, room);
    const existing = await listParticipants(ctx, tournament._id);
    const existingTeams = existing.filter((participant: any) => participant.sourceType === "team");
    if (
      existingTeams.some((participant: any) => participant.status === "selected") &&
      !args.regenerate
    ) {
      throw new ConvexError("Team sudah tersedia. Gunakan Review Team untuk memeriksanya.");
    }
    if (args.regenerate) {
      const matches = await ctx.db
        .query("tournamentMatches")
        .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
        .collect();
      if (matches.length > 0) {
        throw new ConvexError("Hapus atau selesaikan draft bracket sebelum regenerate team.");
      }
    }

    const selectedPlayerIds = new Set(
      existing
        .filter(
          (participant: any) =>
            participant.sourceType === "player" &&
            participant.status === "selected" &&
            participant.sourcePlayerId,
        )
        .map((participant: any) => String(participant.sourcePlayerId)),
    );
    const roomEntrants = resolveRoomTournamentEntrants({
      participantMode: "team",
      roomPlayers: roomPlayers.map((player: any) => ({
        id: String(player._id),
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        secondaryRole: player.secondaryRole,
        rank: player.rank,
        status: player.status,
        isValid: player.isValid,
        createdAt: player.createdAt,
        canonicalId: tournamentParticipantIdentityKey(player),
        teamName: player.teamName,
        registeredTeamName: player.registeredTeamName,
      })),
      participants: existing.map((participant: any) => ({
        sourcePlayerId: participant.sourcePlayerId ? String(participant.sourcePlayerId) : undefined,
        sourceTeamName: participant.sourceTeamName,
        status: participant.status,
      })),
    });
    const roomPlayerById = new Map(roomPlayers.map((player: any) => [String(player._id), player]));
    const eligibleRoomPlayers = roomEntrants
      .filter(
        (entrant) =>
          entrant.eligible && (!selectedPlayerIds.size || selectedPlayerIds.has(entrant.id)),
      )
      .map((entrant) => roomPlayerById.get(entrant.id))
      .filter(Boolean);
    const savedSelections = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect();
    const savedSource = buildCompetitiveTeamInputFromSavedSelection({
      roomId: String(room._id),
      savedSelections: savedSelections.map((row: any) => ({
        playerId: String(row.playerId),
        selectionStatus: row.selectionStatus,
        roleUsed: row.roleUsed,
        fallbackUsed: row.fallbackUsed,
        mainRoleSnapshot: row.mainRoleSnapshot,
        secondaryRoleSnapshot: row.secondaryRoleSnapshot,
        rankScore: row.rankScore,
        generatedAt: row.generatedAt,
      })),
      players: eligibleRoomPlayers.map((player: any) => ({
        _id: String(player._id),
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        secondaryRole: player.secondaryRole,
        rank: player.rank,
        rankStars: player.rankStars,
        status: player.status,
        isValid: player.isValid,
        createdAt: player.createdAt,
        roomId: String(player.roomId ?? room._id),
      })),
    });
    const sourcePlayers = savedSource.players.length
      ? savedSource.players
      : fallbackCompetitivePlayers(eligibleRoomPlayers);
    if (sourcePlayers.length < tournament.teamSize * 2) {
      throw new ConvexError(
        `Minimal ${tournament.teamSize * 2} peserta eligible untuk membuat dua team penuh.`,
      );
    }
    const catalog = await loadActiveTeamCatalog(ctx);
    const generated = generateBalancedCompetitiveTeams(sourcePlayers, {
      teamSize: tournament.teamSize,
      includeFlex: true,
      includeWaitlist: false,
      catalog,
    });
    const now = Date.now();
    const existingBySource = new Map(
      existingTeams.map((participant: any) => [
        String(participant.sourceTeamName ?? "")
          .trim()
          .toLowerCase(),
        participant,
      ]),
    );
    for (const participant of existingTeams) {
      if (participant.status === "reserve") continue;
      await ctx.db.patch(participant._id, { status: "reserve", seed: undefined, updatedAt: now });
    }
    for (const team of generated.teams) {
      const key = team.teamName.toLowerCase();
      const catalogTeam = catalog[team.teamIndex - 1];
      if (!catalogTeam) throw new ConvexError("Identity catalog team tidak ditemukan.");
      const fields = {
        sourceType: "team",
        sourceTeamName: team.teamName,
        displayName: team.teamName,
        nameSource: "catalog",
        catalogIdentity: snapshotTournamentTeamIdentity(catalogTeam),
        status: "selected",
        seed: team.teamIndex,
        rosterPlayerIds: team.players.map((player) => player.playerId as Id<"players">),
        updatedAt: now,
      };
      const current = existingBySource.get(key);
      if (current) await ctx.db.patch(current._id, fields);
      else {
        await ctx.db.insert("tournamentParticipants", {
          tournamentId: tournament._id,
          ...fields,
          createdAt: now,
        });
      }
    }
    const actor = await canonicalActor(ctx, session);
    const revision = tournament.revision + 1;
    await ctx.db.patch(tournament._id, { revision, updatedAt: now, updatedBy: actor });
    await writeAudit(ctx, {
      roomId: room._id,
      tournamentId: tournament._id,
      actor,
      action: "tournament.teams.generate",
      after: JSON.stringify({
        teamCount: generated.teams.length,
        playerCount: sourcePlayers.length,
      }),
    });
    return {
      revision,
      teamCount: generated.teams.length,
      assignedPlayerCount: generated.teams.reduce((sum, team) => sum + team.players.length, 0),
      warnings: generated.warnings,
    };
  },
});

export const saveFormat = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    formatPreset: v.string(),
    groupCount: v.number(),
    topN: v.number(),
    advancementMode: v.optional(v.string()),
    bestOf: v.number(),
    seedingMethod: v.optional(v.string()),
    thirdPlace: v.optional(v.boolean()),
    finalBestOf: v.optional(v.number()),
    finalStageSize: v.optional(v.number()),
    maxTeamsPerGroup: v.optional(v.number()),
    customStages: v.optional(
      v.array(
        v.object({
          type: v.string(),
          groupCount: v.number(),
          topN: v.optional(v.number()),
          advancementMode: v.optional(v.string()),
          bestOf: v.number(),
          finalStageSize: v.optional(v.number()),
        }),
      ),
    ),
    confirmScheduleLoss: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const access = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const session = access.session;
    const tournament = await getTournament(ctx, args.tournamentId);
    if (
      !["draft", "registration_open", "registration_closed", "ready"].includes(tournament.status)
    ) {
      throw new ConvexError("Format terkunci setelah tournament siap dimulai.");
    }
    const currentStages = await listStages(ctx, tournament._id);
    const currentMatches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect();
    if (
      currentMatches.some((match: any) => match.status === "finished") ||
      currentStages.some((stage: any) => ["active", "completed", "locked"].includes(stage.status))
    ) {
      throw new ConvexError(
        "Struktur tidak dapat diubah karena sudah ada pertandingan berjalan atau hasil match.",
      );
    }
    const participants = (await listParticipants(ctx, tournament._id)).filter(
      (participant: any) => participant.status === "selected",
    );
    const formatPreset = parsePreset(args.formatPreset);
    const seedingMethod = args.seedingMethod ?? "standings";
    if (!["standings", "snake", "manual"].includes(seedingMethod)) {
      throw new ConvexError("Seeding method tidak valid.");
    }
    const balancedPreset =
      participants.length >= 2 &&
      ["round_robin", "round_robin_to_single", "round_robin_to_double"].includes(formatPreset);
    const advancementMode = balancedPreset
      ? "per_group"
      : (args.advancementMode ?? (args.groupCount > 1 ? "per_group" : "overall"));
    if (!["overall", "per_group"].includes(advancementMode)) {
      throw new ConvexError("Qualification mode tidak valid.");
    }
    let plans = createPresetStages(formatPreset, {
      groupCount: balancedPreset ? undefined : args.groupCount,
      topN: args.topN,
      bestOf: args.bestOf,
      advancementMode: advancementMode as "overall" | "per_group",
      finalStageSize: args.finalStageSize,
      balanced: balancedPreset ? true : undefined,
      maxTeamsPerGroup: args.maxTeamsPerGroup,
    });
    if (formatPreset === "custom") {
      if (!args.customStages?.length) throw new ConvexError("Custom stages belum diisi.");
      plans = args.customStages.map((input, index) => {
        if (!["round_robin", "single_elimination", "double_elimination"].includes(input.type)) {
          throw new ConvexError("Custom stage type belum didukung.");
        }
        const config: StageConfig = {
          groupCount: input.type === "round_robin" ? input.groupCount : 1,
          bestOf: input.bestOf,
          pointsWin: 3,
          pointsLoss: 0,
          advancement:
            index < args.customStages!.length - 1
              ? {
                  mode: input.advancementMode === "per_group" ? "per_group" : "overall",
                  topN: input.topN ?? 2,
                  finalStageSize: input.finalStageSize,
                }
              : undefined,
          seedingMethod: input.type === "round_robin" ? undefined : "standings",
          grandFinalReset: input.type === "double_elimination" ? false : undefined,
        };
        return {
          order: index + 1,
          type: input.type,
          name:
            input.type === "round_robin"
              ? input.groupCount > 1
                ? "Group Stage"
                : "Round Robin"
              : input.type === "single_elimination"
                ? "Single Elimination"
                : "Double Elimination",
          status: "configured",
          source: index === 0 ? "tournament" : "previous_stage",
          config,
        } as TournamentStagePlan;
      });
    }
    plans = plans.map((plan) => {
      const config = {
        ...plan.config,
        groupCount:
          plan.type === "round_robin" && plan.config.balanced && participants.length >= 2
            ? resolveBalancedGroupSizes(
                participants.length,
                plan.config.maxTeamsPerGroup ?? args.maxTeamsPerGroup ?? 8,
              ).length
            : plan.config.groupCount,
        seedingMethod: plan.type === "round_robin" ? undefined : (seedingMethod as any),
        thirdPlace: plan.type === "single_elimination" ? Boolean(args.thirdPlace) : undefined,
        finalBestOf:
          plan.type === "single_elimination" || plan.type === "double_elimination"
            ? args.finalBestOf
            : undefined,
      };
      return { ...plan, config };
    });
    const validation = validateStagePlan(plans, participants.length, {
      allowUnselectedParticipants: participants.length < 2,
    });
    if (!validation.ok) throw new ConvexError(validation.reason);
    const serialized = JSON.stringify(plans.map((plan) => ({ ...plan, status: undefined })));
    const currentSerialized = JSON.stringify(
      currentStages.map((current: any) => ({ ...rowToPlan(current), status: undefined })),
    );
    if (serialized === currentSerialized && tournament.formatPreset === formatPreset) {
      return { revision: tournament.revision, changed: false };
    }
    if (
      currentMatches.some((match: any) => match.scheduledAt !== undefined) &&
      !args.confirmScheduleLoss
    ) {
      throw new ConvexError(
        `Jadwal ${currentMatches.filter((m: any) => m.scheduledAt !== undefined).length} match akan hilang. Konfirmasi untuk ganti format.`,
      );
    }
    for (const match of currentMatches) await ctx.db.delete(match._id);
    for (const current of currentStages) await ctx.db.delete(current._id);
    const now = Date.now();
    const revision = tournament.revision + 1;
    let previousStageId: any;
    for (const plan of plans) {
      previousStageId = await ctx.db.insert("tournamentStages", {
        tournamentId: tournament._id,
        order: plan.order,
        type: plan.type,
        name: plan.name,
        status: "configured",
        config: JSON.stringify(plan.config),
        sourceStageId: plan.order > 1 ? previousStageId : undefined,
        revision,
        createdAt: now,
        updatedAt: now,
      });
    }
    const actor = await canonicalActor(ctx, session);
    await ctx.db.patch(tournament._id, {
      formatPreset,
      status: tournament.status === "ready" ? "draft" : tournament.status,
      activeStageId: undefined,
      revision,
      updatedAt: now,
      updatedBy: actor,
    });
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.format.save",
      after: JSON.stringify({ formatPreset, stageCount: plans.length }),
    });
    return { revision, changed: true, bracketRegenerationRequired: currentMatches.length > 0 };
  },
});

export const previewStage = query({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    expectedRevision: v.number(),
  },
  handler: async (ctx, args) => {
    await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.revision !== args.expectedRevision) {
      throw new ConvexError("Preview stale. Muat ulang konfigurasi terbaru.");
    }
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) {
      throw new ConvexError("Stage tidak ditemukan.");
    }
    if (["active", "completed", "locked"].includes(stage.status)) {
      throw new ConvexError("Stage yang sudah dimulai tidak dapat dipreview ulang.");
    }
    const { preview, previewToken, teamReadiness } = await computePreview(ctx, tournament, stage);
    return { ...preview, previewToken, revision: tournament.revision, teamReadiness };
  },
});

async function propagateResolvedMatches(ctx: DbCtx, stageId: any) {
  const matches = await listStageMatches(ctx, stageId);
  const byKey = new Map<string, any>(matches.map((match: any) => [match.matchKey, match]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const match of matches) {
      if (!["finished", "bye"].includes(match.status)) continue;
      for (const edge of [
        {
          key: match.nextMatchKey,
          slot: match.nextSlot,
          participantId: match.winnerParticipantId,
        },
        {
          key: match.loserNextMatchKey,
          slot: match.loserNextSlot,
          participantId: match.loserParticipantId,
        },
      ]) {
        if (!edge.key || !edge.participantId) continue;
        const target = byKey.get(edge.key);
        if (!target) throw new ConvexError("Bracket link tidak konsisten.");
        const field = edge.slot === "B" ? "participantBId" : "participantAId";
        if (target[field] && target[field] !== edge.participantId) {
          throw new ConvexError("Participant bracket terduplikasi pada slot tujuan.");
        }
        if (!target[field]) {
          target[field] = edge.participantId;
          await ctx.db.patch(target._id, { [field]: edge.participantId, updatedAt: Date.now() });
          changed = true;
        }
      }
    }
    for (const match of matches) {
      if (match.status !== "scheduled") continue;
      const incoming = matches.filter(
        (source: any) =>
          source.nextMatchKey === match.matchKey || source.loserNextMatchKey === match.matchKey,
      );
      if (
        incoming.length === 0 ||
        !incoming.every((source: any) => ["finished", "bye"].includes(source.status))
      ) {
        continue;
      }
      const participantIds = [match.participantAId, match.participantBId].filter(Boolean);
      if (participantIds.length > 1) continue;
      match.status = "bye";
      match.winnerParticipantId = participantIds[0];
      await ctx.db.patch(match._id, {
        status: "bye",
        winnerParticipantId: participantIds[0],
        updatedAt: Date.now(),
      });
      changed = true;
    }
  }
}

export const updateGroupAssignments = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    expectedRevision: v.number(),
    assignments: v.array(
      v.object({
        participantId: v.id("tournamentParticipants"),
        group: v.string(),
      }),
    ),
    confirmScheduleLoss: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.revision !== args.expectedRevision) {
      throw new ConvexError("Pembagian grup sudah berubah. Muat ulang sebelum menyimpan.");
    }
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id || stage.type !== "round_robin") {
      throw new ConvexError("Stage group round robin tidak ditemukan.");
    }
    if (["active", "completed", "locked"].includes(stage.status)) {
      throw new ConvexError(
        "Team tidak dapat dipindahkan karena Stage 1 sudah memiliki hasil pertandingan.",
      );
    }
    const participants = (await stageParticipantRows(ctx, tournament._id, stage)).filter(
      (participant: any) => participant.status === "selected",
    );
    const expectedIds = new Set(participants.map((participant: any) => String(participant._id)));
    const assignedIds = args.assignments.map((assignment) => String(assignment.participantId));
    const config = parseConfig(stage.config);
    const groupCount =
      config.balanced && participants.length >= 2
        ? resolveBalancedGroupSizes(participants.length, config.maxTeamsPerGroup ?? 8).length
        : config.groupCount;
    const groupNames = new Set(Array.from({ length: groupCount }, (_, index) => groupLabel(index)));
    if (
      args.assignments.length !== participants.length ||
      new Set(assignedIds).size !== assignedIds.length ||
      assignedIds.some((participantId) => !expectedIds.has(participantId)) ||
      args.assignments.some((assignment) => !groupNames.has(assignment.group))
    ) {
      throw new ConvexError(
        "Setiap team terpilih harus berada tepat satu kali di group yang valid.",
      );
    }
    const counts = new Map<string, number>();
    for (const assignment of args.assignments) {
      counts.set(assignment.group, (counts.get(assignment.group) ?? 0) + 1);
    }
    if ([...groupNames].some((group) => (counts.get(group) ?? 0) < 2)) {
      throw new ConvexError("Setiap group membutuhkan minimal 2 team.");
    }
    if (
      config.balanced &&
      [...counts.values()].some((count) => count > (config.maxTeamsPerGroup ?? 8))
    ) {
      throw new ConvexError(`Group tidak boleh melebihi ${config.maxTeamsPerGroup ?? 8} team.`);
    }
    const assignmentById = new Map(
      args.assignments.map((assignment) => [String(assignment.participantId), assignment.group]),
    );
    const changed = participants.some(
      (participant: any) => participant.group !== assignmentById.get(String(participant._id)),
    );
    if (!changed) return { changed: false, revision: tournament.revision };

    const existingMatches = await listStageMatches(ctx, stage._id);
    if (existingMatches.some(hasCompetitiveResult)) {
      throw new ConvexError(
        "Team tidak dapat dipindahkan karena Stage 1 sudah memiliki hasil pertandingan.",
      );
    }
    const scheduledMatches = existingMatches.filter(
      (match: any) => match.scheduledAt !== undefined,
    );
    if (scheduledMatches.length > 0 && !args.confirmScheduleLoss) {
      throw new ConvexError(
        `Jadwal ${scheduledMatches.length} match akan hilang. Konfirmasi untuk ubah pembagian grup.`,
      );
    }
    const now = Date.now();
    for (const participant of participants) {
      await ctx.db.patch(participant._id, {
        group: assignmentById.get(String(participant._id)),
        updatedAt: now,
      });
    }
    for (const match of existingMatches) await ctx.db.delete(match._id);
    const revision = tournament.revision + 1;
    await ctx.db.patch(stage._id, {
      status: "configured",
      participantIds: undefined,
      groupAssignmentSource: "admin",
      appliedRevision: undefined,
      previewToken: undefined,
      teamRosterFingerprint: undefined,
      revision,
      updatedAt: now,
    });
    const actor = await canonicalActor(ctx, session);
    await ctx.db.patch(tournament._id, { revision, updatedAt: now, updatedBy: actor });
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.groups.update",
      after: JSON.stringify({ stage: stage.order, assignments: args.assignments.length }),
    });
    return { changed: true, revision, resetMatchCount: existingMatches.length };
  },
});

export const applyStage = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    expectedRevision: v.number(),
    previewToken: v.string(),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
    const tournament = await getTournament(ctx, args.tournamentId);
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) {
      throw new ConvexError("Stage tidak ditemukan.");
    }
    const existing = await listStageMatches(ctx, stage._id);
    const { preview, previewToken, teamReadiness } = await computePreview(ctx, tournament, stage);
    const decision = decideStageApply({
      tournamentRevision: tournament.revision,
      expectedRevision: args.expectedRevision,
      stageStatus: stage.status as any,
      appliedRevision: stage.appliedRevision,
      storedPreviewToken: stage.previewToken,
      inputPreviewToken: args.previewToken,
      recomputedPreviewToken: previewToken,
      existingMatchCount: existing.length,
    });
    if (decision.action === "idempotent") {
      return { applied: true, idempotent: true, matchCount: existing.length };
    }
    if (decision.action === "reject") throw new ConvexError(decision.reason);
    const now = Date.now();
    const stageConfig = parseConfig(stage.config);
    for (const group of preview.groups) {
      for (const participantId of group.participantIds) {
        await ctx.db.patch(participantId as any, { group: group.name, updatedAt: now });
      }
    }
    for (const match of preview.matches) {
      await ctx.db.insert("tournamentMatches", {
        tournamentId: tournament._id,
        stageId: stage._id,
        matchKey: match.key,
        group: match.group,
        bracketSection: match.section,
        round: match.round,
        matchNumber: match.matchNumber,
        participantAId: match.participantAId as any,
        participantBId: match.participantBId as any,
        winnerParticipantId: match.winnerParticipantId as any,
        status: match.status,
        nextMatchKey: match.nextMatchKey,
        nextSlot: match.nextSlot,
        loserNextMatchKey: match.loserNextMatchKey,
        loserNextSlot: match.loserNextSlot,
        bestOf:
          stageConfig.finalBestOf !== undefined &&
          (match.section === "grand_final" ||
            (stage.type === "single_elimination" &&
              !match.nextMatchKey &&
              match.section !== "third_place"))
            ? stageConfig.finalBestOf
            : stageConfig.bestOf,
        revision: tournament.revision,
        createdAt: now,
        updatedAt: now,
      });
    }
    await propagateResolvedMatches(ctx, stage._id);
    await ctx.db.patch(stage._id, {
      status: "ready",
      participantIds: (await stageParticipantRows(ctx, tournament._id, stage)).map(
        (participant: any) => participant._id,
      ),
      teamRosterFingerprint: teamReadiness?.rosterFingerprint,
      groupAssignmentSource: stage.groupAssignmentSource ?? "auto",
      appliedRevision: tournament.revision,
      previewToken,
      updatedAt: now,
    });
    const actor = await canonicalActor(ctx, session);
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.stage.apply",
      after: JSON.stringify({ stage: stage.order, matchCount: preview.matches.length }),
    });
    return { applied: true, idempotent: false, matchCount: preview.matches.length };
  },
});

export const transition = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    event: v.string(),
    confirmEarlyStart: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (!TOURNAMENT_EVENTS.includes(args.event as any)) {
      throw new ConvexError("Tournament event tidak valid.");
    }
    if (args.event === "start" && tournament.status === "ongoing") {
      return {
        status: "ongoing",
        idempotent: true,
        activeStageId: tournament.activeStageId,
        startedAt: tournament.startedAt,
      };
    }
    if (args.event === "open_registration" || args.event === "close_registration") {
      const room: any = await ctx.db.get(tournament.roomId);
      if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
      if (["Archived", "Finished"].includes(room.status)) {
        throw new ConvexError("Room archived atau finished tidak dapat mengubah registration.");
      }
      const now = Date.now();
      if (args.event === "open_registration") {
        const closeAt = room.registrationAutoCloseAt ?? room.registrationDeadlineAt;
        const closeTime = closeAt ? new Date(closeAt).getTime() : Number.NaN;
        if (!Number.isNaN(closeTime) && closeTime <= now) {
          throw new ConvexError(
            "Deadline auto-close sudah lewat. Perbarui deadline sebelum membuka kembali registration.",
          );
        }
        await ctx.db.patch(room._id, {
          status: room.status === "Closed" ? "Open" : room.status,
          registrationState: "open",
          registrationOpenedAt: now,
          registrationClosedAt: undefined,
          registrationClosedReason: undefined,
          updatedAt: now,
        });
      } else {
        await ctx.db.patch(room._id, {
          registrationState: "closed",
          registrationClosedAt: now,
          registrationClosedReason: "manual",
          updatedAt: now,
        });
      }
      await writeAudit(ctx, {
        roomId: room._id,
        tournamentId: tournament._id,
        actor: await canonicalActor(ctx, session),
        action: `tournament.${args.event}`,
        before: room.registrationState ?? room.status,
        after: args.event === "open_registration" ? "open" : "closed:manual",
      });
      return {
        status: tournament.status,
        registrationState: args.event === "open_registration" ? "open" : "closed",
      };
    }
    const verdict =
      tournament.status === "draft" && args.event === "mark_ready"
        ? ({ ok: true, state: "ready" } as const)
        : tournamentTransition(
            tournament.status as TournamentStatus,
            args.event as TournamentEvent,
          );
    if (!verdict.ok) throw new ConvexError(verdict.reason);
    const stages = await listStages(ctx, tournament._id);
    const participants = (await listParticipants(ctx, tournament._id)).filter(
      (participant: any) => participant.status === "selected",
    );
    let activeStageId = tournament.activeStageId;
    if (args.event === "mark_ready") {
      if (participants.length < 2 || stages.length === 0 || stages[0].status !== "ready") {
        throw new ConvexError("Participant dan stage pertama harus valid sebelum Ready.");
      }
    }
    if (args.event === "start") {
      const first = stages[0];
      const room = await ctx.db.get(tournament.roomId);
      if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
      const matches = (
        await Promise.all(stages.map((stage) => listStageMatches(ctx, stage._id)))
      ).flat();
      const rosterReadiness = await resolveTeamReadiness(ctx, tournament, participants);
      assertTeamReadiness(rosterReadiness);
      assertTeamRosterRevision(first, rosterReadiness);
      const readiness = startReadiness(tournament, room, stages, participants, matches);
      if (!readiness.canStart) throw new ConvexError(readiness.blockers[0]);
      if (readiness.requiresConfirmation && !args.confirmEarlyStart) {
        throw new ConvexError(readiness.warnings[0]);
      }
      await ctx.db.patch(first._id, { status: "active", updatedAt: Date.now() });
      activeStageId = first._id;
    }
    if (
      args.event === "complete" &&
      stages.some((stage: any) => !["completed", "locked"].includes(stage.status))
    ) {
      throw new ConvexError("Semua stage harus selesai sebelum tournament ditutup.");
    }
    const actor = await canonicalActor(ctx, session);
    const now = Date.now();
    await ctx.db.patch(tournament._id, {
      status: verdict.state,
      activeStageId,
      startedAt: args.event === "start" ? (tournament.startedAt ?? now) : tournament.startedAt,
      archivedAt: verdict.state === "archived" ? now : tournament.archivedAt,
      updatedAt: now,
      updatedBy: actor,
    });
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: `tournament.${args.event}`,
      before: tournament.status,
      after: verdict.state,
    });
    return {
      status: verdict.state,
      idempotent: false,
      activeStageId,
      startedAt: args.event === "start" ? (tournament.startedAt ?? now) : tournament.startedAt,
    };
  },
});

export const startStage = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.status !== "ongoing") throw new ConvexError("Tournament belum berjalan.");
    const stage = await ctx.db.get(args.stageId);
    if (
      !stage ||
      stage.tournamentId !== tournament._id ||
      (stage.status !== "ready" && stage.status !== "published")
    ) {
      throw new ConvexError("Stage belum siap dimulai.");
    }
    const stages = await listStages(ctx, tournament._id);
    const previous = stages.find((candidate: any) => candidate.order === stage.order - 1);
    if (previous && previous.status !== "completed") {
      throw new ConvexError("Stage sebelumnya belum selesai.");
    }
    const participants = await listParticipants(ctx, tournament._id);
    const rosterReadiness = await resolveTeamReadiness(ctx, tournament, participants);
    assertTeamReadiness(rosterReadiness);
    assertTeamRosterRevision(stages[0], rosterReadiness);
    const actor = await canonicalActor(ctx, session);
    await ctx.db.patch(stage._id, { status: "active", updatedAt: Date.now() });
    await ctx.db.patch(tournament._id, {
      activeStageId: stage._id,
      updatedAt: Date.now(),
      updatedBy: actor,
    });
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.stage.start",
      after: String(stage.order),
    });
    return { status: "active" };
  },
});

async function finishStageWhenSettled(ctx: DbCtx, stage: any) {
  const matches = await listStageMatches(ctx, stage._id);
  if (
    matches.length > 0 &&
    matches.every((match: any) => match.status === "finished" || match.status === "bye")
  ) {
    await ctx.db.patch(stage._id, { status: "completed", updatedAt: Date.now() });
    return true;
  }
  return false;
}

async function finishTournamentWhenSettled(
  ctx: DbCtx,
  tournament: Doc<"tournaments">,
  stage: Doc<"tournamentStages">,
) {
  const stages = await listStages(ctx, tournament._id);
  if (stages.at(-1)?._id !== stage._id) return false;
  const matches = await listStageMatches(ctx, stage._id);
  const finalMatch = [...matches]
    .filter(
      (match) =>
        !match.nextMatchKey && match.bracketSection !== "third_place" && match.winnerParticipantId,
    )
    .sort((a, b) => b.round - a.round || b.matchNumber - a.matchNumber)[0];
  await ctx.db.patch(tournament._id, {
    status: "completed",
    completedAt: Date.now(),
    championParticipantId: finalMatch?.winnerParticipantId,
    updatedAt: Date.now(),
  });
  return true;
}

export const updateMatchResult = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("tournamentMatches"),
    scoreA: v.number(),
    scoreB: v.number(),
    confirmEarlyStart: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const access = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const session = access.session;
    const match = await ctx.db.get(args.matchId);
    if (!match) throw new ConvexError("Match tidak ditemukan.");
    const tournament = await getTournament(ctx, match.tournamentId);
    const stage = await ctx.db.get(match.stageId);
    if (
      match.status === "finished" &&
      match.scoreA === args.scoreA &&
      match.scoreB === args.scoreB
    ) {
      return {
        completed: stage?.status === "completed",
        idempotent: true,
        winnerParticipantId: match.winnerParticipantId,
      };
    }
    if (!stage) throw new ConvexError("Stage match tidak ditemukan.");
    if (
      typeof match.scheduledAt === "number" &&
      match.scheduledAt > Date.now() &&
      !args.confirmEarlyStart
    ) {
      throw new ConvexError(
        "Jadwal match belum tiba. Konfirmasi untuk memasukkan hasil lebih awal.",
      );
    }
    const capability = resolveMatchScoreCapability(tournament.status, stage.status, match);
    if (!capability.canEditScore) {
      throw new ConvexError(capability.reason ?? "Score match belum dapat diubah.");
    }
    if (!match.participantAId || !match.participantBId) {
      throw new ConvexError("Participant match belum lengkap.");
    }
    if (
      !Number.isInteger(args.scoreA) ||
      !Number.isInteger(args.scoreB) ||
      args.scoreA < 0 ||
      args.scoreB < 0 ||
      args.scoreA === args.scoreB
    ) {
      throw new ConvexError("Score harus bilangan non-negatif dan tidak boleh seri.");
    }
    const winsNeeded = Math.ceil(match.bestOf / 2);
    if (Math.max(args.scoreA, args.scoreB) !== winsNeeded) {
      throw new ConvexError(`Pemenang best-of-${match.bestOf} harus mencapai ${winsNeeded}.`);
    }
    const winnerParticipantId =
      args.scoreA > args.scoreB ? match.participantAId : match.participantBId;
    const loserParticipantId =
      args.scoreA > args.scoreB ? match.participantBId : match.participantAId;
    const now = Date.now();
    await ctx.db.patch(match._id, {
      scoreA: args.scoreA,
      scoreB: args.scoreB,
      winnerParticipantId,
      loserParticipantId,
      status: "finished",
      updatedAt: now,
    });
    if (stage.type === "single_elimination") {
      await ctx.db.patch(winnerParticipantId, { eliminatedAt: undefined, updatedAt: now });
      await ctx.db.patch(loserParticipantId, { eliminatedAt: now, updatedAt: now });
    }
    await propagateResolvedMatches(ctx, stage._id);
    const completed = await finishStageWhenSettled(ctx, stage);
    const tournamentCompleted = completed
      ? await finishTournamentWhenSettled(ctx, tournament, stage)
      : false;
    const actor = await canonicalActor(ctx, session);
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.match.result",
      after: JSON.stringify({
        matchKey: match.matchKey,
        scoreA: args.scoreA,
        scoreB: args.scoreB,
      }),
    });
    return {
      completed,
      tournamentCompleted,
      idempotent: false,
      winnerParticipantId,
    };
  },
});

export const setTournamentMatchSchedule = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    matchId: v.id("tournamentMatches"),
    scheduledAt: v.union(v.number(), v.null()),
    confirmPast: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const access = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const session = access.session;
    const match = await ctx.db.get(args.matchId);
    if (!match || match.tournamentId !== args.tournamentId) {
      throw new ConvexError("Match tidak ditemukan.");
    }
    const tournament = await getTournament(ctx, match.tournamentId);
    if (!tournament) throw new ConvexError("Tournament tidak ditemukan.");
    const verdict = resolveMatchScheduleEditPolicy({
      matchStatus: match.status,
      requestedScheduledAt: args.scheduledAt,
      currentScheduledAt: match.scheduledAt,
      now: Date.now(),
    });
    if (!verdict.ok) throw new ConvexError(verdict.reason);
    if (verdict.requiresPastConfirmation && !args.confirmPast) {
      throw new ConvexError("Waktu yang dipilih sudah lewat. Konfirmasi untuk melanjutkan.");
    }
    if (verdict.action === "noop") {
      return { updated: false, match: false, action: verdict.action };
    }
    const before = match.scheduledAt;
    const after = verdict.action === "clear" ? undefined : args.scheduledAt;
    const now = Date.now();
    await ctx.db.patch(match._id, {
      scheduledAt: after as number | undefined,
      updatedAt: now,
    });
    const actor = await canonicalActor(ctx, session);
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.match_schedule.update",
      before: before !== undefined ? String(before) : undefined,
      after: after !== undefined ? String(after) : undefined,
    });
    return { updated: true, match: match._id, action: verdict.action };
  },
});

export const correctMatchResult = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("tournamentMatches"),
    scoreA: v.number(),
    scoreB: v.number(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const reason = args.reason.trim();
    if (!reason) throw new ConvexError("Alasan koreksi wajib diisi.");
    const match = await ctx.db.get(args.matchId);
    if (!match) throw new ConvexError("Match tidak ditemukan.");
    if (match.status !== "finished")
      throw new ConvexError("Hanya match selesai yang dapat dikoreksi.");
    const tournament = await getTournament(ctx, match.tournamentId);
    const stage = await ctx.db.get(match.stageId);
    const stages = await listStages(ctx, tournament._id);
    const isFinalStage = stages.at(-1)?._id === stage?._id;
    if (
      !stage ||
      stage.tournamentId !== tournament._id ||
      !["active", "completed"].includes(stage.status) ||
      !(tournament.status === "ongoing" || (tournament.status === "completed" && isFinalStage))
    ) {
      throw new ConvexError(
        tournament.status === "completed"
          ? "Tournament sudah selesai dan hasil stage ini sudah memiliki dampak lanjutan."
          : "Match hanya dapat dikoreksi pada stage aktif atau stage yang baru selesai.",
      );
    }
    if (
      !match.participantAId ||
      !match.participantBId ||
      !match.winnerParticipantId ||
      !match.loserParticipantId
    ) {
      throw new ConvexError("Result match tidak memiliki participant lengkap.");
    }
    if (
      !Number.isInteger(args.scoreA) ||
      !Number.isInteger(args.scoreB) ||
      args.scoreA < 0 ||
      args.scoreB < 0 ||
      args.scoreA === args.scoreB
    ) {
      throw new ConvexError("Score harus bilangan non-negatif dan tidak boleh seri.");
    }
    const winsNeeded = Math.ceil(match.bestOf / 2);
    if (Math.max(args.scoreA, args.scoreB) !== winsNeeded) {
      throw new ConvexError(`Pemenang best-of-${match.bestOf} harus mencapai ${winsNeeded}.`);
    }
    const newWinnerId = args.scoreA > args.scoreB ? match.participantAId : match.participantBId;
    const newLoserId = args.scoreA > args.scoreB ? match.participantBId : match.participantAId;
    if (
      match.scoreA === args.scoreA &&
      match.scoreB === args.scoreB &&
      match.winnerParticipantId === newWinnerId &&
      match.loserParticipantId === newLoserId
    ) {
      return {
        completed: stage.status === "completed",
        idempotent: true,
        winnerParticipantId: newWinnerId,
      };
    }
    const downstreamMatches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_stageId", (q: any) => q.eq("stageId", stage._id))
      .collect();
    const downstreamConflict =
      stage.type === "round_robin" ||
      (newWinnerId === match.winnerParticipantId && newLoserId === match.loserParticipantId)
        ? []
        : downstreamMatches.filter(
            (dm: any) =>
              dm.status === "finished" &&
              [match.nextMatchKey, match.loserNextMatchKey].includes(dm.matchKey),
          );
    if (downstreamConflict.length > 0) {
      throw new ConvexError(
        "Hasil ini sudah digunakan oleh pertandingan berikutnya yang memiliki skor. Reset hasil pertandingan lanjutan terlebih dahulu sebelum mengubah pemenang.",
      );
    }
    if (stage.type === "round_robin") {
      const nextStage = stages.find((candidate: any) => candidate.order === stage.order + 1);
      if (nextStage) {
        const nextMatches = await listStageMatches(ctx, nextStage._id);
        if (
          ["ready", "published", "active", "completed", "locked"].includes(nextStage.status) ||
          nextMatches.length > 0 ||
          (nextStage.participantIds?.length ?? 0) > 0
        ) {
          throw new ConvexError(
            "Klasemen sudah digunakan untuk stage berikutnya. Reset stage berikutnya terlebih dahulu sebelum mengoreksi hasil.",
          );
        }
      }
    }
    const before = {
      matchId: String(match._id),
      matchKey: match.matchKey,
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerParticipantId: match.winnerParticipantId,
    };
    const now = Date.now();
    for (const edge of [
      {
        key: match.nextMatchKey,
        slot: match.nextSlot,
        previousParticipantId: match.winnerParticipantId,
        participantId: newWinnerId,
      },
      {
        key: match.loserNextMatchKey,
        slot: match.loserNextSlot,
        previousParticipantId: match.loserParticipantId,
        participantId: newLoserId,
      },
    ]) {
      if (!edge.key || edge.previousParticipantId === edge.participantId) continue;
      const target = downstreamMatches.find((candidate) => candidate.matchKey === edge.key);
      if (!target || target.status !== "scheduled") {
        throw new ConvexError("Koreksi winner diblokir karena advancement sudah berjalan.");
      }
      const field = edge.slot === "B" ? "participantBId" : "participantAId";
      if (target[field] !== edge.previousParticipantId) {
        throw new ConvexError("Slot advancement tidak lagi cocok dengan result lama.");
      }
      await ctx.db.patch(target._id, { [field]: edge.participantId, updatedAt: now });
    }
    await ctx.db.patch(match._id, {
      scoreA: args.scoreA,
      scoreB: args.scoreB,
      winnerParticipantId: newWinnerId,
      loserParticipantId: newLoserId,
      updatedAt: now,
    });
    if (stage.type === "single_elimination") {
      await ctx.db.patch(newWinnerId, { eliminatedAt: undefined, updatedAt: now });
      await ctx.db.patch(newLoserId, { eliminatedAt: now, updatedAt: now });
    }
    if (tournament.status === "completed" && isFinalStage) {
      await ctx.db.patch(tournament._id, {
        championParticipantId: newWinnerId,
        updatedAt: now,
      });
    }
    await propagateResolvedMatches(ctx, stage._id);
    const completed = await finishStageWhenSettled(ctx, stage);
    const actor = await canonicalActor(ctx, session);
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.match.correct",
      before: JSON.stringify(before),
      after: JSON.stringify({
        matchId: String(match._id),
        matchKey: match.matchKey,
        scoreA: args.scoreA,
        scoreB: args.scoreB,
        winnerParticipantId: newWinnerId,
        loserParticipantId: newLoserId,
        reason,
      }),
    });
    return { completed, idempotent: false, winnerParticipantId: newWinnerId };
  },
});

async function advancementPreview(ctx: DbCtx, tournament: any, stage: any) {
  if (stage.type !== "round_robin" || stage.status !== "completed") {
    throw new ConvexError("Advancement hanya tersedia setelah Round Robin selesai.");
  }
  const config = parseConfig(stage.config);
  if (!config.advancement) throw new ConvexError("Advancement rule belum dikonfigurasi.");
  const participants = await stageParticipantRows(ctx, tournament._id, stage);
  const matches = (await listStageMatches(ctx, stage._id)).filter(
    (match: any) => match.status === "finished",
  );
  const displayNameById = new Map(
    participants.map((participant: any) => [String(participant._id), participant.displayName]),
  );
  const groups =
    config.advancement.mode === "per_group" || config.balanced
      ? [...new Set(participants.map((participant: any) => participant.group ?? "A"))]
      : ["overall"];
  const perGroup = groups[0] !== "overall";
  const groupSizes = groups.map(
    (group) =>
      participants.filter((participant: any) => (participant.group ?? "A") === group).length,
  );
  const finalStageSize = config.advancement.finalStageSize;
  const qualifierSlots = perGroup
    ? finalStageSize !== undefined
      ? resolveQualifierSlots(groupSizes, finalStageSize)
      : groups.map(() => config.advancement!.topN)
    : [config.advancement.topN];
  const standings: Array<any> = [];
  const qualifierIds: string[] = [];
  const unresolvedParticipantIds: string[] = [];
  for (const [groupIndex, group] of groups.entries()) {
    const groupParticipants =
      group === "overall"
        ? participants
        : participants.filter((participant: any) => (participant.group ?? "A") === group);
    const groupIds = new Set(groupParticipants.map((participant: any) => String(participant._id)));
    const ranked = rankRoundRobin({
      participants: groupParticipants.map(coreParticipant),
      matches: matches
        .filter(
          (match: any) =>
            groupIds.has(String(match.participantAId)) &&
            groupIds.has(String(match.participantBId)),
        )
        .map((match: any) => ({
          participantAId: String(match.participantAId),
          participantBId: String(match.participantBId),
          scoreA: match.scoreA,
          scoreB: match.scoreB,
        })),
      pointsWin: config.pointsWin,
      pointsLoss: config.pointsLoss,
      topN: qualifierSlots[groupIndex],
    });
    standings.push(
      ...ranked.standings.map((row) => ({
        ...row,
        group: group === "overall" ? undefined : group,
        displayName: displayNameById.get(row.participantId) ?? "Participant",
      })),
    );
    qualifierIds.push(...ranked.qualifierIds);
    unresolvedParticipantIds.push(...ranked.unresolvedParticipantIds);
  }
  return {
    standings,
    qualifierIds,
    unresolvedParticipantIds: [...new Set(unresolvedParticipantIds)],
    canAdvance: unresolvedParticipantIds.length === 0,
    requiredQualifierCount: finalStageSize ?? qualifierSlots.reduce((sum, slots) => sum + slots, 0),
    qualifierSlots,
    qualifierSlotsByGroup: groups.map((group, index) => ({
      group: group === "overall" ? undefined : group,
      slots: qualifierSlots[index],
    })),
  };
}

export const previewAdvancement = query({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    expectedRevision: v.number(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.revision !== args.expectedRevision) {
      throw new ConvexError("Standings stale. Muat ulang data terbaru.");
    }
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) {
      throw new ConvexError("Stage tidak ditemukan.");
    }
    return await advancementPreview(ctx, tournament, stage);
  },
});

export const confirmAdvancement = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    expectedRevision: v.number(),
    manualQualifierIds: v.optional(v.array(v.id("tournamentParticipants"))),
    manualSeedOrder: v.optional(v.array(v.id("tournamentParticipants"))),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.revision !== args.expectedRevision) {
      throw new ConvexError("Standings stale. Muat ulang sebelum confirm.");
    }
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) {
      throw new ConvexError("Stage tidak ditemukan.");
    }
    const preview = await advancementPreview(ctx, tournament, stage);
    const manualQualifierIds = args.manualQualifierIds?.map(String);
    const manualSeedOrder = args.manualSeedOrder?.map(String);
    if (!preview.canAdvance && !args.manualQualifierIds) {
      throw new ConvexError("Tie belum terselesaikan. Pilih qualifier manual terlebih dahulu.");
    }
    const stages = await listStages(ctx, tournament._id);
    const nextStage = stages.find((candidate: any) => candidate.order === stage.order + 1);
    if (!nextStage) throw new ConvexError("Stage lanjutan tidak ditemukan.");
    const seedingMethod = parseConfig(nextStage.config).seedingMethod ?? "standings";
    if (seedingMethod === "manual" && !manualSeedOrder && !manualQualifierIds) {
      throw new ConvexError("Urutan seed manual belum dikonfirmasi.");
    }
    let chosen = manualQualifierIds ?? preview.qualifierIds;
    if (
      chosen.length !== preview.requiredQualifierCount ||
      new Set(chosen).size !== chosen.length
    ) {
      throw new ConvexError("Jumlah qualifier manual tidak sesuai advancement rule.");
    }
    const sourceParticipants = await stageParticipantRows(ctx, tournament._id, stage);
    const sourceIds = new Set(
      sourceParticipants.map((participant: any) => String(participant._id)),
    );
    if (chosen.some((id) => !sourceIds.has(id))) {
      throw new ConvexError("Qualifier bukan participant stage sumber.");
    }
    if (preview.qualifierSlotsByGroup.some((entry: any) => entry.group !== undefined)) {
      const groupById = new Map(
        sourceParticipants.map((participant: any) => [
          String(participant._id),
          participant.group ?? "A",
        ]),
      );
      const counts = new Map<string, number>();
      for (const id of chosen) {
        const group = groupById.get(id);
        counts.set(group ?? "", (counts.get(group ?? "") ?? 0) + 1);
      }
      if (
        preview.qualifierSlotsByGroup.some(
          (entry: any) => (counts.get(entry.group) ?? 0) !== entry.slots,
        )
      ) {
        throw new ConvexError("Qualifier manual harus mengikuti jumlah Top N setiap group.");
      }
    }
    if (manualSeedOrder) {
      if (
        manualSeedOrder.length !== chosen.length ||
        new Set(manualSeedOrder).size !== manualSeedOrder.length ||
        manualSeedOrder.some((id) => !chosen.includes(id))
      ) {
        throw new ConvexError("Urutan seed manual harus memakai qualifier yang sudah dipilih.");
      }
      chosen = manualSeedOrder;
    } else if (seedingMethod === "manual") {
      chosen = manualQualifierIds!;
    } else {
      chosen = orderQualifierIds(chosen, preview.standings, seedingMethod);
    }
    const existingMatches = await listStageMatches(ctx, nextStage._id);
    if (
      existingMatches.length > 0 ||
      ["active", "completed", "locked"].includes(nextStage.status)
    ) {
      throw new ConvexError("Stage lanjutan sudah diterapkan dan tidak boleh ditimpa.");
    }
    const now = Date.now();
    for (let index = 0; index < chosen.length; index++) {
      await ctx.db.patch(chosen[index] as any, {
        seed: index + 1,
        qualifyingRank: index + 1,
        updatedAt: now,
      });
    }
    const revision = tournament.revision + 1;
    await ctx.db.patch(nextStage._id, {
      participantIds: chosen as any,
      status: "configured",
      revision,
      updatedAt: now,
    });
    const actor = await canonicalActor(ctx, session);
    await ctx.db.patch(tournament._id, { revision, updatedAt: now, updatedBy: actor });
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.advancement.confirm",
      after: JSON.stringify({
        sourceStage: stage.order,
        qualifierCount: chosen.length,
        manual: Boolean(args.manualQualifierIds),
        seedingMethod,
      }),
    });
    return { revision, qualifierIds: chosen };
  },
});

export const publishStage = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    expectedRevision: v.number(),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (tournament.revision !== args.expectedRevision) {
      throw new ConvexError("Tournament sudah diubah pihak lain. Muat ulang.");
    }
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) {
      throw new ConvexError("Stage tidak ditemukan.");
    }
    if (stage.status !== "ready") {
      throw new ConvexError("Stage harus dalam status siap sebelum dipublikasikan.");
    }
    const existing = await listStageMatches(ctx, stage._id);
    if (existing.length === 0) {
      throw new ConvexError("Bracket stage belum digenerate.");
    }
    const room = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Tournament belum terhubung ke room yang valid.");
    if (stage.order === 1) {
      const participants = await listParticipants(ctx, tournament._id);
      const rosterReadiness = await resolveTeamReadiness(ctx, tournament, participants);
      assertTeamReadiness(rosterReadiness);
      assertTeamRosterRevision(stage, rosterReadiness);
      const publicationReadiness = startReadiness(
        { ...tournament, status: "ready" },
        { ...room, registrationState: "closed", registrationClosedReason: "manual" },
        [{ ...stage, status: "published" }],
        participants,
        existing,
      );
      if (!publicationReadiness.canStart) {
        throw new ConvexError(publicationReadiness.blockers[0]);
      }
      await ctx.db.patch(stage._id, {
        teamRosterFingerprint: rosterReadiness?.rosterFingerprint,
      });
    }
    const actor = await canonicalActor(ctx, session);
    const now = Date.now();
    await ctx.db.patch(stage._id, { status: "published", updatedAt: now });
    const patch: Record<string, any> = {
      revision: tournament.revision + 1,
      updatedAt: now,
      updatedBy: actor,
    };
    if (stage.order === 1 && tournament.status === "draft") {
      patch.status = "ready";
    }
    await ctx.db.patch(tournament._id, patch);
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.stage.publish",
      after: String(stage.order),
    });
    return { status: "published" };
  },
});

async function resolveParticipantProjection(
  ctx: DbCtx,
  participant: any,
): Promise<{
  participantType: string;
  participantId: string;
  displayName: string;
  shortName: string;
  profileUsername?: string;
  avatarUrl?: string;
  identityStatus?: string;
  teamIdentity?: TournamentTeamIdentity;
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

async function buildBracketData(ctx: DbCtx, tournamentId: any, stageId: any, participants: any[]) {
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
    })),
  };
}

export const getPublishedBracket = query({
  args: {
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
  },
  handler: async (ctx, args) => {
    const tournament = await getTournament(ctx, args.tournamentId);
    if (!tournament) return null;
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) return null;
    if (["draft", "configured", "generated"].includes(stage.status)) return null;
    const participants = await listParticipants(ctx, tournament._id);
    return await buildBracketData(ctx, tournament._id, stage._id, participants);
  },
});

export const getPublishedBracketForRoom = query({
  args: { roomCode: v.string() },
  handler: async (ctx, args) => {
    await requireVerifiedMemberWhenAuthenticated(ctx);
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode.trim()))
      .unique();
    if (!room) return null;
    const tournaments = (
      await ctx.db
        .query("tournaments")
        .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
        .collect()
    )
      .filter((tournament) => tournament.status !== "archived")
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const tournament = tournaments[0];
    if (!tournament) return { state: "unavailable", roomId: room._id };
    const stages = await listStages(ctx, tournament._id);
    const visibleStages = stages.filter((stage) =>
      ["published", "active", "completed", "locked"].includes(stage.status),
    );
    if (visibleStages.length === 0) {
      return {
        state: "unpublished",
        roomId: room._id,
        activeRevision: undefined,
        tournament: {
          _id: tournament._id,
          name: tournament.name,
          status: tournament.status,
          participantMode: tournament.participantMode,
        },
        participants: [],
        stages: [],
        matches: [],
        standings: [],
      };
    }
    const projection = await publicProjection(ctx, tournament);
    const visibleStageIds = new Set(visibleStages.map((stage) => stage._id));
    const activeStage =
      visibleStages.find((stage) => stage._id === tournament.activeStageId) ?? visibleStages[0];
    return {
      state: "published",
      roomId: room._id,
      activeRevision: activeStage.appliedRevision,
      ...projection,
      participants: projection.participants.map(
        ({ identityStatus: _private, ...participant }) => participant,
      ),
      stages: projection.stages.filter((stage: { _id: Id<"tournamentStages"> }) =>
        visibleStageIds.has(stage._id),
      ),
      matches: projection.matches.filter((match: { stageId: Id<"tournamentStages"> }) =>
        visibleStageIds.has(match.stageId),
      ),
      standings: projection.standings.filter((row: { stageId: Id<"tournamentStages"> }) =>
        visibleStageIds.has(row.stageId),
      ),
    };
  },
});

export const listTournamentBracketsForRoom = query({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const tournaments = await ctx.db
      .query("tournaments")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", args.roomId))
      .collect();
    const result: any[] = [];
    for (const tournament of tournaments) {
      const stages = await listStages(ctx, tournament._id);
      const published = stages.filter((s: any) =>
        ["ready", "published", "active", "completed"].includes(s.status),
      );
      if (published.length === 0) continue;
      const participants = await listParticipants(ctx, tournament._id);
      for (const stage of published) {
        const bracket = await buildBracketData(ctx, tournament._id, stage._id, participants);
        if (!bracket) continue;
        result.push({
          tournamentId: tournament._id,
          tournamentName: tournament.name,
          status: tournament.status,
          participantMode: tournament.participantMode,
          stageId: stage._id,
          stageOrder: stage.order,
          stageName: stage.name,
          stageType: stage.type,
          stageStatus: stage.status,
          bracket,
        });
      }
    }
    return result;
  },
});

export const healthCheck = query({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (!tournament) throw new ConvexError("Tournament tidak ditemukan.");
    const stages = await listStages(ctx, tournament._id);
    const participants = await listParticipants(ctx, tournament._id);
    const allMatches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect();
    const issues: Array<{
      severity: "critical" | "warning";
      message: string;
      stage?: string;
      action: string;
    }> = [];
    const room = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
    const readiness = startReadiness(tournament, room, stages, participants, allMatches);
    const rosterReadiness = await resolveTeamReadiness(ctx, tournament, participants);
    if (rosterReadiness) {
      for (const message of rosterReadiness.blockers) {
        issues.push({
          severity: "critical",
          message,
          stage: stages[0]?.name,
          action: "Periksa Team Setup sebelum membuat atau menjalankan bracket.",
        });
      }
      if (stages[0]?.teamRosterFingerprint !== undefined) {
        try {
          assertTeamRosterRevision(stages[0], rosterReadiness);
        } catch (error) {
          issues.push({
            severity: "critical",
            message:
              error instanceof Error
                ? error.message
                : "Roster team berubah setelah bracket dibuat.",
            stage: stages[0]?.name,
            action: "Review roster lalu generate bracket ulang.",
          });
        }
      }
    }
    if (tournament.status === "ready") {
      for (const message of readiness.blockers) {
        issues.push({
          severity: "critical",
          message,
          stage: stages[0]?.name,
          action: "Periksa readiness tournament sebelum memulai.",
        });
      }
      for (const message of readiness.warnings) {
        issues.push({
          severity: "warning",
          message,
          action: "Konfirmasi saat memulai tournament.",
        });
      }
    }

    for (const stage of stages) {
      const stageMatches = allMatches.filter((m: any) => m.stageId === stage._id);
      if (stage.order > 1 && stage.status === "ready") {
        const previous = stages.find((s: any) => s.order === stage.order - 1);
        if (!previous || previous.status !== "completed") {
          issues.push({
            severity: "critical",
            message:
              "Stage ini sudah digenerate tetapi stage sebelumnya belum selesai. Kualifikasi belum tersedia.",
            stage: stage.name,
            action: "Periksa stage sebelumnya dan selesaikan pertandingan yang berjalan.",
          });
        }
      }
      if (stage.order > 1 && stage.participantIds && stageMatches.length > 0) {
        if (stageMatches.length > stage.participantIds.length * 2) {
          issues.push({
            severity: "critical",
            message: `Jumlah match (${stageMatches.length}) tidak sesuai dengan participant count (${stage.participantIds.length}). Indikasi premature generation.`,
            stage: stage.name,
            action: "Lakukan repair stage dan generate ulang setelah kualifikasi tersedia.",
          });
        }
      }
    }

    if (tournament.status === "draft" && stages.length > 0) {
      const firstGenerated = stages.find(
        (s: any) =>
          s.order === 1 && ["ready", "published", "active", "completed"].includes(s.status),
      );
      if (firstGenerated && firstGenerated.status === "ready") {
        issues.push({
          severity: "warning",
          message:
            "Stage pertama sudah siap tetapi tournament masih draft. Publikasikan stage untuk melanjutkan.",
          stage: firstGenerated.name,
          action: "Buka Format & Bracket dan publikasikan stage.",
        });
      }
    }

    if (issues.length === 0) {
      issues.push({
        severity: "warning",
        message: "Tidak ada critical blocker yang terdeteksi.",
        action: "",
      });
    }

    return {
      tournament: tournament._id,
      status: tournament.status,
      startReadiness: readiness,
      issues,
    };
  },
});

export const repairStage = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    dryRun: v.boolean(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) {
      throw new ConvexError("Stage tidak ditemukan.");
    }
    if (stage.order <= 1) {
      throw new ConvexError("Hanya stage lanjutan yang dapat direpair.");
    }
    const previous = (await listStages(ctx, tournament._id)).find(
      (s: any) => s.order === stage.order - 1,
    );
    const stageMatches = await listStageMatches(ctx, stage._id);
    const completedMatches = stageMatches.filter((m: any) => m.status === "finished");
    const config = parseConfig(stage.config);

    const report = {
      tournamentId: tournament._id,
      stageId: stage._id,
      stageOrder: stage.order,
      stageName: stage.name,
      stageStatus: stage.status,
      previousStageCompleted: previous?.status === "completed",
      participantIds: stage.participantIds?.length ?? 0,
      matchCount: stageMatches.length,
      completedMatchCount: completedMatches.length,
      scheduledMatchCount: stageMatches.filter((m: any) => m.scheduledAt !== undefined).length,
      configuredQualifierCount: config.advancement?.topN ?? 0,
      repairAction: "none" as string,
    };

    if (completedMatches.length > 0) {
      report.repairAction = "blocked";
      if (args.dryRun) return { dryRun: true, ...report };
      throw new ConvexError(
        "Stage memiliki hasil pertandingan yang sudah selesai. Repair otomatis tidak aman.",
      );
    }

    const premature =
      !previous || previous.status !== "completed" || stage.participantIds?.length === 0;
    if (!premature && stageMatches.length > 0) {
      const expectedMaxMatches =
        (stage.participantIds?.length ?? 0) > 0
          ? (stage.participantIds?.length ?? 0) - 1
          : Number.MAX_SAFE_INTEGER;
      if (stageMatches.length <= expectedMaxMatches) {
        report.repairAction = "skipped";
        if (args.dryRun) return { dryRun: true, ...report };
        return { dryRun: false, ...report, repaired: false };
      }
    }

    report.repairAction = "repair";
    if (args.dryRun) return { dryRun: true, ...report };

    const now = Date.now();
    for (const match of stageMatches) {
      await ctx.db.delete(match._id);
    }
    await ctx.db.patch(stage._id, {
      participantIds: undefined,
      status: "configured",
      appliedRevision: undefined,
      previewToken: undefined,
      updatedAt: now,
    });
    const actor = await canonicalActor(ctx, session);
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.stage.repair",
      after: JSON.stringify({
        stage: stage.order,
        removedMatches: stageMatches.length,
        reason: "premature_generation",
      }),
    });
    return { dryRun: false, ...report, repaired: true };
  },
});
