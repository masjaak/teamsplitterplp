import { reviewSquadHandler } from "./tournament_squad_review";
// Captain-led squad registration for squad_v1 tournaments (see tournament_squad_rules.ts).
import { listMyPendingInvitationsHandler } from "./tournament_squad_home";
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  disputeSquadRosterHandler,
  generateSquadLogoUploadUrlHandler,
  getMySquadHandler,
  listSquadsAdminHandler,
  submitSquadHandler,
  withdrawSquadHandler,
} from "./tournament_squad_handlers";
import {
  finalizeSquadHandler,
  resendSquadInvitationHandler,
  respondSquadInvitationHandler,
} from "./tournament_squad_invitations";

export const generateLogoUploadUrl = mutation({
  args: {},
  handler: generateSquadLogoUploadUrlHandler,
});

export const submit = mutation({
  args: {
    tournamentId: v.id("tournaments"),
    squadId: v.optional(v.id("tournamentSquads")),
    name: v.string(),
    logoStorageId: v.id("_storage"),
    playerProfileIds: v.array(v.id("profiles")),
    substituteProfileIds: v.array(v.id("profiles")),
    // Ignored: consent now comes from member invitations. Kept for older clients.
    consentConfirmed: v.optional(v.boolean()),
  },
  handler: submitSquadHandler,
});

export const respondInvitation = mutation({
  args: { squadId: v.id("tournamentSquads"), accept: v.boolean() },
  handler: respondSquadInvitationHandler,
});

export const resendInvitation = mutation({
  args: { squadId: v.id("tournamentSquads"), profileId: v.id("profiles") },
  handler: resendSquadInvitationHandler,
});

export const finalize = mutation({
  args: { squadId: v.id("tournamentSquads") },
  handler: finalizeSquadHandler,
});

export const withdraw = mutation({
  args: { squadId: v.id("tournamentSquads") },
  handler: withdrawSquadHandler,
});

export const disputeRoster = mutation({
  args: { squadId: v.id("tournamentSquads") },
  handler: disputeSquadRosterHandler,
});

export const getMine = query({
  args: { tournamentId: v.id("tournaments") },
  handler: getMySquadHandler,
});

export const listMyPendingInvitations = query({
  args: {},
  handler: listMyPendingInvitationsHandler,
});

export const listAdmin = query({
  args: { adminToken: v.string(), tournamentId: v.id("tournaments") },
  handler: listSquadsAdminHandler,
});

export const review = mutation({
  args: {
    adminToken: v.string(),
    squadId: v.id("tournamentSquads"),
    decision: v.union(
      v.literal("approve"),
      v.literal("reject"),
      v.literal("hold"),
      v.literal("resume"),
    ),
    confirmPending: v.optional(v.boolean()),
    reason: v.optional(v.string()),
  },
  handler: reviewSquadHandler,
});
