// Pure typed-confirmation gate for the destructive
// "Hapus Room + semua data" admin action.
//
// Returns true only when the admin's typed value matches the
// room's exact roomCode (after trimming whitespace). Used to
// gate the destructive button in the danger zone — without
// matching the roomCode, the cascade delete cannot fire.
//
// Case-sensitive: roomCode is stored case-sensitively in Convex,
// and mistyping case is a real signal the admin isn't certain.
//
// Pure / no I/O / no side effects. See `room-delete-confirm.test.ts`
// for the canonical contract (9 specs).

export type ConfirmRoomDeleteInput = {
  typed: string;
  expected: string;
};

export function canConfirmRoomDelete(input: ConfirmRoomDeleteInput): boolean {
  if (typeof input.typed !== "string") return false;
  if (typeof input.expected !== "string" || input.expected.length === 0) {
    return false;
  }
  const t = input.typed.trim();
  if (t.length === 0) return false;
  return t === input.expected;
}
