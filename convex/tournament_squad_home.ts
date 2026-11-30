import type { QueryCtx } from "./_generated/server";
import { requireRoomEligibleMemberProfile } from "./authz";
import { LIVE, listSquads, liveInvite } from "./tournament_squad_handlers";
import {
  effectiveInviteStatus,
  type SquadInvitation,
  type SquadStatus,
} from "./tournament_squad_rules";

/** Member Home: open squad invitations across live squad events. Responding stays on the event page. */
export async function listMyPendingInvitationsHandler(ctx: QueryCtx) {
  const member = await requireRoomEligibleMemberProfile(ctx).catch(() => null);
  if (!member) return [];
  const now = Date.now();
  const tournaments = (await ctx.db.query("tournaments").collect()).filter(
    (t) => t.registrationPolicy === "squad_v1" && t.status !== "archived" && !t.deletedAt,
  );
  const rows = [];
  for (const tournament of tournaments) {
    const room = await ctx.db.get(tournament.roomId);
    if (!room || room.deletedAt) continue;
    for (const squad of await listSquads(ctx, tournament._id)) {
      if (!LIVE.includes(squad.status as SquadStatus)) continue;
      const invite = liveInvite(squad, member._id);
      if (!invite || effectiveInviteStatus(invite as unknown as SquadInvitation, now) !== "pending")
        continue;
      rows.push({
        squadId: squad._id,
        squadName: squad.name,
        role: invite.role,
        expiresAt: invite.expiresAt,
        eventName: tournament.name,
        roomCode: room.roomCode,
      });
    }
  }
  return rows;
}
