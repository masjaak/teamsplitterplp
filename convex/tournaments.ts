import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import {
  FORMAT_PRESETS,
  PARTICIPANT_MODES,
  buildStagePreview,
  createPresetStages,
  decideStageApply,
  orderQualifierIds,
  rankRoundRobin,
  stablePreviewToken,
  suggestParticipantMode,
  tournamentTransition,
  validateParticipantSources,
  validateStagePlan,
  type FormatPreset,
  type ParticipantMode,
  type StageConfig,
  type TournamentEvent,
  type TournamentParticipantInput,
  type TournamentStagePlan,
  type TournamentStatus,
} from "./tournament_management_core";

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
    return JSON.parse(value) as StageConfig;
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

async function getTournament(ctx: DbCtx, tournamentId: any): Promise<any> {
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

async function listStages(ctx: DbCtx, tournamentId: any): Promise<any[]> {
  const stages = await ctx.db
    .query("tournamentStages")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournamentId))
    .collect();
  return stages.sort((a: any, b: any) => a.order - b.order);
}

async function listParticipants(ctx: DbCtx, tournamentId: any): Promise<any[]> {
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

async function listStageMatches(ctx: DbCtx, stageId: any): Promise<any[]> {
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId", (q: any) => q.eq("stageId", stageId))
    .collect();
  return matches.sort((a: any, b: any) => a.round - b.round || a.matchNumber - b.matchNumber);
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
      throw new ConvexError(
        "Stage sebelumnya harus selesai sebelum membuat bracket stage ini.",
      );
    }
  }
  const participants = await stageParticipantRows(ctx, tournament._id, stage);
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
    preview,
  });
  return { participants, preview, previewToken };
}

async function computeStageStandings(ctx: DbCtx, tournamentId: any, stage: any) {
  if (stage.type !== "round_robin") return [];
  const config = parseConfig(stage.config);
  const participants = await stageParticipantRows(ctx, tournamentId, stage);
  const matches = (await listStageMatches(ctx, stage._id)).filter(
    (match: any) => match.status === "finished",
  );
  const groups =
    config.groupCount > 1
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
    participants: participants
      .filter((participant: any) => participant.status === "selected")
      .map((participant: any) => ({
        _id: participant._id,
        displayName: participant.displayName,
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
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerParticipantId: match.winnerParticipantId,
      status: match.status,
      bestOf: match.bestOf,
      nextMatchKey: match.nextMatchKey,
      nextSlot: match.nextSlot,
      loserNextMatchKey: match.loserNextMatchKey,
      loserNextSlot: match.loserNextSlot,
    })),
    standings,
  };
}

