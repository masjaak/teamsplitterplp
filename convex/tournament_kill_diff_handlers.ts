import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminAnyCapability } from "./admin_auth";
import {
  canonicalActor,
  getTournament,
  killRecapFingerprint,
  listStageMatches,
  listStages,
  stageParticipantRows,
  writeAudit,
} from "./tournament_api_db";
import { saveKillRecapArgs } from "./tournament_match_args";
import { assertStandingsNotConsumed } from "./tournament_match_handlers";

type SaveKillRecapArgs = ObjectType<typeof saveKillRecapArgs>;

/** Saves one group's official Kill Diff recap atomically: every team, balanced totals. */
export async function saveKillRecapHandler(ctx: MutationCtx, args: SaveKillRecapArgs) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.type !== "round_robin") {
    throw new ConvexError("Rekap Kill Diff hanya untuk Group Stage / Round Robin.");
  }
  const tournament = await getTournament(ctx, stage.tournamentId);
  if (tournament.status !== "ongoing" || !["active", "completed"].includes(stage.status)) {
    throw new ConvexError("Rekap Kill Diff hanya dapat diubah saat tournament berjalan.");
  }
  const label = `Group ${args.group}`;
  const participants = await stageParticipantRows(ctx, tournament._id, stage);
  const groupIds = new Set(
    participants
      .filter((participant: any) => (participant.group ?? "A") === args.group)
      .map((participant: any) => String(participant._id)),
  );
  const rowIds = new Set(args.rows.map((row) => String(row.participantId)));
  if (
    groupIds.size === 0 ||
    rowIds.size !== args.rows.length ||
    rowIds.size !== groupIds.size ||
    [...rowIds].some((id) => !groupIds.has(id))
  ) {
    throw new ConvexError(`Isi Kill Untuk dan Kill Lawan untuk semua tim ${label}.`);
  }
  for (const row of args.rows) {
    for (const value of [row.killsFor, row.killsAgainst]) {
      if (!Number.isInteger(value) || value < 0) {
        throw new ConvexError("Kill Untuk dan Kill Lawan harus bilangan bulat 0 atau lebih.");
      }
    }
  }
  const totalFor = args.rows.reduce((sum, row) => sum + row.killsFor, 0);
  const totalAgainst = args.rows.reduce((sum, row) => sum + row.killsAgainst, 0);
  if (totalFor !== totalAgainst) {
    throw new ConvexError(
      `Total Kill Untuk (${totalFor}) harus sama dengan total Kill Lawan (${totalAgainst}) di ${label}.`,
    );
  }
  const recaps = stage.killRecap ?? [];
  const previous = recaps.find((entry) => entry.group === args.group);
  if ((previous?.revision ?? 0) !== args.expectedRevision) {
    throw new ConvexError(`Rekap Kill Diff ${label} sudah berubah. Muat ulang sebelum menyimpan.`);
  }
  await assertStandingsNotConsumed(ctx, await listStages(ctx, tournament._id), stage);

  const groupMatches = (await listStageMatches(ctx, stage._id)).filter(
    (match) =>
      match.status === "finished" &&
      groupIds.has(String(match.participantAId)) &&
      groupIds.has(String(match.participantBId)),
  );
  const now = Date.now();
  const next = {
    group: args.group,
    rows: args.rows,
    revision: (previous?.revision ?? 0) + 1,
    resultFingerprint: killRecapFingerprint(groupMatches),
    savedAt: now,
  };
  await ctx.db.patch(stage._id, {
    killRecap: [...recaps.filter((entry) => entry.group !== args.group), next],
    updatedAt: now,
  });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor: await canonicalActor(ctx, session),
    action: "tournament.kill_recap.save",
    before: previous ? JSON.stringify({ group: args.group, rows: previous.rows }) : undefined,
    after: JSON.stringify({ group: args.group, rows: args.rows }),
  });
  return { revision: next.revision };
}
