import {
  publishTeamDraftArgs,
  publishTeamDraftHandler,
  saveTeamDraftArgs,
  saveTeamDraftHandler,
} from "./tournament_team_draft";
import { updateTeamDetailsArgs, updateTeamDetailsHandler } from "./tournament_team_details";
import { applySubstitutionArgs, substitutionArgs } from "./tournament_substitution_args";
import {
  applyTournamentSubstitutionHandler,
  previewTournamentSubstitutionHandler,
} from "./tournament_substitution_handlers";
import { applyCapacityChangeArgs, previewCapacityChangeArgs } from "./tournament_capacity_args";
import {
  applyCapacityChangeHandler,
  previewCapacityChangeHandler,
} from "./tournament_capacity_handlers";
import {
  previewMatchCorrectionArgs,
  previewMatchCorrectionHandler,
} from "./tournament_correction_preview";
import { v } from "convex/values";
import { requireAdminCapability } from "./admin_auth";
import { startStageArgs, transitionArgs } from "./tournament_lifecycle_args";
import { startStageHandler, transitionHandler } from "./tournament_lifecycle_handlers";

import { createArgs, syncParticipantsArgs } from "./tournament_registration_args";
import { createHandler, syncParticipantsHandler } from "./tournament_registration_handlers";
import { createEventArgs } from "./tournament_event_args";
import { createEventHandler } from "./tournament_event_handlers";
import { promoteWaitlistEntryArgs } from "./tournament_waitlist_args";
import { promoteWaitlistEntryHandler } from "./tournament_waitlist_handlers";
import { generateTeamsArgs, previewTeamGenerationArgs } from "./tournament_team_generation_args";
import {
  generateTeamsHandler,
  previewTeamGenerationHandler,
} from "./tournament_team_generation_handler";
import { lockTournamentRosterArgs } from "./tournament_team_generation_args";
import { lockTournamentRosterHandler } from "./tournament_roster_handlers";
import { applyScheduleArgs, previewScheduleArgs } from "./tournament_schedule_args";
import { applyScheduleHandler, previewScheduleHandler } from "./tournament_schedule_handlers";

import {
  correctMatchResultArgs,
  setMatchKillDiffArgs,
  setTournamentMatchBroadcastArgs,
  setTournamentMatchScheduleArgs,
  updateMatchResultArgs,
} from "./tournament_match_args";
import {
  correctMatchResultHandler,
  setTournamentMatchScheduleHandler,
  previewTournamentMatchScheduleHandler,
  updateMatchResultHandler,
} from "./tournament_match_handlers";
import { setTournamentMatchBroadcastHandler } from "./tournament_broadcast_handlers";
import { setMatchKillDiffHandler } from "./tournament_kill_diff_handlers";
import {
  confirmAdvancementArgs,
  previewAdvancementArgs,
  publishStageArgs,
} from "./tournament_stage_args";
import {
  confirmAdvancementHandler,
  previewAdvancementHandler,
  publishStageHandler,
} from "./tournament_stage_handlers";

