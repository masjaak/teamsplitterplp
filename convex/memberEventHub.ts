// Member Event Hub read model. Every read is index-scoped to one room/tournament.
// Nothing here is visible until a bracket stage is published, and member data is
// limited to public display names.
import { v } from "convex/values";
import { query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getServerClerkUserId, requireVerifiedMember } from "./authz";
import { resolvePublicDisplayName } from "./dataStrip";
import { listStages } from "./tournament_api_db";
import { listSquads } from "./tournament_squad_handlers";
import { findOwnedPlayer, latestTournamentForRoom } from "./tournamentParticipationHelpers";

// Same visibility rule as tournaments.getPublishedBracketForRoom.
const VISIBLE_STAGE = ["published", "active", "completed", "locked"];

export const getForRoom = query({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    // Mirrors the bracket guard: an authenticated caller must be a verified member.
    const signedIn = Boolean(await getServerClerkUserId(ctx));
    const member = signedIn ? await requireVerifiedMember(ctx).catch(() => null) : null;
    if (signedIn && !member) return null;

    const room = await ctx.db.get(roomId);
    if (!room) return null;
    const tournament: Doc<"tournaments"> | undefined = await latestTournamentForRoom(ctx, roomId);
    if (!tournament) return null;

    const stages = await listStages(ctx, tournament._id);
    const published = stages.some((stage) => VISIBLE_STAGE.includes(stage.status));
    if (!published) {
      return {
        tournamentId: tournament._id,
        published: false,
        myParticipantId: null,
        championParticipantId: null,
        squadRosters: [],
      };
    }

    const squads =
      tournament.registrationPolicy === "squad_v1"
        ? await approvedSquads(ctx, tournament._id)
        : [];
    return {
      tournamentId: tournament._id,
      published: true,
      myParticipantId: member
        ? await myParticipantId(ctx, room, tournament, member, squads)
        : null,
      championParticipantId:
        tournament.status === "completed" ? (tournament.championParticipantId ?? null) : null,
      squadRosters: await Promise.all(squads.map((squad) => publicRoster(ctx, squad))),
    };
  },
});

type PublishedSquad = Doc<"tournamentSquads"> & { participantId: Id<"tournamentParticipants"> };

async function approvedSquads(ctx: QueryCtx, tournamentId: Id<"tournaments">) {
  const rows: PublishedSquad[] = [];
  for (const squad of await listSquads(ctx, tournamentId)) {
    if (squad.status !== "approved" || !squad.participantId) continue;
    const participant = await ctx.db.get(squad.participantId);
    if (participant?.status === "selected") rows.push(squad as PublishedSquad);
  }
  return rows;
}

async function publicName(ctx: QueryCtx, profileId: Id<"profiles">) {
  const profile = await ctx.db.get(profileId);
  return resolvePublicDisplayName({
    approvedNickname: profile?.ingameNicknameDisplay ?? profile?.ingameNickname,
    plpUsername: profile?.plpUsername,
  });
}

async function publicRoster(ctx: QueryCtx, squad: PublishedSquad) {
  const names = (ids: Id<"profiles">[]) => Promise.all(ids.map((id) => publicName(ctx, id)));
  return {
    participantId: squad.participantId,
    name: squad.name,
    logoUrl: await ctx.storage.getUrl(squad.logoStorageId),
    picName: await publicName(ctx, squad.captainProfileId),
    players: await names(squad.playerProfileIds),
    substitutes: await names(squad.substituteProfileIds),
  };
}

async function myParticipantId(
  ctx: QueryCtx,
  room: Doc<"rooms">,
  tournament: Doc<"tournaments">,
  member: Doc<"profiles">,
  squads: PublishedSquad[],
): Promise<Id<"tournamentParticipants"> | null> {
  if (tournament.registrationPolicy === "squad_v1") {
    const mine = squads.find((squad) =>
      [squad.captainProfileId, ...squad.playerProfileIds, ...squad.substituteProfileIds].includes(
        member._id,
      ),
    );
    return mine?.participantId ?? null;
  }
  // Same visibility rule as the public projection: solo_v2 teams appear once locked.
  if (tournament.registrationPolicy === "solo_v2" && tournament.rosterStatus !== "locked") {
    return null;
  }
  const player = await findOwnedPlayer(ctx, room._id, member.clerkUserId, member._id);
  if (!player || player.isValid === false) return null;
  if (tournament.participantMode === "individual") {
    const row = await ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId_sourcePlayerId", (q) =>
        q.eq("tournamentId", tournament._id).eq("sourcePlayerId", player._id),
      )
      .first();
    return row?.status === "selected" ? row._id : null;
  }
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
    .collect();
  const team = participants.find(
    (row) =>
      row.status === "selected" &&
      (row.rosterPlayerIds ?? []).some((id) => String(id) === String(player._id)),
  );
  return team?._id ?? null;
}
