import { findBrandedTeamByName } from "../src/lib/branded-teams";
import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import {
  canonicalActor,
  canonicalPlayerIdentity,
  getTournament,
  listParticipants,
  listRoomPlayers,
  listStages,
  writeAudit,
} from "./tournament_api_db";
import { createPresetStages } from "./tournament_management_core";
import {
  activeRoomTeamName,
  generatedTeamDisplayName,
  teamRoster,
} from "./tournament_team_helpers";
import { cleanText, parseParticipantMode, parsePreset } from "./tournament_api_validation";
import { createArgs, syncParticipantsArgs } from "./tournament_registration_args";

const MAX_PARTICIPANTS = 256;
const PARTICIPANT_STATUSES = ["selected", "reserve", "invalid"] as const;
type CreateArgs = ObjectType<typeof createArgs>;
type SyncParticipantsArgs = ObjectType<typeof syncParticipantsArgs>;

export async function createHandler(ctx: MutationCtx, args: CreateArgs) {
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
}

export async function syncParticipantsHandler(ctx: MutationCtx, args: SyncParticipantsArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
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
}
