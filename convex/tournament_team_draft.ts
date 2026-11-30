import { teamLogoPatch } from "./tournament_team_details";
import { ConvexError, v, type ObjectType } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { getTournament } from "./tournament_api_db";
import { lockTournamentRosterHandler } from "./tournament_roster_handlers";
import { generateTeamsHandler } from "./tournament_team_generation_handler";
import { prepareTeamGenerationPlan } from "./tournament_team_generation_plan";
import { draftPublishBlockers, draftShapeError } from "./team_draft_rules";

// Draft lives on the tournament and is never shown to members; publish turns it into the
// official teams through the existing generation + roster lock path (rules: team_draft_rules.ts).
const draftTeam = v.object({
  teamIndex: v.number(),
  name: v.optional(v.string()),
  captainPlayerId: v.optional(v.id("players")),
  logoStorageId: v.optional(v.id("_storage")),
  playerIds: v.array(v.id("players")),
});
export const saveTeamDraftArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  teams: v.array(draftTeam),
};
export const publishTeamDraftArgs = { adminToken: v.string(), tournamentId: v.id("tournaments") };

/** The generation plan defines who may be placed and how many teams are needed. */
async function draftPool(ctx: MutationCtx, tournamentId: Id<"tournaments">) {
  const tournament = await getTournament(ctx, tournamentId);
  if (tournament.rosterStatus === "locked") throw new ConvexError("Team sudah dipublikasikan.");
  const plan = await prepareTeamGenerationPlan(ctx, {
    tournamentId,
    regenerate: tournament.rosterStatus === "review",
  });
  return {
    tournament,
    teamCount: plan.preview.teamCount,
    eligiblePlayerIds: plan.preview.teams.flatMap((team) =>
      team.players.map((p) => String(p.playerId)),
    ),
  };
}

export async function saveTeamDraftHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof saveTeamDraftArgs>,
) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const { tournament, eligiblePlayerIds } = await draftPool(ctx, args.tournamentId);
  const error = draftShapeError(args.teams, eligiblePlayerIds);
  if (error) throw new ConvexError(error);
  await ctx.db.patch(tournament._id, { teamDraft: { teams: args.teams, updatedAt: Date.now() } });
  return { saved: true };
}

export async function publishTeamDraftHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof publishTeamDraftArgs>,
) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const { tournament, teamCount, eligiblePlayerIds } = await draftPool(ctx, args.tournamentId);
  const teams = tournament.teamDraft?.teams ?? [];
  const blockers = draftPublishBlockers(teams, {
    teamCount,
    teamSize: tournament.teamSize,
    eligiblePlayerIds,
  });
  if (blockers.length) throw new ConvexError(blockers.join(" "));

  // Role coverage, size and uniqueness are re-validated by the existing engine here; the plan
  // is rebuilt in this same transaction, so its fingerprint/revision are current by construction.
  const regenerate = tournament.rosterStatus === "review";
  const teamAssignments = teams.map((team) => ({
    teamIndex: team.teamIndex,
    playerIds: team.playerIds,
  }));
  const plan = await prepareTeamGenerationPlan(ctx, {
    tournamentId: tournament._id,
    regenerate,
    teamAssignments: teamAssignments.map((a) => ({ ...a, playerIds: a.playerIds.map(String) })),
  });
  await generateTeamsHandler(ctx, {
    adminToken: args.adminToken,
    tournamentId: tournament._id,
    regenerate,
    teamAssignments,
    expectedRevision: tournament.revision,
    previewFingerprint: plan.fingerprint,
  });
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
    .collect();
  for (const team of teams) {
    const row = participants.find(
      (p) => p.sourceType === "team" && p.status === "selected" && p.seed === team.teamIndex,
    );
    if (!row) throw new ConvexError(`Team ${team.teamIndex} tidak terbentuk.`);
    const name = team.name?.trim();
    await ctx.db.patch(row._id, {
      captainPlayerId: team.captainPlayerId,
      ...(name ? { displayName: name, nameSource: "admin" } : {}),
      ...(team.logoStorageId ? await teamLogoPatch(ctx, row, team.logoStorageId) : {}),
    });
  }
  const fresh = await getTournament(ctx, tournament._id);
  await lockTournamentRosterHandler(ctx, {
    adminToken: args.adminToken,
    tournamentId: tournament._id,
    expectedRevision: fresh.revision,
  });
  await ctx.db.patch(tournament._id, { teamDraft: undefined });
  return { published: teams.length };
}
