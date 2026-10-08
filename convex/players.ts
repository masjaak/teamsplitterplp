import { ConvexError, v } from "convex/values";
import { loadActiveTeamCatalog } from "./teams";
import { mutation, query } from "./_generated/server";
import {
  ACTIVE_TEAM_EXCLUDED_STATUSES,
  canPromoteToTeam,
  canRestoreToActive,
} from "./active_team_guard";
import { isValidMood } from "./mood";
import { canSubstitutePlayer } from "./substitute_guard";
import { canMovePlayer } from "./move_player_guard";
import {
  canAssignRoomPlayerToTeamSlot,
  canMoveRoomPlayerToReserve,
  isCoreTeamSlotRole,
  targetTeamExistsForSlotAssignment,
} from "./team_slot_assignment";
import { TEAM_REGISTRATION_MAX } from "../src/lib/team-registration-quota";
import { isPortalMaintenance } from "../src/lib/portal-gate";
import { deriveRosterLockState, checkRosterOperation } from "../src/lib/roster-lock-state";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { requireVerifiedMemberWhenAuthenticated } from "./authz";
import { resolvePublicDisplayName, toPublicPlayerRow } from "./dataStrip";
import type { Id } from "./_generated/dataModel";
import { evaluateManualRoomPlayerAdd } from "./manual_room_player";
import { assertRoomRegistrationAllowed, registrationError } from "./room_registration";

// ---------------------------------------------------------------------------
// Portal maintenance guard — defense in depth.
// `submitPlayerToRoom` and `submitTeamToRoom` are public-by-design (no
// adminToken). When admin flips the global portal to "maintenance",
// any in-flight or scripted submissions must also bounce, otherwise an
// attacker who edits the React client could bypass the lockout.
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

// Legacy: lists every player (no room filter). Kept for backward compat.
export const listPlayers = query({
  args: {},
  handler: async (ctx) => {
    const players = await ctx.db.query("players").collect();
    return players.sort((a, b) => a.createdAt - b.createdAt).map(toPublicPlayerRow);
  },
});

// Room-scoped list. Use this everywhere new — admin selects a room and we
// fetch only that room's submissions.
//
// Resolves the room by roomCode first, then queries players by roomId.
// This guards against orphan player rows whose roomCode still matches a
// previously-deleted room — they would otherwise leak into the new room
// when a custom slug is reused.
export const listPlayersByRoom = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    await requireVerifiedMemberWhenAuthenticated(ctx);
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (!room) return [];
    const rows = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    return rows.sort((a, b) => a.createdAt - b.createdAt).map(toPublicPlayerRow);
  },
});

// ---------------------------------------------------------------------------
// listEligibleSubstitutes
// ---------------------------------------------------------------------------
//
// Returns every player in the same room as `outgoingPlayerId` who is
// eligible to step in as their substitute. Eligibility:
//
//   - is_valid: true
//   - status NOT in {Batal, No-show}     (active-eligible)
//   - id !== outgoingPlayerId
//   - EITHER team_name is empty (true reserve)
//     OR team_name belongs to a team that has zero remaining
//        Upcoming bracket matches (= eliminated)
//
// Doing this server-side eliminates the prior client-side fetch
// dependency and ensures the dropdown reflects exactly what the
// `substitutePlayer` mutation will accept.
// ---------------------------------------------------------------------------
export const listEligibleSubstitutes = query({
  args: { outgoingPlayerId: v.id("players") },
  handler: async (ctx, { outgoingPlayerId }) => {
    const out = await ctx.db.get(outgoingPlayerId);
    if (!out) return [];
    const roomId = (out as { roomId?: any }).roomId;
    if (!roomId) return [];

    // All players in the same room.
    const all = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
      .collect();

    // Determine eliminated teams via the bracket. Best-effort:
    // if the bracket query fails or returns no matches, fall back
    // to "no teams eliminated" — only true reserves qualify.
    const eliminatedTeams = new Set<string>();
    const room = await ctx.db.get(roomId as never);
    const roomCode = (room as { roomCode?: string } | null)?.roomCode;
    if (roomCode) {
      const matches = await ctx.db
        .query("bracketMatches")
        .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
        .collect();
      const seen = new Set<string>();
      const upcoming = new Set<string>();
      for (const m of matches) {
        const mm = m as {
          status: string;
          teamAName?: string;
          teamBName?: string;
        };
        const a = (mm.teamAName ?? "").trim();
        const b = (mm.teamBName ?? "").trim();
        if (a) seen.add(a);
        if (b) seen.add(b);
        if (mm.status === "Upcoming") {
          if (a) upcoming.add(a);
          if (b) upcoming.add(b);
        }
      }
      for (const t of seen) {
        if (!upcoming.has(t)) eliminatedTeams.add(t);
      }
    }

    const EXCLUDED = new Set(["Batal", "No-show"]);
    const candidates = all.filter((p: any) => {
      if (p._id === outgoingPlayerId) return false;
      if (!p.isValid) return false;
      if (EXCLUDED.has(p.status)) return false;
      const tn = (p.teamName ?? "").trim();
      if (tn && !eliminatedTeams.has(tn)) return false;
      return true;
    });

    // Sort: empty-team_name reserves first (true Cadangan), then
    // by ex-team name, then by nickname for stable display.
    candidates.sort((a: any, b: any) => {
      const aTn = (a.teamName ?? "").trim();
      const bTn = (b.teamName ?? "").trim();
      if (!aTn && bTn) return -1;
      if (aTn && !bTn) return 1;
      if (aTn !== bTn) return aTn.localeCompare(bTn);
      return (a.nickname ?? "").localeCompare(b.nickname ?? "");
    });
    return candidates.map(toPublicPlayerRow);
  },
});

