/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as active_team_guard from "../active_team_guard.js";
import type * as admin_auth from "../admin_auth.js";
import type * as analytics from "../analytics.js";
import type * as attendance from "../attendance.js";
import type * as attendanceActions from "../attendanceActions.js";
import type * as auditLogs from "../auditLogs.js";
import type * as auth from "../auth.js";
import type * as authDebug from "../authDebug.js";
import type * as authz from "../authz.js";
import type * as backups from "../backups.js";
import type * as bracketPairing from "../bracketPairing.js";
import type * as brackets from "../brackets.js";
import type * as canonicalLocation from "../canonicalLocation.js";
import type * as community from "../community.js";
import type * as communityCensus from "../communityCensus.js";
import type * as communityInviteCampaigns from "../communityInviteCampaigns.js";
import type * as communityInviteJoinClaims from "../communityInviteJoinClaims.js";
import type * as communityInvites from "../communityInvites.js";
import type * as communityStats from "../communityStats.js";
import type * as competitive_selection from "../competitive_selection.js";
import type * as crons from "../crons.js";
import type * as dataStrip from "../dataStrip.js";
import type * as distributionSnapshots from "../distributionSnapshots.js";
import type * as double_elim_builder from "../double_elim_builder.js";
import type * as hermesOnboarding from "../hermesOnboarding.js";
import type * as hermesOps from "../hermesOps.js";
import type * as hermesOpsModel from "../hermesOpsModel.js";
import type * as hermesTournamentOps from "../hermesTournamentOps.js";
import type * as landingAssetDefinitions from "../landingAssetDefinitions.js";
import type * as landingAssets from "../landingAssets.js";
import type * as landingStats from "../landingStats.js";
import type * as landingUpcomingEventSlides from "../landingUpcomingEventSlides.js";
import type * as lib_memberDatabaseAdminCore from "../lib/memberDatabaseAdminCore.js";
import type * as lib_publicReviewModeration from "../lib/publicReviewModeration.js";
import type * as lib_publicReviewRoles from "../lib/publicReviewRoles.js";
import type * as lib_publicReviewState from "../lib/publicReviewState.js";
import type * as lib_securityText from "../lib/securityText.js";
import type * as manual_room_player from "../manual_room_player.js";
import type * as memberDatabase from "../memberDatabase.js";
import type * as memberDatabaseAdmin from "../memberDatabaseAdmin.js";
import type * as memberDirectory from "../memberDirectory.js";
import type * as memberDistributionProjection from "../memberDistributionProjection.js";
import type * as memberLink from "../memberLink.js";
import type * as merch from "../merch.js";
import type * as merchOrders from "../merchOrders.js";
import type * as merchVariants from "../merchVariants.js";
import type * as mood from "../mood.js";
import type * as move_player_guard from "../move_player_guard.js";
import type * as notificationActions from "../notificationActions.js";
import type * as notificationContract from "../notificationContract.js";
import type * as notifications from "../notifications.js";
import type * as pin_rate_limit from "../pin_rate_limit.js";
import type * as playerHistory from "../playerHistory.js";
import type * as player_badges from "../player_badges.js";
import type * as players from "../players.js";
import type * as profileValidation from "../profileValidation.js";
import type * as profiles from "../profiles.js";
import type * as publicContent from "../publicContent.js";
import type * as publicReviews from "../publicReviews.js";
import type * as push from "../push.js";
import type * as pushActions from "../pushActions.js";
import type * as roomJoinPolicy from "../roomJoinPolicy.js";
import type * as roomSlug from "../roomSlug.js";
import type * as roomStatus from "../roomStatus.js";
import type * as roomTournamentSummary from "../roomTournamentSummary.js";
import type * as roomTime from "../roomTime.js";
import type * as room_registration from "../room_registration.js";
import type * as rooms from "../rooms.js";
import type * as round_robin_builder from "../round_robin_builder.js";
import type * as round_robin_grouped from "../round_robin_grouped.js";
import type * as round_robin_standings from "../round_robin_standings.js";
import type * as seedData from "../seedData.js";
import type * as seed_positions from "../seed_positions.js";
import type * as settings from "../settings.js";
import type * as sheetsBackup from "../sheetsBackup.js";
import type * as sheetsBackupActions from "../sheetsBackupActions.js";
import type * as signedUsers from "../signedUsers.js";
import type * as single_elim_builder from "../single_elim_builder.js";
import type * as substitute_guard from "../substitute_guard.js";
import type * as swap_match_team_guard from "../swap_match_team_guard.js";
import type * as team_slot_assignment from "../team_slot_assignment.js";
import type * as teams from "../teams.js";
import type * as test_admin_helpers from "../test_admin_helpers.js";
import type * as tournamentParticipantIdentity from "../tournamentParticipantIdentity.js";
import type * as tournamentParticipation from "../tournamentParticipation.js";
import type * as tournamentResponses from "../tournamentResponses.js";
import type * as tournamentTeamIdentity from "../tournamentTeamIdentity.js";
import type * as tournament_builder_guards from "../tournament_builder_guards.js";
import type * as tournament_format from "../tournament_format.js";
import type * as tournament_management_core from "../tournament_management_core.js";
import type * as tournaments from "../tournaments.js";

