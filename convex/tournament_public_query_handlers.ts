import type { ObjectType } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdminAnyCapability } from "./admin_auth";
import { requireVerifiedMemberWhenAuthenticated } from "./authz";
import { getTournament, listParticipants, listStages } from "./tournament_api_db";
import { buildBracketData, publicProjection } from "./tournament_public_projection";
import {
  getPublicArgs,
  getPublishedBracketArgs,
  getPublishedBracketForRoomArgs,
  listTournamentBracketsForRoomArgs,
} from "./tournament_public_query_args";

type GetPublicArgs = ObjectType<typeof getPublicArgs>;
type GetPublishedBracketArgs = ObjectType<typeof getPublishedBracketArgs>;
type GetPublishedBracketForRoomArgs = ObjectType<typeof getPublishedBracketForRoomArgs>;
type ListTournamentBracketsForRoomArgs = ObjectType<typeof listTournamentBracketsForRoomArgs>;

export async function getPublicTournamentHandler(ctx: QueryCtx, args: GetPublicArgs) {
  const tournament = await ctx.db.get(args.tournamentId);
  if (!tournament || tournament.status === "draft" || tournament.status === "archived") {
    return null;
  }
  return await publicProjection(ctx, tournament);
}

export async function getPublishedBracketHandler(ctx: QueryCtx, args: GetPublishedBracketArgs) {
  const tournament = await getTournament(ctx, args.tournamentId);
  if (!tournament) return null;
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== tournament._id) return null;
  if (["draft", "configured", "generated"].includes(stage.status)) return null;
  const participants = await listParticipants(ctx, tournament._id);
  return await buildBracketData(ctx, tournament._id, stage._id, participants);
}

export async function getPublishedBracketForRoomHandler(
  ctx: QueryCtx,
  args: GetPublishedBracketForRoomArgs,
) {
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
}

export async function listTournamentBracketsForRoomHandler(
  ctx: QueryCtx,
  args: ListTournamentBracketsForRoomArgs,
) {
  await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
  const tournaments = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q) => q.eq("roomId", args.roomId))
    .collect();
  const result: any[] = [];
  for (const tournament of tournaments) {
    const stages = await listStages(ctx, tournament._id);
    const published = stages.filter((stage) =>
      ["ready", "published", "active", "completed"].includes(stage.status),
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
}