// Legacy global count.
export const getValidPlayerCount = query({
  args: {},
  handler: async (ctx) => {
    const valid = await ctx.db
      .query("players")
      .withIndex("by_isValid", (q) => q.eq("isValid", true))
      .collect();
    return valid.length;
  },
});

// Room-scoped valid count. Same orphan-safe lookup as listPlayersByRoom.
export const getValidPlayerCountByRoom = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    await requireVerifiedMemberWhenAuthenticated(ctx);
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (!room) return 0;
    const rows = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    return rows.filter((r) => r.isValid).length;
  },
});

export const adminSearchManualRoomPlayerCandidates = query({
  args: {
    adminToken: v.string(),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const limit = Math.min(Math.max(args.limit ?? 20, 1), 50);
    const search = String(args.search ?? "")
      .trim()
      .toLowerCase();
    if (search.length < 2) return { rows: [] };

    const rows: Array<{
      id: string;
      source: "profile" | "member_database";
      displayName: string;
      nickname: string;
      mlbbId: string | null;
      role: string | null;
      rank: string | null;
      rankStars: number;
      matchedProfileId?: string | null;
    }> = [];

    const profiles = await ctx.db.query("profiles").take(5000);
    for (const profile of profiles) {
      const displayNickname = profile.ingameNicknameDisplay ?? profile.ingameNickname;
      const publicDisplayName = resolvePublicDisplayName({
        approvedNickname: displayNickname,
        plpUsername: profile.plpUsername,
        displayName: profile.displayName,
        legacyDisplayName: profile.ingameNickname,
      });
      if (
        !candidateMatchesSearch(
          [profile.whatsappName, displayNickname, profile.ingameNickname, profile.mobileLegendId],
          search,
        )
      ) {
        continue;
      }
      rows.push({
        id: String(profile._id),
        source: "profile",
        displayName: publicDisplayName,
        nickname: publicDisplayName,
        mlbbId: profile.mobileLegendId,
        role: coercePlayerRole(profile.mainRole),
        rank: coercePlayerRank(profile.currentRank),
        rankStars:
          cleanRankStars(profile.currentRankStars, coercePlayerRank(profile.currentRank)) ?? 0,
        matchedProfileId: String(profile._id),
      });
      if (rows.length >= limit) break;
    }

    if (rows.length < limit) {
      const usableStatuses = ["unclaimed", "claimed"] as const;
      for (const status of usableStatuses) {
        const memberRows = await ctx.db
          .query("memberDatabaseRows")
          .withIndex("by_status", (q) => q.eq("status", status))
          .take(5000);
        for (const row of memberRows) {
          const searchText = String(row.normalizedSearchText ?? "").toLowerCase();
          if (search && !searchText.includes(search)) continue;
          const nickname = String(row.mlbbNickname ?? "").trim();
          const displayName = String(row.displayName ?? row.plpUsername ?? nickname).trim();
          if (!nickname && !displayName) continue;
          const publicDisplayName = resolvePublicDisplayName({
            approvedNickname: nickname,
            plpUsername: row.plpUsername,
            displayName,
          });
          rows.push({
            id: String(row._id),
            source: "member_database",
            displayName: publicDisplayName,
            nickname: publicDisplayName,
            mlbbId: row.mlbbId ?? null,
            role: coercePlayerRole(row.role),
            rank: coercePlayerRank(row.rank),
            rankStars: cleanRankStars(row.rankStars, coercePlayerRank(row.rank)) ?? 0,
            matchedProfileId: row.matchedProfileId ?? null,
          });
          if (rows.length >= limit) break;
        }
        if (rows.length >= limit) break;
      }
    }

    return { rows };
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

const PLAYER_FIELDS = {
  name: v.string(),
  nickname: v.string(),
  mainRole: v.string(),
  secondaryRole: v.string(),
  rank: v.string(),
  rankStars: v.optional(v.number()),
  status: v.string(),
  // Optional. Validated server-side via isValidMood — empty/undefined
  // accepted (form left blank), known controlled-vocab entries
  // accepted, anything else rejected.
  mood: v.optional(v.string()),
};

function normalize(s: string) {
  return s.trim().toLowerCase();
}

const TEXT_MAX = {
  name: 80,
  nickname: 32,
  mlbbId: 32,
  note: 240,
};

const PLAYER_ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner", "Flex"] as const;
const PLAYER_RANKS = [
  "Unranked / Classic Player",
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;
const MYTHIC_PLAYER_RANKS = new Set([
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
]);

const PROFILE_TO_PLAYER_ROLE: Record<string, string> = {
  EXP: "Explaner",
  Mid: "Midlaner",
  Jungle: "Jungler",
  Gold: "Goldlaner",
  Roam: "Roamer",
};

function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 31 || (code >= 127 && code <= 159)) return true;
  }
  return false;
}

function cleanManualText(
  input: string | undefined,
  label: string,
  max: number,
): string | undefined {
  const value = String(input ?? "").trim();
  if (!value) return undefined;
  if (hasControlCharacter(value)) {
    throw new ConvexError(`${label} mengandung karakter tidak valid.`);
  }
  if (value.length > max) {
    throw new ConvexError(`${label} terlalu panjang (max ${max} karakter).`);
  }
  return value;
}

function cleanRequiredManualText(input: string | undefined, label: string, max: number): string {
  const value = cleanManualText(input, label, max);
  if (!value) throw new ConvexError(`${label} wajib diisi.`);
  return value;
}

function coercePlayerRole(value: string | undefined): string {
  const mapped = PROFILE_TO_PLAYER_ROLE[String(value ?? "").trim()] ?? String(value ?? "").trim();
  return (PLAYER_ROLES as readonly string[]).includes(mapped) ? mapped : "Flex";
}

function coercePlayerRank(value: string | undefined): string {
  const rank = String(value ?? "").trim();
  return (PLAYER_RANKS as readonly string[]).includes(rank) ? rank : "Unranked / Classic Player";
}

function requireManualPlayerRole(value: string | undefined, label: string): string {
  const role = cleanRequiredManualText(value, label, TEXT_MAX.nickname);
  if (!(PLAYER_ROLES as readonly string[]).includes(role)) {
    throw new ConvexError(`${label} tidak valid.`);
  }
  return role;
}

function cleanOptionalManualPlayerRole(value: string | undefined, label: string): string {
  const role = cleanManualText(value, label, TEXT_MAX.nickname);
  if (!role) return "";
  if (!(PLAYER_ROLES as readonly string[]).includes(role)) {
    throw new ConvexError(`${label} tidak valid.`);
  }
  return role;
}

function requireManualPlayerRank(value: string | undefined): string {
  const rank = cleanRequiredManualText(value, "Rank", TEXT_MAX.nickname);
  if (!(PLAYER_RANKS as readonly string[]).includes(rank)) {
    throw new ConvexError("Rank tidak valid.");
  }
  return rank;
}

function cleanRankStars(value: number | undefined, rank: string): number | undefined {
  if (!MYTHIC_PLAYER_RANKS.has(rank)) return undefined;
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0 || value > 9999) {
    throw new ConvexError("Jumlah Bintang tidak valid.");
  }
  return value;
}