export const list = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const tournaments = await ctx.db.query("tournaments").collect();
    const rows = await Promise.all(
      tournaments.map(async (tournament) => {
        const room = await ctx.db.get(tournament.roomId);
        const participants = await listParticipants(ctx, tournament._id);
        const stages = await listStages(ctx, tournament._id);
        return {
          ...tournament,
          room: room
            ? {
                roomCode: room.roomCode,
                title: room.title,
                status: room.status,
                matchAt: room.matchAt,
                matchTime: room.matchTime,
                registrationDeadlineAt: room.registrationDeadlineAt,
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
    await requireAdmin(ctx, args.adminToken);
    const rooms = await ctx.db.query("rooms").collect();
    const tournaments = await ctx.db.query("tournaments").collect();
    const participants = await ctx.db.query("tournamentParticipants").collect();
    return {
      activeRooms: rooms.filter((room) => room.status === "Open" || room.status === "Closed")
        .length,
      registrationOpen: tournaments.filter(
        (tournament) => tournament.status === "registration_open",
      ).length,
      upcomingTournaments: tournaments.filter((tournament) =>
        ["registration_open", "registration_closed", "ready"].includes(tournament.status),
      ).length,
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
    await requireAdmin(ctx, args.adminToken);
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
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const legacyPlayers =
      players.length > 0
        ? []
        : await ctx.db
            .query("players")
            .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
            .collect();
    const roomPlayers = players.length > 0 ? players : legacyPlayers;
    const teams = new Map<string, { name: string; memberCount: number }>();
    for (const player of roomPlayers) {
      for (const rawName of [player.registeredTeamName, player.teamName]) {
        const name = rawName?.trim();
        if (!name) continue;
        const key = name.toLowerCase();
        const current = teams.get(key) ?? { name, memberCount: 0 };
        current.memberCount++;
        teams.set(key, current);
      }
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
    return {
      tournament,
      room,
      participants,
      stages: stages.map((stage: any) => ({ ...stage, config: parseConfig(stage.config) })),
      matches,
      standings,
      activity,
      playerCandidates: roomPlayers.map((player) => ({
        _id: player._id,
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        secondaryRole: player.secondaryRole,
        rank: player.rank,
        status: player.status,
        isValid: player.isValid,
      })),
      teamCandidates: [...teams.values()].sort((a, b) => a.name.localeCompare(b.name)),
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
    const session = await requireAdmin(ctx, args.adminToken);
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
    const normalized: Array<{
      sourcePlayerId?: any;
      sourceTeamName?: string;
      displayName: string;
      status: (typeof PARTICIPANT_STATUSES)[number];
    }> = [];
    const seen = new Set<string>();
    for (const entry of args.entries) {
      if (!PARTICIPANT_STATUSES.includes(entry.status as any)) {
        throw new ConvexError("Status participant tidak valid.");
      }
      if (mode === "individual") {
        if (!entry.sourcePlayerId || entry.sourceTeamName) {
          throw new ConvexError("Tournament individual membutuhkan player source.");
        }
        const player = await ctx.db.get(entry.sourcePlayerId);
        if (!player || (player.roomId !== room._id && player.roomCode !== room.roomCode)) {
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
        normalized.push({
          sourcePlayerId: player._id,
          displayName: player.nickname?.trim() || player.name.trim(),
          status: entry.status as any,
        });
      } else {
        if (entry.sourcePlayerId || !entry.sourceTeamName?.trim()) {
          throw new ConvexError("Tournament team membutuhkan team source.");
        }
        const teamName = cleanText(entry.sourceTeamName, "Nama team", 80);
        const key = teamName.toLowerCase();
        if (seen.has(key)) throw new ConvexError("Team tidak boleh duplikat.");
        seen.add(key);
        const roomIdPlayers = await ctx.db
          .query("players")
          .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
          .collect();
        const roomPlayers =
          roomIdPlayers.length > 0
            ? roomIdPlayers
            : await ctx.db
                .query("players")
                .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
                .collect();
        const sourceExists = roomPlayers.some(
          (player) =>
            player.teamName?.trim().toLowerCase() === key ||
            player.registeredTeamName?.trim().toLowerCase() === key,
        );
        if (!sourceExists) throw new ConvexError(`${teamName} bukan team di room ini.`);
        normalized.push({
          sourceTeamName: teamName,
          displayName: teamName,
          status: entry.status as any,
        });
      }
    }
    const selectedCount = normalized.filter((entry) => entry.status === "selected").length;
    if (selectedCount > 0 && selectedCount < 2) {
      throw new ConvexError("Pilih minimal 2 participant atau kosongkan draft.");
    }
    const existing = await listParticipants(ctx, tournament._id);
    const existingBySource = new Map<string, any>(
      existing.map((participant: any) => [
        participant.sourcePlayerId
          ? `player:${participant.sourcePlayerId}`
          : `team:${participant.sourceTeamName?.toLowerCase()}`,
        participant,
      ]),
    );
    const desiredKeys = new Set<string>();
    let changed = false;
    const now = Date.now();
    for (let index = 0; index < normalized.length; index++) {
      const entry = normalized[index];
      const key = entry.sourcePlayerId
        ? `player:${entry.sourcePlayerId}`
        : `team:${entry.sourceTeamName?.toLowerCase()}`;
      desiredKeys.add(key);
      const current = existingBySource.get(key);
      const seed = entry.status === "selected" ? index + 1 : undefined;
      if (current) {
        if (
          current.status !== entry.status ||
          current.seed !== seed ||
          current.displayName !== entry.displayName
        ) {
          await ctx.db.patch(current._id, {
            status: entry.status,
            seed,
            displayName: entry.displayName,
            updatedAt: now,
          });
          changed = true;
        }
      } else {
        await ctx.db.insert("tournamentParticipants", {
          tournamentId: tournament._id,
          sourceType: mode === "individual" ? "player" : "team",
          sourcePlayerId: entry.sourcePlayerId,
          sourceTeamName: entry.sourceTeamName,
          displayName: entry.displayName,
          status: entry.status,
          seed,
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }
    for (const participant of existing) {
      const key = participant.sourcePlayerId
        ? `player:${participant.sourcePlayerId}`
        : `team:${participant.sourceTeamName?.toLowerCase()}`;
      if (!desiredKeys.has(key) && participant.status !== "reserve") {
        await ctx.db.patch(participant._id, {
          status: "reserve",
          seed: undefined,
          updatedAt: now,
        });
        changed = true;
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

export const saveFormat = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    formatPreset: v.string(),
    groupCount: v.number(),
    topN: v.number(),
    bestOf: v.number(),
    seedingMethod: v.optional(v.string()),
    thirdPlace: v.optional(v.boolean()),
    finalBestOf: v.optional(v.number()),
    customStages: v.optional(
      v.array(
        v.object({
          type: v.string(),
          groupCount: v.number(),
          topN: v.optional(v.number()),
          advancementMode: v.optional(v.string()),
          bestOf: v.number(),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (!["draft", "registration_open", "registration_closed"].includes(tournament.status)) {
      throw new ConvexError("Format terkunci setelah tournament siap dimulai.");
    }
    const currentStages = await listStages(ctx, tournament._id);
    for (const current of currentStages) {
      const matches = await listStageMatches(ctx, current._id);
      if (
        matches.length > 0 ||
        ["ready", "active", "completed", "locked"].includes(current.status)
      ) {
        throw new ConvexError("Stage yang sudah diaplikasikan tidak dapat di-regenerate.");
      }
    }
    const participants = (await listParticipants(ctx, tournament._id)).filter(
      (participant: any) => participant.status === "selected",
    );
    const formatPreset = parsePreset(args.formatPreset);
    const seedingMethod = args.seedingMethod ?? "standings";
    if (!["standings", "snake", "manual"].includes(seedingMethod)) {
      throw new ConvexError("Seeding method tidak valid.");
    }
    let plans = createPresetStages(formatPreset, {
      groupCount: args.groupCount,
      topN: args.topN,
      bestOf: args.bestOf,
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
    plans = plans.map((plan) => ({
      ...plan,
      config: {
        ...plan.config,
        seedingMethod: plan.type === "round_robin" ? undefined : (seedingMethod as any),
        thirdPlace: plan.type === "single_elimination" ? Boolean(args.thirdPlace) : undefined,
        finalBestOf:
          plan.type === "single_elimination" || plan.type === "double_elimination"
            ? args.finalBestOf
            : undefined,
      },
    }));
    const validation = validateStagePlan(plans, participants.length);
    if (!validation.ok) throw new ConvexError(validation.reason);
    const serialized = JSON.stringify(plans.map((plan) => ({ ...plan, status: undefined })));
    const currentSerialized = JSON.stringify(
      currentStages.map((current: any) => ({ ...rowToPlan(current), status: undefined })),
    );
    if (serialized === currentSerialized && tournament.formatPreset === formatPreset) {
      return { revision: tournament.revision, changed: false };
    }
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
    return { revision, changed: true };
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
    await requireAdmin(ctx, args.adminToken);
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
    const { preview, previewToken } = await computePreview(ctx, tournament, stage);
    return { ...preview, previewToken, revision: tournament.revision };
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

export const applyStage = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    expectedRevision: v.number(),
    previewToken: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) {
      throw new ConvexError("Stage tidak ditemukan.");
    }
    const existing = await listStageMatches(ctx, stage._id);
    const { preview, previewToken } = await computePreview(ctx, tournament, stage);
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
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (!TOURNAMENT_EVENTS.includes(args.event as any)) {
      throw new ConvexError("Tournament event tidak valid.");
    }
    const verdict = tournamentTransition(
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
      if (!first || first.status !== "ready") {
        throw new ConvexError("Stage pertama belum siap.");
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
    return { status: verdict.state };
  },
});

export const startStage = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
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

export const updateMatchResult = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("tournamentMatches"),
    scoreA: v.number(),
    scoreB: v.number(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const match = await ctx.db.get(args.matchId);
    if (!match) throw new ConvexError("Match tidak ditemukan.");
    const tournament = await getTournament(ctx, match.tournamentId);
    const stage = await ctx.db.get(match.stageId);
    if (!stage || stage.status !== "active" || tournament.status !== "ongoing") {
      throw new ConvexError("Match hanya dapat diubah pada stage aktif.");
    }
    if (match.status !== "scheduled" || !match.participantAId || !match.participantBId) {
      throw new ConvexError("Match belum siap menerima hasil.");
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
    await propagateResolvedMatches(ctx, stage._id);
    const completed = await finishStageWhenSettled(ctx, stage);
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
    return { completed };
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
    if (match.status !== "finished") throw new ConvexError("Hanya match selesai yang dapat dikoreksi.");
    const tournament = await getTournament(ctx, match.tournamentId);
    const stage = await ctx.db.get(match.stageId);
    if (!stage || stage.status !== "active" || tournament.status !== "ongoing") {
      throw new ConvexError("Match hanya dapat dikoreksi pada stage aktif.");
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
    const downstreamMatches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_stageId", (q: any) => q.eq("stageId", stage._id))
      .collect();
    const downstreamConflict = downstreamMatches.filter(
      (dm: any) =>
        dm.status === "finished" &&
        dm.matchKey !== match.matchKey &&
        (dm.participantAId === match.winnerParticipantId ||
          dm.participantBId === match.winnerParticipantId ||
          dm.participantAId === match.loserParticipantId ||
          dm.participantBId === match.loserParticipantId),
    );
    if (downstreamConflict.length > 0) {
      throw new ConvexError(
        "Koreksi tidak dapat dilakukan karena match lanjutan sudah selesai. Selesaikan match lanjutan terlebih dahulu.",
      );
    }
    const before = {
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerParticipantId: match.winnerParticipantId,
    };
    const newWinnerId =
      args.scoreA > args.scoreB ? match.participantAId : match.participantBId;
    const newLoserId =
      args.scoreA > args.scoreB ? match.participantBId : match.participantAId;
    const now = Date.now();
    await ctx.db.patch(match._id, {
      scoreA: args.scoreA,
      scoreB: args.scoreB,
      winnerParticipantId: newWinnerId,
      loserParticipantId: newLoserId,
      updatedAt: now,
    });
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
        scoreA: args.scoreA,
        scoreB: args.scoreB,
        reason,
      }),
    });
    return { completed };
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
    config.advancement.mode === "per_group"
      ? [...new Set(participants.map((participant: any) => participant.group ?? "A"))]
      : ["overall"];
  const standings: Array<any> = [];
  const qualifierIds: string[] = [];
  const unresolvedParticipantIds: string[] = [];
  for (const group of groups) {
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
      topN: config.advancement.topN,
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
    requiredQualifierCount:
      config.advancement.mode === "per_group"
        ? config.advancement.topN * config.groupCount
        : config.advancement.topN,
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
    if (!preview.canAdvance && !args.manualQualifierIds) {
      throw new ConvexError("Tie belum terselesaikan. Pilih qualifier manual terlebih dahulu.");
    }
    const stages = await listStages(ctx, tournament._id);
    const nextStage = stages.find((candidate: any) => candidate.order === stage.order + 1);
    if (!nextStage) throw new ConvexError("Stage lanjutan tidak ditemukan.");
    const seedingMethod = parseConfig(nextStage.config).seedingMethod ?? "standings";
    if (seedingMethod === "manual" && !manualQualifierIds) {
      throw new ConvexError("Urutan seed manual belum dikonfirmasi.");
    }
    if (preview.canAdvance && manualQualifierIds) {
      if (seedingMethod !== "manual") {
        throw new ConvexError("Penyesuaian urutan hanya tersedia untuk seeding manual.");
      }
      const automatic = new Set(preview.qualifierIds);
      if (
        manualQualifierIds.length !== automatic.size ||
        manualQualifierIds.some((id) => !automatic.has(id))
      ) {
        throw new ConvexError("Seeding manual harus mempertahankan qualifier hasil standings.");
      }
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
    if (seedingMethod !== "manual") {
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
    const session = await requireAdmin(ctx, args.adminToken);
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
  seed: number | undefined;
  status: string;
}> {
  const resolved: any = {
    participantType: participant.sourceType,
    participantId: participant._id,
    displayName: participant.displayName,
    shortName: participant.displayName.slice(0, 12),
    seed: participant.seed,
    status: participant.status,
  };
  if (participant.sourceType === "individual" && participant.sourcePlayerId) {
    const player = await ctx.db.get(participant.sourcePlayerId);
    if (player) {
      resolved.displayName = player.nickname?.trim() || player.name?.trim() || participant.displayName;
      resolved.shortName = (player.nickname || player.name || participant.displayName).slice(0, 12);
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
      participantA: match.participantAId ? participantMap.get(match.participantAId) ?? null : null,
      participantB: match.participantBId ? participantMap.get(match.participantBId) ?? null : null,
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

    return { tournament: tournament._id, status: tournament.status, issues };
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
