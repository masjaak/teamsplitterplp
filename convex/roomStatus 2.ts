export const ACTIVE_ROOM_STATUSES = ["Open", "Closed"] as const;

export function isActiveRoomStatus(status: string): boolean {
  return ACTIVE_ROOM_STATUSES.some((active) => active === status);
}