export function normalizeAdminManualPlayerInput(input: {
  displayName?: string;
  nickname?: string;
  mlbbId?: string;
  rank?: string;
  rankStars?: number;
  mainRole?: string;
  secondaryRole?: string;
}) {
  const name = cleanRequiredManualText(input.displayName, "Nama player", TEXT_MAX.name);
  const nickname = cleanRequiredManualText(input.nickname, "Nickname ML", TEXT_MAX.nickname);
  const mlbbId = cleanManualText(input.mlbbId, "MLBB ID", TEXT_MAX.mlbbId);
  const rank = requireManualPlayerRank(input.rank);
  const rankStars = cleanRankStars(input.rankStars, rank);
  const mainRole = requireManualPlayerRole(input.mainRole, "Role utama");
  const secondaryRole = cleanOptionalManualPlayerRole(input.secondaryRole, "Role cadangan");

  if (secondaryRole && secondaryRole === mainRole) {
    throw new ConvexError("Role cadangan tidak boleh sama dengan role utama.");
  }

  return {
    name,
    nickname,
    mlbbId,
    rank,
    rankStars,
    mainRole,
    secondaryRole,
  };
}

function candidateMatchesSearch(values: Array<string | undefined>, search: string): boolean {
  if (!search) return true;
  return values.some((value) =>
    String(value ?? "")
      .toLowerCase()
      .includes(search),
  );
}

function safeManualCandidateLabel(input: {
  name: string;
  nickname: string;
  source: string;
  mlbbId?: string;
}): string {
  const mlbb = input.mlbbId ? ` · MLBB ${input.mlbbId}` : "";
  return `${input.nickname} (${input.name}) · ${input.source}${mlbb}`;
}

// Find a same-nickname player.
//   - If `roomId` is provided, only checks within THAT room (orphan-safe:
//     never matches against players whose roomCode still equals the slug
//     but whose room no longer exists).
//   - Otherwise checks globally (used by the legacy submitPlayer path).
//
// Same nickname can re-enter in a different future room because a fresh
// room gets a fresh _id, so the by_roomId scope never overlaps.
async function findDup(
  ctx: { db: { query: (t: "players") => any } },
  nickname: string,
  roomId?: string,
) {
  const target = normalize(nickname);
  let rows: Array<{ nickname: string; _id: unknown }>;
  if (roomId) {
    rows = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
      .collect();
  } else {
    rows = await ctx.db.query("players").collect();
  }
  return rows.find((p) => normalize(p.nickname) === target);
}

