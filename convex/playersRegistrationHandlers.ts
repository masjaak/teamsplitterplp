import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { loadActiveTeamCatalog } from "./teams";
import { isValidMood } from "./mood";
import { TEAM_REGISTRATION_MAX } from "../src/lib/team-registration-quota";
import { isPortalMaintenance } from "../src/lib/portal-gate";
import { requireAdminCapability } from "./admin_auth";
import {
  rejectDeactivatedMemberIfAuthenticated,
  requireRoomEligibleMemberProfile,
} from "./authz";
import { resolvePublicDisplayName } from "./dataStrip";
import { assertRoomRegistrationAllowed, registrationError } from "./room_registration";
import { cleanRankStars } from "./playersInput";
import type {
  RemoveTeamFromRoomArgs,
  RenameRegisteredTeamArgs,
  SubmitPlayerArgs,
  SubmitPlayerToRoomArgs,
  SubmitTeamToRoomArgs,
} from "./playersHandlerTypes";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rejectIfPortalMaintenance(ctx: any): Promise<void> {
  const rows = (await ctx.db.query("mabarSettings").collect()) as Array<{
    portalStatus?: string;
  }>;
  if (rows.length === 0) return;
  const settings = rows[0];
  if (isPortalMaintenance(settings)) {
    throw new ConvexError("Portal lagi maintenance. Admin lagi setup, balik lagi sebentar ya 🛠️");
  }
}

type NormalizedTeamMember = {
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole: string;
  rank: string;
  rankStars: number | undefined;
};

/** Rooms without a tournament policy still take the room form, from signed-in active members only. */
async function assertLegacyRoomFormAllowed(ctx: MutationCtx, roomCode: string) {
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
    .unique();
  const tournaments = room
    ? await ctx.db
        .query("tournaments")
        .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
        .take(100)
    : [];
  if (tournaments.some((tournament) => tournament.registrationPolicy !== undefined)) {
    throw new ConvexError("Event ini hanya menerima pendaftaran member melalui akun.");
  }
  await requireRoomEligibleMemberProfile(ctx);
}

export const submitPlayerHandler = async (ctx: MutationCtx, args: SubmitPlayerArgs) => {
  await rejectDeactivatedMemberIfAuthenticated(ctx);
  if (!args.roomCode?.trim()) {
    registrationError(
      "CLIENT_UPDATE_REQUIRED",
      "Versi app lu perlu diperbarui dulu sebelum daftar room. Tutup dan buka ulang app, Pak.",
    );
  }
  await assertLegacyRoomFormAllowed(ctx, args.roomCode);
  const submittedName = args.name.trim();
  const submittedNickname = args.nickname.trim();
  if (!submittedName) throw new ConvexError("Nama belum diisi.");
  if (!submittedNickname) throw new ConvexError("Nickname ML belum diisi.");
  const nickname = resolvePublicDisplayName({
    approvedNickname: submittedNickname,
    displayName: submittedName,
  });
  const name = resolvePublicDisplayName({
    displayName: submittedName,
    legacyDisplayName: nickname,
  });
  if (!args.mainRole) throw new ConvexError("Pilih role utama dulu.");
  if (!args.rank) throw new ConvexError("Pilih rank dulu.");
  if (!args.status) throw new ConvexError("Pilih status dulu.");
  if (!isValidMood(args.mood)) {
    throw new ConvexError("Mood tidak valid.");
  }

  const { room } = await assertRoomRegistrationAllowed(ctx, {
    roomCode: args.roomCode,
    requestedSlots: 1,
    nicknames: [nickname],
  });

  const now = Date.now();
  return await ctx.db.insert("players", {
    name,
    nickname,
    mainRole: args.mainRole,
    secondaryRole: args.secondaryRole,
    rank: args.rank,
    rankStars: cleanRankStars(args.rankStars, args.rank),
    status: args.status,
    mood: args.mood ?? undefined,
    isValid: true,
    roomId: room._id,
    roomCode: room.roomCode,
    createdAt: now,
    updatedAt: now,
  });
};