import { mutation, query } from "./_generated/server";
import {
  eventTrashArgs,
  restoreEventFromTrashHandler,
  trashEventHandler,
} from "./event_trash_handlers";
import {
  eventPurgeArgs,
  eventPurgePreviewArgs,
  markLegacyTestEventArgs,
  markLegacyTestEventHandler,
  previewEventPurgeHandler,
  purgeEventHandler,
} from "./event_purge_handlers";
import { deletePermanentArgs, previewPermanentDeleteArgs } from "./tournament_delete_args";
import {
  deletePermanentHandler,
  previewPermanentDeleteHandler,
} from "./tournament_delete_handlers";
import { repairFutureArchivedRoomArgs, updateSettingsArgs } from "./tournament_room_admin_args";
import {
  repairFutureArchivedRoomHandler,
  updateSettingsHandler,
} from "./tournament_room_admin_handlers";
import {
  repairParticipantIdentitiesArgs,
  teamNameRegenerationArgs,
} from "./tournament_identity_admin_args";
import {
  previewTeamNameRegenerationHandler,
  regenerateTeamNamesHandler,
  repairParticipantIdentitiesHandler,
} from "./tournament_identity_admin_handlers";
import { adminQueryArgs, adminTournamentQueryArgs } from "./tournament_admin_query_args";
import {
  dashboardSummaryHandler,
  getAdminTournamentHandler,
  listAdminTournamentsHandler,
  roomOptionsHandler,
} from "./tournament_admin_query_handlers";
import {
  getPublicArgs,
  getPublishedBracketArgs,
  getPublishedBracketForRoomArgs,
  listTournamentBracketsForRoomArgs,
} from "./tournament_public_query_args";
import {
  getPublicTournamentHandler,
  getPublishedBracketForRoomHandler,
  getPublishedBracketHandler,
  listTournamentBracketsForRoomHandler,
} from "./tournament_public_query_handlers";
import {
  applyStageArgs,
  previewStageArgs,
  saveFormatArgs,
  updateGroupAssignmentsArgs,
} from "./tournament_stage_management_args";
import {
  applyStageHandler,
  previewStageHandler,
  saveFormatHandler,
  updateGroupAssignmentsHandler,
} from "./tournament_stage_management_handlers";
import { healthCheckArgs, repairStageArgs } from "./tournament_stage_recovery_args";
import { healthCheckHandler, repairStageHandler } from "./tournament_stage_recovery_handlers";

export const list = query({
  args: adminQueryArgs,
  handler: listAdminTournamentsHandler,
});

export const dashboardSummary = query({
  args: adminQueryArgs,
  handler: dashboardSummaryHandler,
});

export const roomOptions = query({
  args: adminQueryArgs,
  handler: roomOptionsHandler,
});

export const getAdmin = query({
  args: adminTournamentQueryArgs,
  handler: getAdminTournamentHandler,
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
  args: previewPermanentDeleteArgs,
  handler: previewPermanentDeleteHandler,
});

export const saveTeamDraft = mutation({ args: saveTeamDraftArgs, handler: saveTeamDraftHandler });

export const publishTeamDraft = mutation({
  args: publishTeamDraftArgs,
  handler: publishTeamDraftHandler,
});

export const updateTeamDetails = mutation({
  args: updateTeamDetailsArgs,
  handler: updateTeamDetailsHandler,
});

export const generateTeamLogoUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    return await ctx.storage.generateUploadUrl();
  },
});

export const previewEventPurge = query({
  args: eventPurgePreviewArgs,
  handler: previewEventPurgeHandler,
});

export const purgeEvent = mutation({ args: eventPurgeArgs, handler: purgeEventHandler });

export const markLegacyTestEvent = mutation({
  args: markLegacyTestEventArgs,
  handler: markLegacyTestEventHandler,
});

export const trashEvent = mutation({ args: eventTrashArgs, handler: trashEventHandler });

export const restoreEventFromTrash = mutation({
  args: eventTrashArgs,
  handler: restoreEventFromTrashHandler,
});

export const deletePermanent = mutation({
  args: deletePermanentArgs,
  handler: deletePermanentHandler,
});

export const updateSettings = mutation({
  args: updateSettingsArgs,
  handler: updateSettingsHandler,
});

export const repairFutureArchivedRoom = mutation({
  args: repairFutureArchivedRoomArgs,
  handler: repairFutureArchivedRoomHandler,
});

export const previewTeamNameRegeneration = query({
  args: teamNameRegenerationArgs,
  handler: previewTeamNameRegenerationHandler,
});

export const regenerateTeamNames = mutation({
  args: teamNameRegenerationArgs,
  handler: regenerateTeamNamesHandler,
});

export const repairParticipantIdentities = mutation({
  args: repairParticipantIdentitiesArgs,
  handler: repairParticipantIdentitiesHandler,
});

export const getPublic = query({
  args: getPublicArgs,
  handler: getPublicTournamentHandler,
});

export const create = mutation({
  args: createArgs,
  handler: createHandler,
});

export const previewCapacityChange = query({
  args: previewCapacityChangeArgs,
  handler: previewCapacityChangeHandler,
});
export const applyCapacityChange = mutation({
  args: applyCapacityChangeArgs,
  handler: applyCapacityChangeHandler,
});