export const addManualPlayerToRoom = mutation({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    source: v.union(v.literal("profile"), v.literal("member_database"), v.literal("admin_manual")),
    profileId: v.optional(v.id("profiles")),
    memberRowId: v.optional(v.id("memberDatabaseRows")),
    manual: v.optional(
      v.object({
        displayName: v.string(),
        nickname: v.string(),
        mlbbId: v.optional(v.string()),
        rank: v.optional(v.string()),
        rankStars: v.optional(v.number()),
        mainRole: v.optional(v.string()),
        secondaryRole: v.optional(v.string()),
      }),
    ),
    status: v.optional(v.union(v.literal("Ready"), v.literal("Tentative"), v.literal("Cadangan"))),
    roleOverride: v.optional(v.string()),
    note: v.optional(v.string()),
    allowQuotaOverride: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const room = await ctx.db.get(args.roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const note = cleanManualText(args.note, "Catatan", TEXT_MAX.note);
    const roleOverride = cleanManualText(args.roleOverride, "Role override", TEXT_MAX.nickname);
    const status = args.status ?? "Cadangan";
    const now = Date.now();

    let profileId: Id<"profiles"> | undefined;
    let memberRowId: Id<"memberDatabaseRows"> | undefined;
    let name = "";
    let nickname = "";
    let mlbbId: string | undefined;
    let mainRole = "Flex";
    let secondaryRole = "";
    let rank = "Unranked / Classic Player";
    let rankStars: number | undefined;
    let source = args.source;

    if (args.source === "profile") {
      if (!args.profileId) throw new ConvexError("Pilih profile dulu.");
      const profile = await ctx.db.get(args.profileId);
      if (!profile) throw new ConvexError("Profile tidak ditemukan.");
      profileId = args.profileId;
      nickname = resolvePublicDisplayName({
        approvedNickname: profile.ingameNicknameDisplay ?? profile.ingameNickname,
        plpUsername: profile.plpUsername,
        displayName: profile.displayName,
      });
      name = nickname;
      mlbbId = profile.mobileLegendId;
      mainRole = coercePlayerRole(roleOverride ?? profile.mainRole);
      rank = coercePlayerRank(profile.currentRank);
      rankStars = cleanRankStars(profile.currentRankStars, rank);
    } else if (args.source === "member_database") {
      if (!args.memberRowId) throw new ConvexError("Pilih member database dulu.");
      const row = await ctx.db.get(args.memberRowId);
      if (!row) throw new ConvexError("Member database tidak ditemukan.");
      if (row.status !== "claimed" && row.status !== "unclaimed") {
        throw new ConvexError("Member database ini tidak bisa ditambahkan.");
      }
      memberRowId = args.memberRowId;
      if (row.matchedProfileId) {
        profileId = row.matchedProfileId as Id<"profiles">;
      }
      const rowNickname = String(row.mlbbNickname ?? "").trim();
      const rowName = String(row.displayName ?? row.plpUsername ?? rowNickname).trim();
      name = rowName || rowNickname;
      nickname = rowNickname || rowName;
      mlbbId = cleanManualText(row.mlbbId, "MLBB ID", TEXT_MAX.mlbbId);
      mainRole = coercePlayerRole(roleOverride ?? row.role);
      rank = coercePlayerRank(row.rank);
      rankStars = cleanRankStars(row.rankStars, rank);
    } else {
      const normalized = normalizeAdminManualPlayerInput(args.manual ?? {});
      name = normalized.name;
      nickname = normalized.nickname;
      mlbbId = normalized.mlbbId;
      rank = normalized.rank;
      rankStars = normalized.rankStars;
      mainRole = normalized.mainRole;
      secondaryRole = normalized.secondaryRole;
      source = "admin_manual";
    }

    name = resolvePublicDisplayName({ displayName: name, legacyDisplayName: nickname });
    nickname = resolvePublicDisplayName({ approvedNickname: nickname, displayName: name });

    name = cleanRequiredManualText(name, "Nama player", TEXT_MAX.name);
    nickname = cleanRequiredManualText(nickname, "Nickname ML", TEXT_MAX.nickname);
    mlbbId = cleanManualText(mlbbId, "MLBB ID", TEXT_MAX.mlbbId);
    mainRole = coercePlayerRole(mainRole);
    rankStars = cleanRankStars(rankStars, rank);

    const roomPlayers = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const validCount = roomPlayers.filter((player) => player.isValid).length;
    const decision = evaluateManualRoomPlayerAdd({
      candidate: {
        profileId: profileId ? String(profileId) : undefined,
        memberRowId: memberRowId ? String(memberRowId) : undefined,
        mlbbId,
        nickname,
      },
      existingPlayers: roomPlayers.map((player) => ({
        profileId: player.profileId ? String(player.profileId) : undefined,
        memberRowId: player.memberRowId ? String(player.memberRowId) : undefined,
        mlbbId: player.mlbbId,
        nickname: player.nickname,
      })),
      validCount,
      maxPlayers: room.maxPlayers,
      allowQuotaOverride: args.allowQuotaOverride === true,
    });
    if (decision.state === "duplicate" || decision.state === "quota_full") {
      throw new ConvexError(decision.reason);
    }

    const playerId = await ctx.db.insert("players", {
      name,
      nickname,
      mainRole,
      secondaryRole,
      rank,
      rankStars,
      status,
      isValid: true,
      roomId: room._id,
      roomCode: room.roomCode,
      createdAt: now,
      updatedAt: now,
      profileId,
      memberRowId,
      clerkUserId:
        args.source === "profile" && profileId
          ? (await ctx.db.get(profileId))?.clerkUserId
          : undefined,
      mlbbId,
      manualEntrySource: source,
      manualNote: note,
    });

    await ctx.db.insert("auditLogs", {
      roomId: room._id,
      action: "room_manual_player_added",
      actorLabel: session.label ?? "Admin",
      targetType: "player",
      targetId: String(playerId),
      targetLabel: safeManualCandidateLabel({ name, nickname, source, mlbbId }),
      before: undefined,
      after: decision.state === "override_allowed" ? decision.reason : undefined,
      createdAt: now,
    });

    return { playerId };
  },
});

// Legacy endpoint name retained temporarily for installed clients that still
// call the pre-room contract. Missing room context is a no-write upgrade
// signal, never a fallback to the former roomless registration behavior.
export const submitPlayer = mutation({
  args: { roomCode: v.optional(v.string()), ...PLAYER_FIELDS },
  handler: async (ctx, args) => {
    if (!args.roomCode?.trim()) {
      registrationError(
        "CLIENT_UPDATE_REQUIRED",
        "Versi app lu perlu diperbarui dulu sebelum daftar room. Tutup dan buka ulang app, Pak.",
      );
    }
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
  },
});

// Room-scoped public submit. The canonical assertion owns persisted room
// status, deadline, capacity, and duplicate checks before the first write.
export const submitPlayerToRoom = mutation({
  args: {
    roomCode: v.string(),
    ...PLAYER_FIELDS,
  },
  handler: async (ctx, args) => {
    await rejectIfPortalMaintenance(ctx);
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
  },
});

