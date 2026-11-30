import { ConvexError, v, type ObjectType } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdminCapability } from "./admin_auth";
import { adminLabel } from "./roomShared";
import { stablePreviewToken } from "./tournament_management_core";

// One atomic event-level cleanup (state machine in event_purge.integration.test.ts).
export const eventPurgePreviewArgs = { adminToken: v.string(), roomId: v.id("rooms") };
export const eventPurgeArgs = { ...eventPurgePreviewArgs, previewToken: v.string() };
export const markLegacyTestEventArgs = eventPurgePreviewArgs;

type Ctx = QueryCtx | MutationCtx;

// Owner-authorized 2026-11-30: PROD p5ju44 "SQUAD CLASH" solo room, wrong registration mode; its rows are not kept.
export const OWNER_AUTHORIZED_TEST_ROOMS = new Set<string>(["jd7czc053w802jh8263tmdnhbtnrqvsr"]);
type RoomId = Id<"rooms">;

const byTournament = (ctx: Ctx, table: any, tournamentId: Id<"tournaments">) =>
  ctx.db
    .query(table)
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournamentId))
    .collect();
const byRoomId = (ctx: Ctx, table: any, roomId: RoomId) =>
  ctx.db
    .query(table)
    .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
    .collect();
const byRoomCode = (ctx: Ctx, table: any, roomCode: string) =>
  ctx.db
    .query(table)
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
    .collect();

/** Every row owned exclusively by this room. Member profiles, storage objects and audit logs are never included. */
async function collectEventRows(ctx: Ctx, room: Doc<"rooms">) {
  const tournaments = await byRoomId(ctx, "tournaments", room._id);
  const perTournament = async (table: string) =>
    (await Promise.all(tournaments.map((t: any) => byTournament(ctx, table, t._id)))).flat();
  const playerRows = [
    ...(await byRoomCode(ctx, "players", room.roomCode)),
    ...(await byRoomId(ctx, "players", room._id)),
  ];
  const players = [...new Map(playerRows.map((row: any) => [String(row._id), row])).values()];
  // shortcut: playerTournamentHistory/playerMatchHistory have no room index and are empty in PROD; add them here once they are written.
  return {
    tournaments,
    squads: await perTournament("tournamentSquads"),
    participants: await perTournament("tournamentParticipants"),
    stages: await perTournament("tournamentStages"),
    matches: await perTournament("tournamentMatches"),
    players,
    selections: await byRoomId(ctx, "roomCompetitiveSelections", room._id),
    generations: await byRoomId(ctx, "roomCompetitiveTeamGenerations", room._id),
    responses: await byRoomId(ctx, "tournamentResponses", room._id),
    attendance: await byRoomId(ctx, "matchAttendance", room._id),
    calendar: await byRoomId(ctx, "calendarEngagement", room._id),
    brackets: await byRoomCode(ctx, "brackets", room.roomCode),
    bracketMatches: await byRoomCode(ctx, "bracketMatches", room.roomCode),
  };
}

function purgeBlocker(room: Doc<"rooms">): string | null {
  if (!room.isTestEvent)
    return "Hapus permanen hanya untuk event uji. Gunakan Trash atau Arsip untuk event komunitas.";
  if (!room.deletedAt) return "Pindahkan event uji ke Trash sebelum dihapus permanen.";
  return null;
}

async function buildPreview(ctx: Ctx, room: Doc<"rooms">) {
  const rows = await collectEventRows(ctx, room);
  const counts = Object.fromEntries(
    Object.entries(rows).map(([key, list]) => [key, list.length]),
  ) as Record<keyof typeof rows, number>;
  const blocker = purgeBlocker(room);
  return {
    rows,
    preview: {
      canPurge: blocker === null,
      blocker,
      room: { id: room._id, title: room.title, roomCode: room.roomCode },
      counts,
      previewToken: stablePreviewToken({ roomId: String(room._id), counts }),
    },
  };
}

export async function previewEventPurgeHandler(
  ctx: QueryCtx,
  args: ObjectType<typeof eventPurgePreviewArgs>,
) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const room = await ctx.db.get(args.roomId);
  if (!room) throw new ConvexError("Event tidak ditemukan.");
  return (await buildPreview(ctx, room)).preview;
}

export async function purgeEventHandler(ctx: MutationCtx, args: ObjectType<typeof eventPurgeArgs>) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const room = await ctx.db.get(args.roomId);
  if (!room) return { alreadyGone: true }; // a retried request after success
  const { rows, preview } = await buildPreview(ctx, room);
  if (preview.blocker) throw new ConvexError(preview.blocker);
  if (preview.previewToken !== args.previewToken)
    throw new ConvexError("Data event berubah. Muat ulang ringkasan sebelum menghapus.");

  for (const list of Object.values(rows)) for (const row of list) await ctx.db.delete(row._id);
  await ctx.db.delete(room._id);
  await ctx.db.insert("auditLogs", {
    roomId: room._id,
    action: "event.purge",
    actorLabel: await adminLabel(ctx, session),
    targetType: "room",
    targetId: String(room._id),
    before: JSON.stringify({ roomCode: room.roomCode, title: room.title, ...preview.counts }),
    after: "purged",
    createdAt: Date.now(),
  });
  return { alreadyGone: false, counts: preview.counts };
}

/** Pre-dummy-mode test rooms: reclassify only when no member data or results exist. */
export async function markLegacyTestEventHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof markLegacyTestEventArgs>,
) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const room = await ctx.db.get(args.roomId);
  if (!room) throw new ConvexError("Event tidak ditemukan.");
  if (room.isTestEvent) return { idempotent: true };
  if (room.status === "Finished")
    throw new ConvexError(
      "Event yang sudah selesai adalah riwayat komunitas dan tidak bisa diubah.",
    );
  const rows = await collectEventRows(ctx, room);
  const memberData =
    rows.players.length +
    rows.squads.length +
    rows.participants.length +
    rows.matches.length +
    rows.responses.length +
    rows.brackets.length;
  const ownerAuthorized = OWNER_AUTHORIZED_TEST_ROOMS.has(String(room._id));
  if (memberData > 0 && !ownerAuthorized)
    throw new ConvexError(
      "Event ini punya pendaftar atau hasil, jadi tidak bisa ditandai sebagai event uji.",
    );
  await ctx.db.patch(room._id, { isTestEvent: true, updatedAt: Date.now() });
  await ctx.db.insert("auditLogs", {
    roomId: room._id,
    action: "event.mark_test",
    actorLabel: await adminLabel(ctx, session),
    targetType: "room",
    targetId: String(room._id),
    before: ownerAuthorized ? `community (owner-authorized, ${memberData} rows)` : "community",
    after: "test",
    createdAt: Date.now(),
  });
  return { idempotent: false };
}
