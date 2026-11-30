/** Capacity text in the unit members register with: squads for squad events, player slots otherwise. */
export function roomCapacityLabel(
  room: { maxPlayers: number; squadCapacity?: number; approvedSquads?: number },
  playerCount: number,
) {
  if (room.squadCapacity !== undefined) {
    return `${room.approvedSquads ?? 0} dari ${room.squadCapacity} squad disetujui`;
  }
  return `${playerCount} dari ${room.maxPlayers} slot terisi`;
}