export const updatePlayer = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("players"),
    patch: v.object({
      name: v.optional(v.string()),
      nickname: v.optional(v.string()),
      mainRole: v.optional(v.string()),
      secondaryRole: v.optional(v.string()),
      rank: v.optional(v.string()),
      status: v.optional(v.string()),
      isValid: v.optional(v.boolean()),
      mood: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { adminToken, id, patch }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const existing = await ctx.db.get(id);
    if (!existing) throw new ConvexError("Player tidak ditemukan.");
    if (patch.mood !== undefined && !isValidMood(patch.mood)) {
      throw new ConvexError("Mood tidak valid.");
    }

    const next: Record<string, unknown> = { ...patch, updatedAt: Date.now() };

    if (patch.name !== undefined || patch.nickname !== undefined) {
      const submittedName = (patch.name ?? existing.name).trim();
      const submittedNickname = (patch.nickname ?? existing.nickname).trim();
      if (!submittedName) throw new ConvexError("Nama tidak boleh kosong.");
      if (!submittedNickname) throw new ConvexError("Nickname tidak boleh kosong.");
      const nickname = resolvePublicDisplayName({
        approvedNickname: submittedNickname,
        plpUsername: existing.nickname,
        displayName: submittedName,
        legacyDisplayName: existing.name,
      });
      const name = resolvePublicDisplayName({
        displayName: submittedName,
        legacyDisplayName: nickname,
      });
      next.name = name;
      next.nickname = nickname;

      if (patch.nickname !== undefined) {
        // Dup check scoped to the player's own room (by roomId, not roomCode,
        // so orphan players from a deleted room can't cause false matches).
        const dup = await findDup(ctx, nickname, (existing as { roomId?: string }).roomId);
        if (dup && (dup as { _id: unknown })._id !== id) {
          throw new ConvexError("Nickname ini sudah dipakai player lain.");
        }
      }
    }

    // Active-team capacity guard.
    //
    // When admin restores a Batal/No-show player back to an active-
    // eligible status (Ready / Tentative / Cadangan), check whether
    // their existing teamName already has 5 active players. If so,
    // reject with a clear message — a Cadangan likely already filled
    // their slot via promotePlayerToTeam.
    //
    // See `convex/active-team-guard.ts` (12 specs).
    if (patch.status !== undefined) {
      const fromStatus = (existing as { status?: string }).status ?? "";
      const toStatus = patch.status.trim();
      const teamName = ((existing as { teamName?: string }).teamName ?? "").trim();
      const fromExcluded = ACTIVE_TEAM_EXCLUDED_STATUSES.has(fromStatus);
      const toExcluded = ACTIVE_TEAM_EXCLUDED_STATUSES.has(toStatus);
      if (teamName && fromExcluded && !toExcluded) {
        // Count active-eligible OTHER players on this team in the
        // same room. Skip the guard for legacy players without a
        // roomId (room-less rows pre-date the rooms feature).
        const roomId = (existing as { roomId?: string }).roomId;
        if (roomId) {
          const teammates = await ctx.db
            .query("players")
            .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
            .collect();
          const teamActiveCount = teammates.filter((m) => {
            const mm = m as {
              _id: unknown;
              teamName?: string;
              status?: string;
              isValid?: boolean;
            };
            if (mm._id === id) return false;
            if (mm.isValid === false) return false;
            if ((mm.teamName ?? "").trim() !== teamName) return false;
            if (ACTIVE_TEAM_EXCLUDED_STATUSES.has(mm.status ?? "")) return false;
            return true;
          }).length;
          const check = canRestoreToActive({
            fromStatus,
            toStatus,
            teamName,
            teamActiveCount,
          });
          if (!check.allowed) throw new ConvexError(check.reason);
        }
      }
    }

    await ctx.db.patch(id, next);
    return null;
  },
});

export const deletePlayer = mutation({
  args: { adminToken: v.string(), id: v.id("players") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    await ctx.db.delete(id);
    return null;
  },
});

/**
 * Promote a Cadangan / Batal-restored player into a team that has an
 * open slot. Used by admin's "Promote cadangan" flow when an active
 * player is marked Batal/No-show after Split Team has run.
 *
 * Effects (atomic per player):
 *   - status      → "Ready"
 *   - teamName    → <target team>
 *   - assignedRole → caller-derived role (or kept blank → fallback)
 *   - updatedAt   → now
 *
 * Validates:
 *   - player exists and belongs to the given room
 *   - teamName is non-empty
 *
 * Does NOT enforce a 5-player cap server-side — that invariant is
 * the caller's responsibility (admin UI checks team size before
 * showing the promote action). Render-time clampActiveRoster is the
 * fallback safety net.
 */
export const promotePlayerToTeam = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    playerId: v.id("players"),
    teamName: v.string(),
    assignedRole: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, roomCode, playerId, teamName, assignedRole }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const player = await ctx.db.get(playerId);
    if (!player) throw new ConvexError("Player tidak ditemukan.");
    const p = player as { roomId?: string };
    if (p.roomId !== room._id) {
      throw new ConvexError("Player bukan dari room ini.");
    }

    const team = teamName.trim();
    if (!team) throw new ConvexError("Nama team tidak boleh kosong.");

    // Capacity guard — count active-eligible OTHER players already on
    // this target team. Reject when the team is full so the data
    // layer never holds a 6-player team. Mirrors the restore-side
    // guard in updatePlayer; same shared helper. See
    // `convex/active_team_guard.ts` (18 specs).
    const teammates = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect();
    const teamActiveCount = teammates.filter((m) => {
      const mm = m as {
        _id: unknown;
        teamName?: string;
        status?: string;
        isValid?: boolean;
      };
      if (mm._id === playerId) return false; // exclude self
      if (mm.isValid === false) return false;
      if ((mm.teamName ?? "").trim() !== team) return false;
      if (ACTIVE_TEAM_EXCLUDED_STATUSES.has(mm.status ?? "")) return false;
      return true;
    }).length;
    const check = canPromoteToTeam({
      teamName: team,
      teamActiveCount,
    });
    if (!check.allowed) throw new ConvexError(check.reason);

    const now = Date.now();
    const patch: {
      status: string;
      teamName: string;
      updatedAt: number;
      assignedRole?: string;
    } = { status: "Ready", teamName: team, updatedAt: now };
    const role = assignedRole?.trim();
    if (role) patch.assignedRole = role;
    await ctx.db.patch(playerId, patch);
    return null;
  },
});