export const createEvent = mutation({
  args: createEventArgs,
  returns: v.object({
    roomId: v.id("rooms"),
    tournamentId: v.id("tournaments"),
    roomCode: v.string(),
    quotaPlayers: v.number(),
    idempotent: v.boolean(),
  }),
  handler: createEventHandler,
});

export const promoteWaitlistEntry = mutation({
  args: promoteWaitlistEntryArgs,
  handler: promoteWaitlistEntryHandler,
});

export const syncParticipants = mutation({
  args: syncParticipantsArgs,
  handler: syncParticipantsHandler,
});

export const generateTeams = mutation({
  args: generateTeamsArgs,
  handler: generateTeamsHandler,
});

export const previewTeamGeneration = query({
  args: previewTeamGenerationArgs,
  handler: previewTeamGenerationHandler,
});

export const lockRoster = mutation({
  args: lockTournamentRosterArgs,
  handler: lockTournamentRosterHandler,
});

export const previewSubstitution = query({
  args: substitutionArgs,
  handler: previewTournamentSubstitutionHandler,
});
export const substituteRosterMember = mutation({
  args: applySubstitutionArgs,
  handler: applyTournamentSubstitutionHandler,
});

export const saveFormat = mutation({
  args: saveFormatArgs,
  handler: saveFormatHandler,
});

export const previewStage = query({
  args: previewStageArgs,
  handler: previewStageHandler,
});

export const updateGroupAssignments = mutation({
  args: updateGroupAssignmentsArgs,
  handler: updateGroupAssignmentsHandler,
});

export const applyStage = mutation({
  args: applyStageArgs,
  handler: applyStageHandler,
});

export const transition = mutation({
  args: transitionArgs,
  handler: transitionHandler,
});

export const startStage = mutation({
  args: startStageArgs,
  handler: startStageHandler,
});

export const updateMatchResult = mutation({
  args: updateMatchResultArgs,
  handler: updateMatchResultHandler,
});

export const setTournamentMatchSchedule = mutation({
  args: setTournamentMatchScheduleArgs,
  handler: setTournamentMatchScheduleHandler,
});

export const setTournamentMatchBroadcast = mutation({
  args: setTournamentMatchBroadcastArgs,
  handler: setTournamentMatchBroadcastHandler,
});

export const previewMatchSchedule = query({
  args: setTournamentMatchScheduleArgs,
  handler: previewTournamentMatchScheduleHandler,
});

export const previewSchedule = query({
  args: previewScheduleArgs,
  handler: previewScheduleHandler,
});
export const applySchedule = mutation({ args: applyScheduleArgs, handler: applyScheduleHandler });

export const previewMatchCorrection = query({
  args: previewMatchCorrectionArgs,
  handler: previewMatchCorrectionHandler,
});

export const setMatchKillDiff = mutation({
  args: setMatchKillDiffArgs,
  handler: setMatchKillDiffHandler,
});

export const correctMatchResult = mutation({
  args: correctMatchResultArgs,
  handler: correctMatchResultHandler,
});

export const previewAdvancement = query({
  args: previewAdvancementArgs,
  handler: previewAdvancementHandler,
});

export const confirmAdvancement = mutation({
  args: confirmAdvancementArgs,
  handler: confirmAdvancementHandler,
});

export const publishStage = mutation({
  args: publishStageArgs,
  handler: publishStageHandler,
});

export const getPublishedBracket = query({
  args: getPublishedBracketArgs,
  handler: getPublishedBracketHandler,
});

export const getPublishedBracketForRoom = query({
  args: getPublishedBracketForRoomArgs,
  handler: getPublishedBracketForRoomHandler,
});

export const listTournamentBracketsForRoom = query({
  args: listTournamentBracketsForRoomArgs,
  handler: listTournamentBracketsForRoomHandler,
});

export const healthCheck = query({
  args: healthCheckArgs,
  handler: healthCheckHandler,
});

export const repairStage = mutation({
  args: repairStageArgs,
  handler: repairStageHandler,
});
