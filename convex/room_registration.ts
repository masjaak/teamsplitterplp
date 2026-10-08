// Canonical room-registration invariants.
//
// This module intentionally knows only about persisted rooms and players. It
// is shared by every mutation that creates a public/member room participant;
// callers validate their own form/profile payload before calling it.

import { ConvexError } from "convex/values";
import { getRoomEffectiveStatus } from "./roomTime";
import { effectiveTeamJoinEnabled, TEAM_JOIN_DISABLED_MESSAGE } from "./roomJoinPolicy";

export type RegistrationErrorCode =
  | "ROOM_NOT_FOUND"
  | "REGISTRATION_CLOSED"
  | "REGISTRATION_EXPIRED"
  | "ROOM_FULL"
  | "DUPLICATE_REGISTRATION"
  | "INVALID_REGISTRATION_STATE"
  | "TOURNAMENT_PARTY_NOT_ALLOWED"
  | "TEAM_JOIN_DISABLED"
  | "CLIENT_UPDATE_REQUIRED";

export type RegistrationError = {
  code: RegistrationErrorCode;
  message: string;
};

export function registrationError(code: RegistrationErrorCode, message: string): never {
  throw new ConvexError({ code, message } satisfies RegistrationError);
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function isValidLegacyTime(value: unknown): boolean {
  const match = /^(\d{1,2})[.:](\d{2})(?:\s*(?:WIB|WITA|WIT))?$/i.exec(String(value ?? "").trim());
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return (
    Number.isInteger(hours) &&
    hours >= 0 &&
    hours <= 23 &&
    Number.isInteger(minutes) &&
    minutes >= 0 &&
    minutes <= 59
  );
}

type RegistrationDb = {
  get: (id: any) => Promise<any>;
  query: (table: "rooms" | "players") => any;
};

export type RoomRegistrationIntent = {
  /** Exactly one trusted room locator is required. */
  roomCode?: string;
  roomId?: string;
  /** Number of active player rows represented after this mutation. */
  requestedSlots: number;
  /** Candidate ML nicknames, used for per-room duplicate protection. */
  nicknames?: string[];
  /** Authenticated-member identity, when the caller has one. */
  clerkUserId?: string;
  /** Exact owned row being replaced; never inferred from nickname. */
  existingPlayerId?: string;
  /** Authenticated profile identity, used to reject another party's active claim. */
  profileId?: string;
  /** Registered squad identity, when the caller is a team submission. */
  teamName?: string;
  /** "party" when the caller is joining with teammates. Solo callers may
   *  omit it. The server compares this against the room's effective
   *  team-join setting; a party intent on a Solo-Only room is rejected. */
  joinMode?: "solo" | "party";
};

type OwnedRegistration = {
  isValid?: boolean;
  participationMode?: string;
  teamName?: string;
};

export type OwnedRegistrationState =
  | "missing"
  | "active_solo"
  | "active_party"
  | "cancelled_solo"
  | "cancelled_party"
  | "locked";

export function resolveOwnedRegistrationTransition(
  existing: OwnedRegistration | null,
  targetMode: "solo" | "party",
) {
  if (existing?.teamName?.trim()) {
    return {
      allowed: false as const,
      previousState: "locked" as const,
      code: "REGISTRATION_LOCKED" as const,
    };
  }

  const active = existing ? existing.isValid !== false : false;
  const previousState: OwnedRegistrationState = existing
    ? `${active ? "active" : "cancelled"}_${existing.participationMode === "party" ? "party" : "solo"}`
    : "missing";
  return {
    allowed: true as const,
    previousState,
    resultingState: `active_${targetMode}` as "active_solo" | "active_party",
    mutationMode: existing ? ("update" as const) : ("insert" as const),
    action: existing
      ? active
        ? ("updated" as const)
        : ("reactivated" as const)
      : ("created" as const),
    capacityDelta: existing && active ? 0 : 1,
    requiresPartyValidation: targetMode === "party",
  };
}

/**
 * Loads a room from persisted data and asserts every condition required to
 * add participants. The occupancy read and caller's writes occur in the same
 * Convex mutation transaction, so competing final-slot submissions cannot
 * both succeed.
 */
export async function assertRoomRegistrationAllowed(
  ctx: { db: RegistrationDb },
  intent: RoomRegistrationIntent,
) {
  if (!Number.isInteger(intent.requestedSlots) || intent.requestedSlots <= 0) {
    registrationError("INVALID_REGISTRATION_STATE", "Jumlah slot pendaftaran tidak valid.");
  }

  let room: any = null;
  if (intent.roomId) {
    room = await ctx.db.get(intent.roomId);
  } else if (intent.roomCode?.trim()) {
    room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", intent.roomCode!.trim()))
      .unique();
  }
  if (!room) registrationError("ROOM_NOT_FOUND", "Room mabar tidak ditemukan.");

  // The room mutation only writes these four states. Fail closed for malformed
  // or future values instead of accidentally treating them as Open.
  if (room.status !== "Open") {
    if (room.status === "Closed") {
      registrationError(
        "REGISTRATION_CLOSED",
        room.closedMessage?.trim() || "Form mabar sudah ditutup.",
      );
    }
    registrationError("REGISTRATION_CLOSED", "Pendaftaran untuk room ini tidak tersedia.");
  }
  if (!Number.isInteger(room.maxPlayers) || room.maxPlayers < 5) {
    registrationError("INVALID_REGISTRATION_STATE", "Konfigurasi kapasitas room tidak valid.");
  }

  // A supplied ISO deadline must parse. Legacy rooms without this optional
  // field retain the existing roomTime fallback to registrationDeadline.
  if (
    room.registrationDeadlineAt !== undefined &&
    (!room.registrationDeadlineAt.trim() ||
      Number.isNaN(new Date(room.registrationDeadlineAt).getTime()))
  ) {
    registrationError("INVALID_REGISTRATION_STATE", "Jadwal pendaftaran room tidak valid.");
  }
  if (room.registrationDeadlineAt === undefined && !isValidLegacyTime(room.registrationDeadline)) {
    registrationError("INVALID_REGISTRATION_STATE", "Jadwal pendaftaran room tidak valid.");
  }
  if (
    room.matchAt !== undefined &&
    (!room.matchAt.trim() || Number.isNaN(new Date(room.matchAt).getTime()))
  ) {
    registrationError("INVALID_REGISTRATION_STATE", "Jadwal pertandingan room tidak valid.");
  }

  const players = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
    .collect();
  const existingPlayer = intent.existingPlayerId
    ? players.find((player: any) => String(player._id) === String(intent.existingPlayerId))
    : null;
  if (
    intent.existingPlayerId &&
    (!existingPlayer || !intent.clerkUserId || existingPlayer.clerkUserId !== intent.clerkUserId)
  ) {
    registrationError("INVALID_REGISTRATION_STATE", "Kepemilikan pendaftaran tidak valid.");
  }

  const currentOccupancy = players.filter((player: any) => player.isValid === true).length;
  const replacedActiveSlots = existingPlayer?.isValid === true ? 1 : 0;
  const resultingOccupancy = currentOccupancy - replacedActiveSlots + intent.requestedSlots;
  const effective = getRoomEffectiveStatus(room, currentOccupancy, new Date());
  if (effective.reason === "deadline_passed") {
    registrationError("REGISTRATION_EXPIRED", effective.message);
  }
  if (effective.reason === "match_started") {
    registrationError("REGISTRATION_CLOSED", effective.message);
  }
  if (effective.reason !== "open" && effective.reason !== "quota_full") {
    registrationError(
      "REGISTRATION_CLOSED",
      effective.message || "Pendaftaran room tidak tersedia.",
    );
  }
  if (resultingOccupancy > room.maxPlayers) {
    registrationError("ROOM_FULL", "Slot mabar sudah penuh.");
  }

  // Team-join setting is server-owned and read from the persisted room in
  // this same transaction. A party intent on a Solo-Only room is rejected
  // even if the client UI was built from a stale ON snapshot.
  const teamJoinRequested = intent.joinMode === "party" || Boolean((intent.teamName ?? "").trim());
  if (teamJoinRequested && !effectiveTeamJoinEnabled(room)) {
    registrationError("TEAM_JOIN_DISABLED", TEAM_JOIN_DISABLED_MESSAGE);
  }

  const nicknameSet = new Set<string>();
  for (const nickname of intent.nicknames ?? []) {
    const value = normalize(nickname);
    if (!value || nicknameSet.has(value)) {
      registrationError("DUPLICATE_REGISTRATION", "Nickname pemain ganda di dalam pendaftaran.");
    }
    nicknameSet.add(value);
  }
  const teamName = intent.teamName ? normalize(intent.teamName) : "";
  for (const player of players) {
    if (existingPlayer && String(player._id) === String(existingPlayer._id)) continue;
    if (nicknameSet.has(normalize(player.nickname))) {
      registrationError("DUPLICATE_REGISTRATION", "Nickname ini sudah terdaftar di room ini.");
    }
    if (intent.clerkUserId && player.clerkUserId === intent.clerkUserId) {
      registrationError("DUPLICATE_REGISTRATION", "Member ini sudah terdaftar di room ini.");
    }
    if (
      intent.profileId &&
      player.isValid === true &&
      String(player.profileId ?? "") === String(intent.profileId)
    ) {
      registrationError("DUPLICATE_REGISTRATION", "Member ini sudah terdaftar di room ini.");
    }
    if (teamName && normalize(player.registeredTeamName ?? "") === teamName) {
      registrationError("DUPLICATE_REGISTRATION", "Nama tim sudah dipakai di room ini.");
    }
    if (
      intent.profileId &&
      player.isValid === true &&
      (player.preferredTeammateProfileIds ?? []).some(
        (profileId: unknown) => String(profileId) === String(intent.profileId),
      )
    ) {
      registrationError(
        "DUPLICATE_REGISTRATION",
        "Member ini sudah terikat pada pendaftaran party lain.",
      );
    }
  }

  return {
    room,
    players,
    currentOccupancy,
    resultingOccupancy,
    capacityDelta: intent.requestedSlots - replacedActiveSlots,
    requestedSlots: intent.requestedSlots,
    remainingSlots: room.maxPlayers - resultingOccupancy,
  };
}