export const markPlayerValid = mutation({
  args: { adminToken: v.string(), id: v.id("players"), isValid: v.boolean() },
  handler: async (ctx, { adminToken, id, isValid }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    await ctx.db.patch(id, { isValid, updatedAt: Date.now() });
    return null;
  },
});

/**
 * Admin Ganti Pemain (substitute) flow — replaces an active team
 * player with a reserve in one transactional patch. Preserves:
 *   - team_name (incoming inherits outgoing's team)
 *   - assigned_role (incoming inherits outgoing's role)
 *   - bracket structure (no match rows touched)
 *
 * Outgoing player's team_name + assigned_role are CLEARED so the
 * data is clean (Room Health's `excluded-with-team` warning won't
 * fire) and the substitution is unambiguous.
 *
 * Validation lives in `canSubstitutePlayer` (12 specs). Server-side
 * computes `outgoingTeamHasUpcomingMatch` by querying bracketMatches.
 */
export const substitutePlayer = mutation({
  args: {
    adminToken: v.string(),
    outgoingPlayerId: v.id("players"),
    incomingPlayerId: v.id("players"),
    outgoingStatus: v.string(), // "Batal" | "No-show"
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const outgoing = await ctx.db.get(args.outgoingPlayerId);
    const incoming = await ctx.db.get(args.incomingPlayerId);
    if (!outgoing) throw new ConvexError("Pemain lama tidak ditemukan.");
    if (!incoming) throw new ConvexError("Pemain pengganti tidak ditemukan.");

    const out = outgoing as {
      _id: unknown;
      isValid: boolean;
      teamName?: string;
      status: string;
      roomId?: string;
      assignedRole?: string;
    };
    const inc = incoming as {
      _id: unknown;
      isValid: boolean;
      teamName?: string;
      status: string;
      roomId?: string;
    };

    // Compute whether the outgoing's team has any Upcoming match
    // remaining + whether incoming's team is eliminated. Both are
    // derived from one bracketMatches query.
    let outgoingTeamHasUpcomingMatch = false;
    let incomingTeamEliminated = false;
    if (out.roomId && out.teamName) {
      // Look up the room by id (we have roomId on the player).
      const room = await ctx.db.get(out.roomId as never);
      const roomCode = (room as { roomCode?: string } | null)?.roomCode;
      if (roomCode) {
        const matches = await ctx.db
          .query("bracketMatches")
          .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
          .collect();
        outgoingTeamHasUpcomingMatch = matches.some((m) => {
          const mm = m as {
            status: string;
            teamAName?: string;
            teamBName?: string;
          };
          if (mm.status !== "Upcoming") return false;
          return mm.teamAName === out.teamName || mm.teamBName === out.teamName;
        });

        // Compute incomingTeamEliminated: incoming has a team_name AND
        // that team has zero Upcoming matches (= already done / lost).
        if (inc.teamName && inc.teamName.trim()) {
          const incTeam = inc.teamName.trim();
          const hasUpcoming = matches.some((m) => {
            const mm = m as {
              status: string;
              teamAName?: string;
              teamBName?: string;
            };
            if (mm.status !== "Upcoming") return false;
            return mm.teamAName === incTeam || mm.teamBName === incTeam;
          });
          incomingTeamEliminated = !hasUpcoming;
        }
      }
    } else if (!out.teamName) {
      // No team yet (e.g. pre-bracket admin actions): allow.
      outgoingTeamHasUpcomingMatch = true;
    }

    const check = canSubstitutePlayer({
      outgoing: {
        isValid: out.isValid,
        teamName: out.teamName,
        status: out.status,
        roomId: out.roomId as string | undefined,
      },
      incoming: {
        isValid: inc.isValid,
        teamName: inc.teamName,
        status: inc.status,
        roomId: inc.roomId as string | undefined,
      },
      outgoingStatus: args.outgoingStatus,
      outgoingTeamHasUpcomingMatch,
      incomingTeamEliminated,
    });
    if (!check.allowed) {
      throw new ConvexError(check.reason);
    }

    const now = Date.now();
    const targetTeamName = out.teamName as string;
    const inheritedRole = out.assignedRole;

    // Patch outgoing — flip status, clear team data so the substitution
    // is unambiguous (no Room Health "excluded-with-team" warning).
    await ctx.db.patch(args.outgoingPlayerId, {
      status: args.outgoingStatus,
      teamName: undefined,
      assignedRole: undefined,
      updatedAt: now,
    });

    // Patch incoming — Ready + inherit team + role.
    const incomingPatch: {
      status: string;
      teamName: string;
      updatedAt: number;
      assignedRole?: string;
    } = {
      status: "Ready",
      teamName: targetTeamName,
      updatedAt: now,
    };
    if (inheritedRole && inheritedRole.trim()) {
      incomingPatch.assignedRole = inheritedRole;
    }
    await ctx.db.patch(args.incomingPlayerId, incomingPatch);

    return null;
  },
});

/**
 * Persist branded-team assignments for an entire room. Called from the
 * admin dashboard's Split Team button. Additive only — leaves player rows
 * that aren't in the assignments list (e.g. unassigned reserves) untouched.
 *
 * Validates:
 *   - the room exists
 *   - each player belongs to that room (silent skip if not — never throws
 *     mid-batch so a stale player id can't fail the whole operation)
 */
