// Pure helper: pick the right placeholder for an empty bracket slot.
//
// State machine (regression-tested in bracket-slot-label.test.ts):
//
//   feederMatchNumber !== undefined
//     → "Pemenang Match <N>"   (winner of upstream match feeds in)
//
//   round === 1 (no feeder)
//     → "TBD"                  (admin hasn't assigned this team yet)
//
//   anything else (non-R1 with no feeder, or corrupt round value)
//     → "Menunggu pemenang"    (defensive fallback)
//
// Why this exists: the OLD `BracketBoardView` slot renderer labelled
// every empty seat "Menunggu pemenang", which made R1 Draft slots look
// like they were waiting on a phantom upstream match — confusing for
// both admin and public viewers of a Phase 8.1 Tournament Builder
// bracket. "TBD" reads as "to be assigned" and matches the dropdown
// placeholder in the admin AssignmentPanel.

export type EmptySlotLabelInput = {
  /** The round of the match this slot belongs to. R1 with no feeder
   *  is the Phase 8.1 Draft case. */
  round: number;
  /** Match number of the upstream match whose winner advances into
   *  this slot. `undefined` means no upstream feeder (R1 or
   *  corrupt data). */
  feederMatchNumber: number | undefined;
};

export function getEmptySlotLabel(input: EmptySlotLabelInput): string {
  if (input.feederMatchNumber !== undefined) {
    return `Pemenang Match ${input.feederMatchNumber}`;
  }
  if (typeof input.round === "number" && input.round === 1) {
    return "TBD";
  }
  return "Menunggu pemenang";
}
