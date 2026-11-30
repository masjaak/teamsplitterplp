import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { createRoomHandler } from "./roomLifecycleHandlers";
import { canonicalActor, parseConfig, writeAudit } from "./tournament_api_db";
import { cleanText, parsePreset } from "./tournament_api_validation";
import { createHandler } from "./tournament_registration_handlers";
import { createPresetStages, validateStagePlan } from "./tournament_management_core";
import { transitionHandler } from "./tournament_lifecycle_handlers";
import { createEventArgs } from "./tournament_event_args";

type CreateEventArgs = ObjectType<typeof createEventArgs>;
const MAX_5V5_TEAMS = 40;
const MAX_INDIVIDUAL_ENTRANTS = 256;
const BEST_OF_VALUES = [1, 3, 5];

function parseEventDate(value: string, label: string): { iso: string; timestamp: number } {
  const trimmed = value.trim();
  if (!trimmed || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
    throw new ConvexError(`${label} harus memiliki zona waktu eksplisit.`);
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isFinite(timestamp)) throw new ConvexError(`${label} tidak valid.`);
  return { iso: new Date(timestamp).toISOString(), timestamp };
}

export async function createEventHandler(ctx: MutationCtx, args: CreateEventArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const idempotencyKey = args.idempotencyKey.trim();
  if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    throw new ConvexError("Idempotency key harus 8 sampai 128 karakter.");
  }
  const name = cleanText(args.name, "Nama event", 120);
  if (!Number.isInteger(args.capacity) || args.capacity < 2) {
    throw new ConvexError("Kapasitas minimal 2 participant.");
  }
  if (args.competitionType === "5v5" && args.capacity > MAX_5V5_TEAMS) {
    throw new ConvexError(`Kapasitas 5v5 maksimal ${MAX_5V5_TEAMS} tim.`);
  }
  if (args.competitionType === "1vs1" && args.capacity > MAX_INDIVIDUAL_ENTRANTS) {
    throw new ConvexError(`Kapasitas 1vs1 maksimal ${MAX_INDIVIDUAL_ENTRANTS} participant.`);
  }

  const matchAt = parseEventDate(args.matchAt, "Tanggal event");
  const registrationStartsAt = parseEventDate(
    args.registrationStartsAt,
    "Tanggal buka pendaftaran",
  );
  const registrationDeadlineAt = parseEventDate(
    args.registrationDeadlineAt,
    "Deadline pendaftaran",
  );
  const now = Date.now();
  if (matchAt.timestamp <= now || registrationDeadlineAt.timestamp <= now) {
    throw new ConvexError("Tanggal event dan deadline pendaftaran harus di masa depan.");
  }
  if (
    registrationStartsAt.timestamp >= registrationDeadlineAt.timestamp ||
    registrationDeadlineAt.timestamp >= matchAt.timestamp
  ) {
    throw new ConvexError("Urutan tanggal harus buka pendaftaran → tutup pendaftaran → event.");
  }
  const openRegistration = args.openRegistration === true;
  if (openRegistration && registrationStartsAt.timestamp > now) {
    throw new ConvexError("Pendaftaran belum dimulai pada tanggal yang dipilih.");
  }
  const bestOf = args.bestOf ?? 1;
  const playoffBestOf = args.playoffBestOf ?? bestOf;
  const finalBestOf = args.finalBestOf ?? playoffBestOf;
  if (![bestOf, playoffBestOf, finalBestOf].every((value) => BEST_OF_VALUES.includes(value))) {
    throw new ConvexError("Best-of harus BO1, BO3, atau BO5.");
  }

  const formatPreset = parsePreset(args.formatPreset);
  const squadMode = args.registrationMode === "squad";
  if (squadMode && args.competitionType !== "5v5") {
    throw new ConvexError("Pendaftaran squad hanya untuk kompetisi 5v5.");
  }
  const maxSubstitutes = args.squadMaxSubstitutes ?? 2;
  if (!Number.isInteger(maxSubstitutes) || maxSubstitutes < 0 || maxSubstitutes > 5) {
    throw new ConvexError("Jumlah cadangan squad harus 0 sampai 5.");
  }
  const participantMode = args.competitionType === "5v5" ? "team" : "individual";
  const teamSize = args.competitionType === "5v5" ? 5 : 1;
  const targetPlayers = args.competitionType === "5v5" ? args.capacity * 5 : args.capacity;
  const plans = createPresetStages(formatPreset, { bestOf });
  const planValidation = validateStagePlan(plans, args.capacity);
  if (!planValidation.ok) throw new ConvexError(planValidation.reason);

  const fingerprint = JSON.stringify([
    name,
    args.competitionType,
    args.capacity,
    formatPreset,
    matchAt.iso,
    registrationStartsAt.iso,
    registrationDeadlineAt.iso,
    args.timezoneLabel,
    openRegistration,
    bestOf,
    finalBestOf,
    ...(args.playoffBestOf === undefined ? [] : [playoffBestOf]),
    ...(squadMode ? ["squad", maxSubstitutes] : []),
    args.matchTime?.trim() ?? null,
    args.registrationDeadline?.trim() ?? null,
    args.closedMessage?.trim() ?? null,
    args.customRoomCode?.trim() ?? null,
  ]);
  const existing = await ctx.db
    .query("tournaments")
    .withIndex("by_creationKey", (q) => q.eq("creationKey", idempotencyKey))
    .unique();
  if (existing) {
    if (existing.creationFingerprint !== fingerprint) {
      throw new ConvexError("Idempotency key sudah digunakan untuk konfigurasi event berbeda.");
    }
    const room = await ctx.db.get(existing.roomId);
    if (!room) throw new ConvexError("Room event tidak ditemukan.");
    return {
      roomId: room._id,
      tournamentId: existing._id,
      roomCode: room.roomCode,
      quotaPlayers: targetPlayers,
      idempotent: true,
    };
  }

  const room = await createRoomHandler(ctx, {
    adminToken: args.adminToken,
    title: name,
    matchTime: args.matchTime,
    registrationDeadline: args.registrationDeadline,
    maxPlayers: targetPlayers,
    closedMessage: args.closedMessage,
    customRoomCode: args.customRoomCode,
    matchAt: matchAt.iso,
    registrationStartsAt: registrationStartsAt.iso,
    registrationDeadlineAt: registrationDeadlineAt.iso,
    timezoneLabel: args.timezoneLabel,
    teamJoinEnabled: false,
  });
  const created = await createHandler(ctx, {
    adminToken: args.adminToken,
    roomId: room.id,
    name,
    participantMode,
    teamSize,
    formatPreset,
  });

  await ctx.db.patch(room.id, {
    maxPlayers: targetPlayers,
    teamJoinEnabled: false,
    ...(args.testEvent ? { isTestEvent: true } : {}),
    updatedAt: now,
    ...(openRegistration
      ? {}
      : {
          status: "Closed",
          registrationState: "closed",
          registrationOpenedAt: undefined,
          registrationClosedAt: undefined,
          registrationClosedReason: undefined,
        }),
  });
  await ctx.db.patch(created.tournamentId, {
    ...(squadMode
      ? {
          registrationPolicy: "squad_v1" as const,
          squadCapacity: args.capacity,
          squadRules: { activePlayers: 5, maxSubstitutes },
        }
      : { registrationPolicy: "solo_v2" as const, rosterStatus: "pending" as const }),
    creationKey: idempotencyKey,
    creationFingerprint: fingerprint,
  });

  const stages = await ctx.db
    .query("tournamentStages")
    .withIndex("by_tournamentId_order", (q) => q.eq("tournamentId", created.tournamentId))
    .take(4);
  for (const stage of stages) {
    const config = parseConfig(stage.config);
    config.bestOf = bestOf;
    if (stage.type === "single_elimination" || stage.type === "double_elimination") {
      config.bestOf = playoffBestOf;
      config.finalBestOf = finalBestOf;
    }
    await ctx.db.patch(stage._id, { config: JSON.stringify(config) });
  }

  if (openRegistration) {
    await transitionHandler(ctx, {
      adminToken: args.adminToken,
      tournamentId: created.tournamentId,
      event: "open_registration",
    });
  }

  const actor = await canonicalActor(ctx, session);
  await writeAudit(ctx, {
    roomId: room.id,
    tournamentId: created.tournamentId,
    actor,
    action: "tournament.create_event",
    after: JSON.stringify({
      competitionType: args.competitionType,
      capacity: args.capacity,
      targetPlayers,
      formatPreset,
      registrationPolicy: squadMode ? "squad_v1" : "solo_v2",
      openRegistration,
    }),
  });

  return {
    roomId: room.id,
    tournamentId: created.tournamentId,
    roomCode: room.roomCode,
    quotaPlayers: targetPlayers,
    idempotent: false,
  };
}
