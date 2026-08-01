// Canonical per-room team-join policy.
//
// Each room owns a `teamJoinEnabled` boolean. Missing (legacy) rooms
// default to ON so existing rooms keep showing the `Bareng Temen`
// option. This module is the SINGLE source of truth for resolving the
// effective value — admin queries, member queries, registration
// mutations, and update-room mutations all use it. Never read
// `room.teamJoinEnabled` directly and never trust a client-supplied
// value.

export const TEAM_JOIN_DISABLED_MESSAGE = "Room ini hanya membuka pendaftaran solo.";

/** Server-owned effective resolver. `undefined` (legacy rooms) => ON. */
export function effectiveTeamJoinEnabled(room: { teamJoinEnabled?: boolean }): boolean {
  return room.teamJoinEnabled ?? true;
}

/** Compact status label for admin room rows/cards. */
export function joinModeStatus(
  room: { teamJoinEnabled?: boolean },
): "Solo + Team" | "Solo Only" {
  return effectiveTeamJoinEnabled(room) ? "Solo + Team" : "Solo Only";
}
