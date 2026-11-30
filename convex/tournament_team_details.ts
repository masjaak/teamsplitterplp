import { ConvexError, v, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdminCapability } from "./admin_auth";
import { canonicalActor, getTournament, writeAudit } from "./tournament_api_db";
import { LOGO_MAX_BYTES, LOGO_TYPES } from "./logo_rules";
import { resolveTournamentTeamIdentity } from "./tournamentTeamIdentity";

// Rename / captain for generated teams while the roster is still in review (state machine in
// member_tournament_team_projection.test.ts). Publishing (roster lock) freezes them.
export const updateTeamDetailsArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  participantId: v.id("tournamentParticipants"),
  displayName: v.optional(v.string()),
  captainPlayerId: v.optional(v.id("players")),
  logoStorageId: v.optional(v.id("_storage")),
};
type Args = ObjectType<typeof updateTeamDetailsArgs>;

export async function updateTeamDetailsHandler(ctx: MutationCtx, args: Args) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.rosterStatus === "locked") {
    throw new ConvexError("Team sudah dipublikasikan dan tidak dapat diubah.");
  }
  const team = await ctx.db.get(args.participantId);
  if (!team || team.tournamentId !== tournament._id || team.sourceType !== "team") {
    throw new ConvexError("Team tidak ditemukan di event ini.");
  }

  const patch: Record<string, unknown> = { updatedAt: Date.now() };
  if (args.displayName !== undefined) {
    const name = args.displayName.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 40)
      throw new ConvexError("Nama team harus 2–40 karakter.");
    const others = await ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
      .collect();
    const taken = others.some(
      (row) => row._id !== team._id && row.displayName.toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw new ConvexError("Nama team sudah dipakai team lain.");
    patch.displayName = name;
    patch.nameSource = "admin";
  }
  if (args.captainPlayerId !== undefined) {
    if (!team.rosterPlayerIds?.includes(args.captainPlayerId)) {
      throw new ConvexError("Kapten harus anggota roster team ini.");
    }
    patch.captainPlayerId = args.captainPlayerId;
  }

  if (args.logoStorageId !== undefined)
    Object.assign(patch, await teamLogoPatch(ctx, team, args.logoStorageId));

  await ctx.db.patch(team._id, patch);
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor: await canonicalActor(ctx, session),
    action: "tournament.team_details",
    before: team.displayName,
    after: String(patch.displayName ?? team.displayName),
  });
  return { participantId: team._id };
}

/** Validates an uploaded team logo and mirrors its URL into the identity every card reads. */
export async function teamLogoPatch(
  ctx: MutationCtx,
  team: Doc<"tournamentParticipants">,
  logoStorageId: Id<"_storage">,
) {
  const file = await ctx.db.system.get("_storage", logoStorageId);
  if (
    !file ||
    !LOGO_TYPES.includes(file.contentType ?? "") ||
    file.size <= 0 ||
    file.size > LOGO_MAX_BYTES
  )
    throw new ConvexError("Logo team harus PNG, JPG atau WebP, maksimal 2 MB.");
  const logoSrc = await ctx.storage.getUrl(logoStorageId);
  if (!logoSrc) throw new ConvexError("Logo team tidak ditemukan. Upload ulang.");
  const identity = resolveTournamentTeamIdentity(team) ?? {
    key: String(team._id),
    name: team.displayName,
    code: team.displayName.slice(0, 3).toUpperCase(),
    accent: "#F5C400",
  };
  return { logoStorageId, catalogIdentity: { ...identity, logoSrc } };
}
