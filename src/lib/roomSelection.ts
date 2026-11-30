type RoomRef = { id: string; roomCode: string; status: string };

/** Which room the admin room tools should show. A just-created room stays selected until the list includes it. */
export function nextSelectedRoomId(input: {
  rooms: RoomRef[];
  selectedRoomId: string | null;
  requested?: string | null;
  pendingRoomId?: string | null;
}): string | null {
  const { rooms, selectedRoomId, requested, pendingRoomId } = input;
  const requestedRoom = requested
    ? rooms.find((room) => room.roomCode === requested || room.id === requested)
    : null;
  if (requestedRoom) return requestedRoom.id;
  if (selectedRoomId && selectedRoomId === pendingRoomId) return selectedRoomId;
  if (selectedRoomId && rooms.some((room) => room.id === selectedRoomId)) return selectedRoomId;
  return (rooms.find((room) => room.status !== "Archived") ?? rooms[0])?.id ?? null;
}