export const assignTeamsToPlayers = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    assignments: v.array(
      v.object({
        playerId: v.id("players"),
        teamName: v.string(),
        // Optional final role assigned by Split Team. When absent we
        // leave whatever was previously stored (or undefined for
        // first-time assignments) — the display layer falls back to
        // main_role.
        assignedRole: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, { adminToken, roomCode, assignments }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    // Phase 7 — roster lock guard. Reject split if bracket has
    // already started or is finished. Pure helper consults a
    // discriminated-union state machine (`roster-lock-state.ts`)
    // shared with the admin UI so we can never disagree.
    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .first();
    const lockState = deriveRosterLockState({
      roomStatus: room.status,
      bracketStatus: bracket?.status ?? null,
    });
    const rejection = checkRosterOperation(lockState, "split");
    if (rejection) throw new ConvexError(rejection);

    const now = Date.now();
    let assigned = 0;
    for (const a of assignments) {
      const p = await ctx.db.get(a.playerId);
      if (!p) continue;
      const player = p as { roomId?: string };
      if (player.roomId !== room._id) continue;
      const teamName = a.teamName.trim();
      if (!teamName) continue;
      const patch: {
        teamName: string;
        updatedAt: number;
        assignedRole?: string;
      } = { teamName, updatedAt: now };
      const role = a.assignedRole?.trim();
      if (role) patch.assignedRole = role;
      await ctx.db.patch(a.playerId, patch);
      assigned += 1;
    }
    return { assigned };
  },
});

/**
 * Clear team assignments for every player in a room. Used by Reset Teams
 * so a re-split doesn't leave stale teamName values on players that are
 * no longer in any team. Same room-scope safety as assignTeamsToPlayers.
 */
export const clearTeamAssignmentsForRoom = mutation({
  args: { adminToken: v.string(), roomCode: v.string() },
  handler: async (ctx, { adminToken, roomCode }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    // Phase 7 — roster lock guard. Reject reset if bracket is
    // active/finished or room is archived.
    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .first();
    const lockState = deriveRosterLockState({
      roomStatus: room.status,
      bracketStatus: bracket?.status ?? null,
    });
    const rejection = checkRosterOperation(lockState, "reset");
    if (rejection) throw new ConvexError(rejection);

    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const now = Date.now();
    let cleared = 0;
    for (const p of players) {
      const player = p as { teamName?: string; assignedRole?: string };
      if (player.teamName || player.assignedRole) {
        await ctx.db.patch(p._id, {
          teamName: undefined,
          assignedRole: undefined,
          updatedAt: now,
        });
        cleared += 1;
      }
    }
    return { cleared };
  },
});

/**
 * Admin Pindah Team — manually move a player to a different team
 * without regenerating the bracket.
 *
 * - Validates via canMovePlayer (9 specs in move_player_guard.test.ts).
 * - Server-side computes target team's active count and finished-
 *   match flag so the validator can run.
 * - On success: patches player.teamName and (optionally)
 *   assignedRole. status stays as-is.
 *
 * Bracket rows are NEVER touched.
 */
export const movePlayerToTeam = mutation({
  args: {
    adminToken: v.string(),
    playerId: v.id("players"),
    targetTeamName: v.string(),
    assignedRole: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, playerId, targetTeamName, assignedRole }) => {
    await requireAdmin(ctx, adminToken);
    const player = await ctx.db.get(playerId);
    if (!player) throw new ConvexError("Player tidak ditemukan.");
    const p = player as {
      _id: unknown;
      isValid: boolean;
      teamName?: string;
      status: string;
      roomId?: string;
    };
    if (!p.roomId) {
      throw new ConvexError("Player tidak punya room.");
    }
    const room = await ctx.db.get(p.roomId as never);
    const roomCode = (room as { roomCode?: string } | null)?.roomCode;
    if (!roomCode) {
      throw new ConvexError("Room tidak ditemukan.");
    }
    const target = targetTeamName.trim();

    // Compute target team active count (excludes the moving player).
    const teammates = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", p.roomId))
      .collect();
    const targetTeamActiveCount = teammates.filter((m) => {
      const mm = m as {
        _id: unknown;
        teamName?: string;
        status?: string;
        isValid?: boolean;
      };
      if (mm._id === playerId) return false;
      if (mm.isValid === false) return false;
      if ((mm.teamName ?? "").trim() !== target) return false;
      if (ACTIVE_TEAM_EXCLUDED_STATUSES.has(mm.status ?? "")) return false;
      return true;
    }).length;

    // Compute "does target team have a Finished match?"
    const matches = await ctx.db
      .query("bracketMatches")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .collect();
    const targetTeamHasFinishedMatch = matches.some((m) => {
      const mm = m as {
        status: string;
        teamAName?: string;
        teamBName?: string;
      };
      if (mm.status !== "Finished") return false;
      return mm.teamAName === target || mm.teamBName === target;
    });

    const check = canMovePlayer({
      player: {
        isValid: p.isValid,
        teamName: p.teamName,
        status: p.status,
      },
      targetTeamName: target,
      targetTeamActiveCount,
      targetTeamHasFinishedMatch,
    });
    if (!check.allowed) {
      throw new ConvexError(check.reason);
    }

    const now = Date.now();
    const patch: {
      teamName: string;
      updatedAt: number;
      assignedRole?: string;
    } = { teamName: target, updatedAt: now };
    const role = assignedRole?.trim();
    if (role) patch.assignedRole = role;
    await ctx.db.patch(playerId, patch);
    return null;
  },
});

