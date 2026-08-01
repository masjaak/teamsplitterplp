export function findLinkedTournament<T extends { roomId: string; status: string }>(
  rows: readonly T[] | undefined,
  roomId: string,
): T | undefined {
  return (
    rows?.find((row) => row.roomId === roomId && row.status !== "archived") ??
    rows?.find((row) => row.roomId === roomId)
  );
}