export const submitPlayerToRoomHandler = async (ctx: MutationCtx, args: SubmitPlayerToRoomArgs) => {
  await rejectDeactivatedMemberIfAuthenticated(ctx);
  await rejectIfPortalMaintenance(ctx);
  await assertLegacyRoomFormAllowed(ctx, args.roomCode);
  const submittedName = args.name.trim();
  const submittedNickname = args.nickname.trim();
  if (!submittedName) throw new ConvexError("Nama belum diisi.");
  if (!submittedNickname) throw new ConvexError("Nickname ML belum diisi.");
  const nickname = resolvePublicDisplayName({
    approvedNickname: submittedNickname,
    displayName: submittedName,
  });
  const name = resolvePublicDisplayName({
    displayName: submittedName,
    legacyDisplayName: nickname,
  });
  if (!args.mainRole) throw new ConvexError("Pilih role utama dulu.");
  if (!args.rank) throw new ConvexError("Pilih rank dulu.");
  if (!args.status) throw new ConvexError("Pilih status dulu.");
  if (!isValidMood(args.mood)) {
    throw new ConvexError("Mood tidak valid.");
  }

  const { room } = await assertRoomRegistrationAllowed(ctx, {
    roomCode: args.roomCode,
    requestedSlots: 1,
    nicknames: [nickname],
  });

  const now = Date.now();
  return await ctx.db.insert("players", {
    name,
    nickname,
    mainRole: args.mainRole,
    secondaryRole: args.secondaryRole,
    rank: args.rank,
    rankStars: cleanRankStars(args.rankStars, args.rank),
    status: args.status,
    mood: args.mood ?? undefined,
    isValid: true,
    roomId: room._id,
    roomCode: room.roomCode,
    createdAt: now,
    updatedAt: now,
  });
};

export const submitTeamToRoomHandler = async (ctx: MutationCtx, args: SubmitTeamToRoomArgs) => {
  await rejectDeactivatedMemberIfAuthenticated(ctx);
  await rejectIfPortalMaintenance(ctx);
  await assertLegacyRoomFormAllowed(ctx, args.roomCode);

  const teamName = args.teamName.trim();
  if (teamName.length < 3) throw new ConvexError("Nama tim minimal 3 karakter.");
  if (args.mains.length !== 5)
    throw new ConvexError("Tim harus tepat 5 pemain (1 kapten + 4 pemain).");
  if (args.reserves.length > 0)
    throw new ConvexError("Registrasi tim tidak menerima pemain cadangan.");
  const persistedCatalog = await ctx.db.query("teamCatalog").collect();
  const catalog = await loadActiveTeamCatalog(ctx);
  if (
    persistedCatalog.length > 0 &&
    !catalog.some((team) => team.name.toLowerCase() === teamName.toLowerCase())
  ) {
    throw new ConvexError("Identitas tim tidak aktif atau tidak terdaftar di katalog.");
  }

  const captains = args.mains.filter((m) => m.isCaptain);
  if (captains.length !== 1) throw new ConvexError("Tim harus punya tepat 1 kapten.");

  const all = [...args.mains, ...args.reserves];
  const members: NormalizedTeamMember[] = all.map((m) => {
    if (!m.name.trim()) throw new ConvexError("Nama pemain belum diisi.");
    if (!m.nickname.trim()) throw new ConvexError("Nickname pemain belum diisi.");
    if (!m.mainRole) throw new ConvexError("Role pemain belum dipilih.");
    if (!m.rank) throw new ConvexError("Rank pemain belum dipilih.");
    return {
      name: resolvePublicDisplayName({
        displayName: m.name,
        legacyDisplayName: m.nickname,
      }),
      nickname: resolvePublicDisplayName({
        approvedNickname: m.nickname,
        displayName: m.name,
      }),
      mainRole: m.mainRole,
      secondaryRole: m.secondaryRole ?? "",
      rank: m.rank,
      rankStars: cleanRankStars(m.rankStars, m.rank),
    };
  });

  const { room, players } = await assertRoomRegistrationAllowed(ctx, {
    roomCode: args.roomCode,
    requestedSlots: members.length,
    nicknames: members.map((member) => member.nickname),
    teamName,
    joinMode: "party",
  });
  const existing = players as Array<{ registeredTeamName?: string }>;

  // Hard cap on the number of registered squads. Same constant the
  // public form enforces — never trust the client. Counts DISTINCT
  // `registeredTeamName` so a half-registered team that retried
  // doesn't count twice.
  const registeredTeamSet = new Set<string>();
  for (const p of existing) {
    const t = (p.registeredTeamName ?? "").trim().toLowerCase();
    if (t) registeredTeamSet.add(t);
  }
  if (registeredTeamSet.size >= TEAM_REGISTRATION_MAX) {
    throw new ConvexError(
      `Pendaftaran tim sudah penuh (${registeredTeamSet.size}/${TEAM_REGISTRATION_MAX}). Tunggu room berikutnya.`,
    );
  }

  const teamExists = existing.some(
    (p) => (p.registeredTeamName ?? "").trim().toLowerCase() === teamName.toLowerCase(),
  );
  if (teamExists) throw new ConvexError("Nama tim sudah dipakai di room ini.");

  const now = Date.now();
  const insert = (m: (typeof members)[number], status: string, isCaptain: boolean) =>
    ctx.db.insert("players", {
      name: m.name,
      nickname: m.nickname,
      mainRole: m.mainRole,
      secondaryRole: m.secondaryRole,
      rank: m.rank,
      rankStars: m.rankStars,
      status,
      isValid: true,
      roomId: room._id,
      roomCode: room.roomCode,
      registeredTeamName: teamName,
      isCaptain,
      createdAt: now,
      updatedAt: now,
    });

  for (const [index, member] of members.entries()) {
    const isMain = index < args.mains.length;
    await insert(member, isMain ? "Ready" : "Cadangan", isMain && args.mains[index].isCaptain);
  }

  const captainName = captains[0].name.trim();
  await ctx.db.insert("auditLogs", {
    roomId: room._id,
    action: "team.registered",
    actorLabel: captainName || "Kapten",
    targetType: "team",
    targetLabel: teamName,
    after: `${args.mains.length} inti, ${args.reserves.length} cadangan`,
    createdAt: now,
  });

  return { teamName, inserted: all.length };
};

