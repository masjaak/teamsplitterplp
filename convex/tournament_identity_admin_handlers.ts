import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import {
  canonicalActor,
  canonicalPlayerIdentity,
  getTournament,
  listParticipants,
  writeAudit,
} from "./tournament_api_db";
import { teamNameRegenerationPlan } from "./tournament_team_helpers";
import {
  repairParticipantIdentitiesArgs,
  teamNameRegenerationArgs,
} from "./tournament_identity_admin_args";

type TeamNameRegenerationArgs = ObjectType<typeof teamNameRegenerationArgs>;
type RepairParticipantIdentitiesArgs = ObjectType<typeof repairParticipantIdentitiesArgs>;

export async function previewTeamNameRegenerationHandler(
  ctx: QueryCtx,
  args: TeamNameRegenerationArgs,
) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.participantMode !== "team") {
    throw new ConvexError("Regenerate nama hanya tersedia untuk tournament team.");
  }
  const plan = await teamNameRegenerationPlan(ctx, tournament);
  return { teamCount: plan.participants.length, changes: plan.changes, rosterUnchanged: true };
}

export async function regenerateTeamNamesHandler(ctx: MutationCtx, args: TeamNameRegenerationArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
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
}

export async function repairParticipantIdentitiesHandler(
  ctx: MutationCtx,
  args: RepairParticipantIdentitiesArgs,
) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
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
    const player = participant.sourcePlayerId ? await ctx.db.get(participant.sourcePlayerId) : null;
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
}
