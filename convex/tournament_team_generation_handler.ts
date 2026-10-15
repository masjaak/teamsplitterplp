import { ConvexError, type ObjectType } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { canonicalActor, getTournament, writeAudit } from "./tournament_api_db";
import { snapshotTournamentTeamIdentity } from "./tournamentTeamIdentity";
import { generateTeamsArgs, previewTeamGenerationArgs } from "./tournament_team_generation_args";
import { prepareTeamGenerationPlan } from "./tournament_team_generation_plan";
import { TOURNAMENT_BALANCE_VERSION } from "./tournament_team_balance";

type GenerateTeamsArgs = ObjectType<typeof generateTeamsArgs>;
type PreviewTeamGenerationArgs = ObjectType<typeof previewTeamGenerationArgs>;

export async function previewTeamGenerationHandler(ctx: QueryCtx, args: PreviewTeamGenerationArgs) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const plan = await prepareTeamGenerationPlan(ctx, {
    ...args,
    teamAssignments: args.teamAssignments?.map((assignment) => ({
      teamIndex: assignment.teamIndex,
      playerIds: assignment.playerIds.map(String),
    })),
  });
  return plan.preview;
}

export async function generateTeamsHandler(ctx: MutationCtx, args: GenerateTeamsArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const current = await getTournament(ctx, args.tournamentId);
  if (
    current.registrationPolicy === "solo_v2" &&
    args.previewFingerprint &&
    current.lastTeamGenerationFingerprint === args.previewFingerprint &&
    current.rosterStatus === "review"
  ) {
    const participants = await ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", current._id))
      .collect();
    const selectedTeams = participants.filter(
      (participant) => participant.sourceType === "team" && participant.status === "selected",
    );
    return {
      revision: current.revision,
      teamCount: selectedTeams.length,
      assignedPlayerCount: selectedTeams.reduce(
        (total, team) => total + (team.rosterPlayerIds?.length ?? 0),
        0,
      ),
      warnings: [],
      idempotent: true,
    };
  }

  const plan = await prepareTeamGenerationPlan(ctx, {
    ...args,
    teamAssignments: args.teamAssignments?.map((assignment) => ({
      teamIndex: assignment.teamIndex,
      playerIds: assignment.playerIds.map(String),
    })),
  });
  const tournament = plan.tournament;
  if (tournament.registrationPolicy === "solo_v2") {
    if (args.expectedRevision === undefined || args.expectedRevision !== tournament.revision) {
      throw new ConvexError(
        "Roster berubah setelah preview. Muat ulang preview sebelum menyimpan.",
      );
    }
    if (!args.previewFingerprint || args.previewFingerprint !== plan.fingerprint) {
      throw new ConvexError("Preview team sudah kedaluwarsa. Buat preview baru sebelum menyimpan.");
    }
  }

  const now = Date.now();
  const existingBySource = new Map(
    plan.existingTeams.map((participant) => [
      String(participant.sourceTeamName ?? "")
        .trim()
        .toLowerCase(),
      participant,
    ]),
  );
  for (const participant of plan.existingTeams) {
    if (participant.status === "reserve") continue;
    await ctx.db.patch(participant._id, { status: "reserve", seed: undefined, updatedAt: now });
  }
  for (const team of plan.generated.teams) {
    const key = team.teamName.toLowerCase();
    const catalogTeam = plan.catalog[team.teamIndex - 1];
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
      rosterRoleAssignments: team.players.map((player) => ({
        playerId: player.playerId as Id<"players">,
        assignedRole: player.assignedCompetitiveRole,
        fallbackUsed: player.fallbackUsed,
      })),
      rosterSnapshots: team.players.map((player) => ({
        playerId: player.playerId as Id<"players">,
        displayName: player.name,
        nickname: player.nickname,
        primaryRole: player.mainRole,
        secondaryRole: player.secondaryRoleSnapshot ?? "",
        rank: player.rank,
        rankStars: player.rankStars,
        assignedRole: player.assignedCompetitiveRole,
        fallbackUsed: player.fallbackUsed,
      })),
      updatedAt: now,
    };
    const existing = existingBySource.get(key);
    if (existing) await ctx.db.patch(existing._id, fields);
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
  await ctx.db.patch(tournament._id, {
    revision,
    updatedAt: now,
    updatedBy: actor,
    ...(tournament.registrationPolicy === "solo_v2"
      ? {
          rosterStatus: "review" as const,
          lastTeamGenerationFingerprint: plan.fingerprint,
          teamGenerationAlgorithmVersion: TOURNAMENT_BALANCE_VERSION,
        }
      : {}),
  });
  await writeAudit(ctx, {
    roomId: plan.room._id,
    tournamentId: tournament._id,
    actor,
    action: "tournament.teams.generate",
    after: JSON.stringify({
      teamCount: plan.generated.teams.length,
      playerCount: plan.preview.assignedPlayerCount,
      rosterStatus: tournament.registrationPolicy === "solo_v2" ? "review" : undefined,
      algorithmVersion:
        tournament.registrationPolicy === "solo_v2" ? TOURNAMENT_BALANCE_VERSION : "legacy",
      manualAdjusted: Boolean(args.teamAssignments),
    }),
  });
  return {
    revision,
    teamCount: plan.generated.teams.length,
    assignedPlayerCount: plan.preview.assignedPlayerCount,
    warnings: plan.generated.warnings,
    idempotent: false,
  };
}