export const removeTeamFromRoomHandler = async (ctx: MutationCtx, args: RemoveTeamFromRoomArgs) => {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode))
    .unique();
  if (!room) throw new ConvexError("Room mabar tidak ditemukan.");

  const target = args.teamName.trim().toLowerCase();
  const rows = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  const members = rows.filter((p) => (p.registeredTeamName ?? "").trim().toLowerCase() === target);
  for (const m of members) await ctx.db.delete(m._id);

  await ctx.db.insert("auditLogs", {
    roomId: room._id,
    action: "team.removed",
    actorLabel: (args.actorLabel ?? "Admin").trim() || "Admin",
    targetType: "team",
    targetLabel: args.teamName.trim(),
    before: `${members.length} pemain`,
    createdAt: Date.now(),
  });

  return { removed: members.length };
};

export const renameRegisteredTeamHandler = async (
  ctx: MutationCtx,
  args: RenameRegisteredTeamArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode))
    .unique();
  if (!room) throw new ConvexError("Room mabar tidak ditemukan.");

  const from = args.fromName.trim();
  const to = args.toName.trim();
  if (!to) throw new ConvexError("Identitas baru belum dipilih.");
  if (from.toLowerCase() === to.toLowerCase()) return { updated: 0 };
  const persistedCatalog = await ctx.db.query("teamCatalog").collect();
  const catalog = await loadActiveTeamCatalog(ctx);
  if (
    persistedCatalog.length > 0 &&
    !catalog.some((team) => team.name.toLowerCase() === to.toLowerCase())
  ) {
    throw new ConvexError("Identitas tim tidak aktif atau tidak terdaftar di katalog.");
  }

  const rows = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  const taken = rows.some(
    (p) => (p.registeredTeamName ?? "").trim().toLowerCase() === to.toLowerCase(),
  );
  if (taken) throw new ConvexError("Identitas itu sudah diklaim tim lain di room ini.");
  const members = rows.filter(
    (p) => (p.registeredTeamName ?? "").trim().toLowerCase() === from.toLowerCase(),
  );
  if (members.length === 0) throw new ConvexError("Tim tidak ditemukan.");

  const now = Date.now();
  for (const m of members) {
    await ctx.db.patch(m._id, { registeredTeamName: to, updatedAt: now });
  }

  await ctx.db.insert("auditLogs", {
    roomId: room._id,
    action: "team.renamed",
    actorLabel: (args.actorLabel ?? "Admin").trim() || "Admin",
    targetType: "team",
    targetLabel: to,
    before: from,
    after: to,
    createdAt: now,
  });
  return { updated: members.length };
};