import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";

declare const fullApi: ApiFromModules<{
  active_team_guard: typeof active_team_guard;
  admin_auth: typeof admin_auth;
  analytics: typeof analytics;
  attendance: typeof attendance;
  attendanceActions: typeof attendanceActions;
  auditLogs: typeof auditLogs;
  auth: typeof auth;
  authDebug: typeof authDebug;
  authz: typeof authz;
  backups: typeof backups;
  bracketPairing: typeof bracketPairing;
  brackets: typeof brackets;
  canonicalLocation: typeof canonicalLocation;
  community: typeof community;
  communityCensus: typeof communityCensus;
  communityInviteCampaigns: typeof communityInviteCampaigns;
  communityInviteJoinClaims: typeof communityInviteJoinClaims;
  communityInvites: typeof communityInvites;
  communityStats: typeof communityStats;
  competitive_selection: typeof competitive_selection;
  crons: typeof crons;
  dataStrip: typeof dataStrip;
  distributionSnapshots: typeof distributionSnapshots;
  double_elim_builder: typeof double_elim_builder;
  hermesOnboarding: typeof hermesOnboarding;
  hermesOps: typeof hermesOps;
  hermesOpsModel: typeof hermesOpsModel;
  hermesTournamentOps: typeof hermesTournamentOps;
  landingAssetDefinitions: typeof landingAssetDefinitions;
  landingAssets: typeof landingAssets;
  landingStats: typeof landingStats;
  landingUpcomingEventSlides: typeof landingUpcomingEventSlides;
  "lib/memberDatabaseAdminCore": typeof lib_memberDatabaseAdminCore;
  "lib/publicReviewModeration": typeof lib_publicReviewModeration;
  "lib/publicReviewRoles": typeof lib_publicReviewRoles;
  "lib/publicReviewState": typeof lib_publicReviewState;
  "lib/securityText": typeof lib_securityText;
  manual_room_player: typeof manual_room_player;
  memberDatabase: typeof memberDatabase;
  memberDatabaseAdmin: typeof memberDatabaseAdmin;
  memberDirectory: typeof memberDirectory;
  memberDistributionProjection: typeof memberDistributionProjection;
  memberLink: typeof memberLink;
  merch: typeof merch;
  merchOrders: typeof merchOrders;
  merchVariants: typeof merchVariants;
  mood: typeof mood;
  move_player_guard: typeof move_player_guard;
  notificationActions: typeof notificationActions;
  notificationContract: typeof notificationContract;
  notifications: typeof notifications;
  pin_rate_limit: typeof pin_rate_limit;
  playerHistory: typeof playerHistory;
  player_badges: typeof player_badges;
  players: typeof players;
  profileValidation: typeof profileValidation;
  profiles: typeof profiles;
  publicContent: typeof publicContent;
  publicReviews: typeof publicReviews;
  push: typeof push;
  pushActions: typeof pushActions;
  roomJoinPolicy: typeof roomJoinPolicy;
  roomSlug: typeof roomSlug;
  roomStatus: typeof roomStatus;
  roomTournamentSummary: typeof roomTournamentSummary;
  roomTime: typeof roomTime;
  room_registration: typeof room_registration;
  rooms: typeof rooms;
  round_robin_builder: typeof round_robin_builder;
  round_robin_grouped: typeof round_robin_grouped;
  round_robin_standings: typeof round_robin_standings;
  seedData: typeof seedData;
  seed_positions: typeof seed_positions;
  settings: typeof settings;
  sheetsBackup: typeof sheetsBackup;
  sheetsBackupActions: typeof sheetsBackupActions;
  signedUsers: typeof signedUsers;
  single_elim_builder: typeof single_elim_builder;
  substitute_guard: typeof substitute_guard;
  swap_match_team_guard: typeof swap_match_team_guard;
  team_slot_assignment: typeof team_slot_assignment;
  teams: typeof teams;
  test_admin_helpers: typeof test_admin_helpers;
  tournamentParticipantIdentity: typeof tournamentParticipantIdentity;
  tournamentParticipation: typeof tournamentParticipation;
  tournamentResponses: typeof tournamentResponses;
  tournamentTeamIdentity: typeof tournamentTeamIdentity;
  tournament_builder_guards: typeof tournament_builder_guards;
  tournament_format: typeof tournament_format;
  tournament_management_core: typeof tournament_management_core;
  tournaments: typeof tournaments;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;

export declare const components: {};