export const assignRoomPlayerToTeamSlot = mutation({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    playerId: v.id("players"),
    teamName: v.string(),
    assignedRole: v.string(),
    knownTeamNames: v.optional(v.array(v.string())),
  },
  handler: async (
    ctx,
    { adminToken, roomId, playerId, teamName, assignedRole, knownTeamNames },
  ) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db.get(roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const player = await ctx.db.get(playerId);
    if (!player) throw new ConvexError("Player tidak ditemukan.");
    const p = player as {
      roomId?: unknown;
      isValid: boolean;
      status?: string;
      teamName?: string;
      assignedRole?: string;
      nickname?: string;
    };
    if (p.roomId !== roomId) {
      throw new ConvexError("Player tidak ada di roster room ini.");
    }

    const targetTeamName = teamName.trim();
    const targetRole = assignedRole.trim();
    const roomPlayers = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();
    const targetTeamExists = targetTeamExistsForSlotAssignment({
      targetTeamName,
      playerTeamNames: roomPlayers.map((row) => (row.teamName ?? "").trim()),
      knownTeamNames,
    });
    const occupiedByOtherPlayer = roomPlayers.some((row) => {
      const other = row as {
        _id: unknown;
        teamName?: string;
        assignedRole?: string;
        isValid?: boolean;
      };
      if (other._id === playerId) return false;
      if (other.isValid === false) return false;
      return (
        (other.teamName ?? "").trim() === targetTeamName &&
        (other.assignedRole ?? "").trim() === targetRole
      );
    });

    const check = canAssignRoomPlayerToTeamSlot({
      player: {
        isValid: p.isValid,
        status: p.status,
        teamName: p.teamName,
        assignedRole: p.assignedRole,
      },
      targetTeamName,
      targetRole,
      targetTeamExists,
      occupiedByOtherPlayer,
    });
    if (!check.allowed) throw new ConvexError(check.reason);
    if (!isCoreTeamSlotRole(targetRole)) {
      throw new ConvexError("Role slot tidak valid.");
    }

    const now = Date.now();
    await ctx.db.patch(playerId, {
      teamName: targetTeamName,
      assignedRole: targetRole,
      updatedAt: now,
    });
    await ctx.db.insert("auditLogs", {
      roomId,
      action: "room_player.slot_assigned",
      actorLabel: "Admin",
      targetType: "player",
      targetId: String(playerId),
      targetLabel: `${p.nickname ?? "Player"} → ${targetTeamName} (${targetRole})`,
      after: `${targetTeamName}:${targetRole}`,
      createdAt: now,
    });
    return { assigned: true };
  },
});

export const moveRoomPlayerToReserve = mutation({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    playerId: v.id("players"),
  },
  handler: async (ctx, { adminToken, roomId, playerId }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db.get(roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const player = await ctx.db.get(playerId);
    if (!player) throw new ConvexError("Player tidak ditemukan.");
    const p = player as {
      roomId?: unknown;
      isValid: boolean;
      teamName?: string;
      assignedRole?: string;
      nickname?: string;
    };
    if (p.roomId !== roomId) {
      throw new ConvexError("Player tidak ada di roster room ini.");
    }

    const check = canMoveRoomPlayerToReserve({
      player: {
        isValid: p.isValid,
        teamName: p.teamName,
        assignedRole: p.assignedRole,
      },
    });
    if (!check.allowed) throw new ConvexError(check.reason);

    const now = Date.now();
    await ctx.db.patch(playerId, {
      status: "Cadangan",
      teamName: undefined,
      assignedRole: undefined,
      updatedAt: now,
    });
    await ctx.db.insert("auditLogs", {
      roomId,
      action: "room_player.moved_to_reserve",
      actorLabel: "Admin",
      targetType: "player",
      targetId: String(playerId),
      targetLabel: p.nickname ?? "Player",
      before: `${p.teamName ?? ""}:${p.assignedRole ?? ""}`,
      after: "Cadangan",
      createdAt: now,
    });
    return { moved: true };
  },
});

// ---------------------------------------------------------------------------
// Team registration (Phase 7.2)
//
// A captain registers a whole squad in one atomic submission. Creates one
// `players` row per member, all sharing `registeredTeamName`. Mains are
// status "Ready"; reserves reuse the existing "Cadangan" status (NO second
// reserve system). Convex mutations are transactional: any validation throw
// rolls back every insert, so a rejected team never half-writes.
// ---------------------------------------------------------------------------

const TEAM_MEMBER = {
  name: v.string(),
  nickname: v.string(),
  mainRole: v.string(),
  secondaryRole: v.optional(v.string()),
  rank: v.string(),
  rankStars: v.optional(v.number()),
};

type NormalizedTeamMember = {
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole: string;
  rank: string;
  rankStars: number | undefined;
};

export const submitTeamToRoom = mutation({
  args: {
    roomCode: v.string(),
    teamName: v.string(),
    mains: v.array(v.object({ ...TEAM_MEMBER, isCaptain: v.boolean() })),
    reserves: v.array(v.object(TEAM_MEMBER)),
  },
  handler: async (ctx, args) => {
    await rejectIfPortalMaintenance(ctx);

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
  },
});

// Admin: dissolve a registered team (deletes its player rows). Used by the
// "Bubarkan" action on a Team Card. Logged as team.removed.
export const removeTeamFromRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    teamName: v.string(),
    actorLabel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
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
    const members = rows.filter(
      (p) => (p.registeredTeamName ?? "").trim().toLowerCase() === target,
    );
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
  },
});

// Admin: change a registered team's branded identity. Renames
// registeredTeamName on all of the team's rows. The new identity must not
// already be claimed in the room; the previous identity is freed automatically.
export const renameRegisteredTeam = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    fromName: v.string(),
    toName: v.string(),
    actorLabel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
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
  },
});
