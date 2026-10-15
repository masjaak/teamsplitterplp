import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import {
  canonicalActor,
  getTournament,
  parseConfig,
  writeAudit,
  type DbCtx,
} from "./tournament_api_db";
import { validateStagePlan } from "./tournament_management_core";
import type { StageStatus, StageType } from "./tournament_management_types";
import { previewCapacityChangeArgs, applyCapacityChangeArgs } from "./tournament_capacity_args";

type PreviewArgs = ObjectType<typeof previewCapacityChangeArgs>;
type ApplyArgs = ObjectType<typeof applyCapacityChangeArgs>;
const MAX_5V5_TEAMS = 40;
const MAX_INDIVIDUALS = 256;

async function capacityPlan(ctx: QueryCtx | MutationCtx, args: PreviewArgs) {
  const tournament = await getTournament(ctx, args.tournamentId);
  const room = await ctx.db.get(tournament.roomId);
  const blockers: string[] = [];
  const team = tournament.participantMode === "team";
  const currentCapacity = team ? Math.floor((room?.maxPlayers ?? 0) / 5) : (room?.maxPlayers ?? 0);
  const validInput =
    Number.isInteger(args.capacity) &&
    args.capacity >= 2 &&
    args.capacity <= (team ? MAX_5V5_TEAMS : MAX_INDIVIDUALS);
  const targetPlayers = team ? args.capacity * 5 : args.capacity;
  if (!room) blockers.push("Room pendaftaran tournament tidak ditemukan.");
  if (tournament.registrationPolicy !== "solo_v2")
    blockers.push("Ubah kapasitas hanya tersedia untuk Tournament V2.");
  if (team && tournament.teamSize !== 5)
    blockers.push("Kapasitas tim V2 harus terdiri dari 5 pemain.");
  if (!validInput)
    blockers.push(
      team
        ? `Kapasitas harus 2–${MAX_5V5_TEAMS} tim.`
        : `Kapasitas harus 2–${MAX_INDIVIDUALS} entrant.`,
    );
  if (!["draft", "registration_open", "registration_closed"].includes(tournament.status))
    blockers.push("Kapasitas hanya bisa diubah sebelum roster lock dan tournament berjalan.");
  if (tournament.rosterStatus === "locked")
    blockers.push("Roster sudah dikunci. Kapasitas tidak dapat diubah.");
  if (tournament.revision !== args.expectedRevision)
    blockers.push("Data tournament berubah. Muat ulang sebelum mengubah kapasitas.");
  const [main, stages, matches] = await Promise.all([
    ctx.db
      .query("players")
      .withIndex("by_tournamentId_registrationState_queueOrder", (q) =>
        q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "main"),
      )
      .take(257),
    ctx.db
      .query("tournamentStages")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
      .take(5),
    ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
      .take(1),
  ]);
  if (
    stages.some((stage) =>
      ["ready", "published", "active", "completed", "locked"].includes(stage.status),
    )
  )
    blockers.push("Stage bracket sudah diterapkan. Kapasitas tidak dapat diubah.");
  const activeMain = main.filter(
    (p) => p.isValid !== false && !["Batal", "No-show", "Cadangan"].includes(p.status ?? ""),
  );
  if (targetPlayers < activeMain.length)
    blockers.push("Kapasitas tidak boleh lebih kecil dari main registrations yang masih aktif.");
  if (matches.length)
    blockers.push(
      "Struktur match sudah dibuat. Kapasitas tidak dapat diubah setelah bracket apply.",
    );
  const plans = stages.map((stage) => ({
    order: stage.order,
    type: stage.type as StageType,
    name: stage.name,
    status: stage.status as StageStatus,
    source: (stage.order === 1 ? "tournament" : "previous_stage") as
      "tournament" | "previous_stage",
    config: parseConfig(stage.config),
  }));
  if (validInput && plans.length) {
    const result = validateStagePlan(plans, team ? args.capacity : targetPlayers);
    if (!result.ok) blockers.push(`Kapasitas tidak sesuai dengan format stage: ${result.reason}`);
  }
  const fingerprint = JSON.stringify({
    tournamentId: tournament._id,
    revision: tournament.revision,
    status: tournament.status,
    rosterStatus: tournament.rosterStatus,
    currentMaxPlayers: room?.maxPlayers,
    capacity: args.capacity,
    targetPlayers,
    activeMain: activeMain.map((p) => [String(p._id), p.isValid, p.status]).sort(),
    stageConfigs: stages.map((s) => [String(s._id), s.config, s.revision, s.status]),
    matches: matches.map((m) => String(m._id)),
  });
  const waitlist = await ctx.db
    .query("players")
    .withIndex("by_tournamentId_registrationState_queueOrder", (q) =>
      q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "waitlist"),
    )
    .take(4097);
  return {
    tournament,
    room,
    currentCapacity,
    nextCapacity: args.capacity,
    targetPlayers,
    mainRegistrationCount: activeMain.length,
    eligibleMainCount: activeMain.filter(
      (p) => p.isValid === true && p.mainRole?.trim() && p.secondaryRole?.trim() && p.rank?.trim(),
    ).length,
    waitlistCount:
      waitlist.length <= 4096 ? waitlist.filter((p) => p.isValid !== false).length : undefined,
    willRequireTeamRegeneration:
      team && tournament.rosterStatus === "review" && targetPlayers !== room?.maxPlayers,
    canApply: blockers.length === 0,
    blockers,
    fingerprint,
  };
}
export async function previewCapacityChangeHandler(ctx: QueryCtx, args: PreviewArgs) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const plan = await capacityPlan(ctx, args);
  return {
    canApply: plan.canApply,
    blockers: plan.blockers,
    currentCapacity: plan.currentCapacity,
    nextCapacity: plan.nextCapacity,
    targetPlayers: plan.targetPlayers,
    mainRegistrationCount: plan.mainRegistrationCount,
    eligibleMainCount: plan.eligibleMainCount,
    waitlistCount: plan.waitlistCount,
    willRequireTeamRegeneration: plan.willRequireTeamRegeneration,
    expectedRevision: plan.tournament.revision,
    fingerprint: plan.fingerprint,
  };
}
export async function applyCapacityChangeHandler(ctx: MutationCtx, args: ApplyArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.lastCapacityChangeFingerprint === args.fingerprint) {
    const room = await ctx.db.get(tournament.roomId);
    if (
      room?.maxPlayers ===
      (tournament.participantMode === "team" ? args.capacity * 5 : args.capacity)
    )
      return {
        updated: false,
        idempotent: true,
        targetPlayers: room.maxPlayers,
        revision: tournament.revision,
      };
  }
  if (!args.confirm) throw new ConvexError("Konfirmasi perubahan kapasitas wajib diaktifkan.");
  if (!args.reason.trim()) throw new ConvexError("Alasan perubahan kapasitas wajib diisi.");
  const plan = await capacityPlan(ctx, args);
  if (plan.fingerprint !== args.fingerprint || plan.tournament.revision !== args.expectedRevision)
    throw new ConvexError(
      "Data kapasitas berubah setelah preview. Muat ulang sebelum menerapkan perubahan.",
    );
  if (!plan.canApply)
    throw new ConvexError(plan.blockers[0] ?? "Perubahan kapasitas tidak dapat diterapkan.");
  const now = Date.now(),
    actor = await canonicalActor(ctx, session);
  await ctx.db.patch(plan.room!._id, { maxPlayers: plan.targetPlayers, updatedAt: now });
  await ctx.db.patch(tournament._id, {
    revision: tournament.revision + 1,
    updatedAt: now,
    updatedBy: actor,
    lastCapacityChangeFingerprint: args.fingerprint,
  });
  await writeAudit(ctx, {
    roomId: plan.room!._id,
    tournamentId: tournament._id,
    actor,
    action: "tournament.capacity.update",
    before: JSON.stringify({
      capacity: plan.currentCapacity,
      targetPlayers: plan.room!.maxPlayers,
      mainRegistrationCount: plan.mainRegistrationCount,
    }),
    after: JSON.stringify({
      capacity: plan.nextCapacity,
      targetPlayers: plan.targetPlayers,
      mainRegistrationCount: plan.mainRegistrationCount,
      waitlistCount: plan.waitlistCount,
      reason: args.reason.trim(),
    }),
  });
  return {
    updated: true,
    idempotent: false,
    targetPlayers: plan.targetPlayers,
    revision: tournament.revision + 1,
  };
}
